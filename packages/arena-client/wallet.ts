import './runtime'
import { getWallets } from '@wallet-standard/app'
import {
  StandardConnect,
  StandardEvents,
  StandardDisconnect,
  type StandardConnectFeature,
  type StandardEventsFeature,
  type StandardDisconnectFeature,
} from '@wallet-standard/features'
import {
  SolanaSignTransaction,
  type SolanaSignTransactionFeature,
} from '@solana/wallet-standard-features'
import type { Wallet } from '@wallet-standard/base'
import {
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
} from '@solana/web3.js'
import { Buffer } from 'buffer'
import BN from 'bn.js'
import { PROGRAM, SESSION, sessionAddress } from './codec'
import { signer, type NetworkClient, type WalletSigner, type TxRef } from './transport'

type Features = StandardConnectFeature &
  StandardEventsFeature &
  SolanaSignTransactionFeature &
  Partial<StandardDisconnectFeature>
type Compatible = Wallet & { features: Features }
function compatible(wallet: Wallet): wallet is Compatible {
  const signing = (wallet.features as Partial<Features>)[SolanaSignTransaction]
  const versions = signing?.supportedTransactionVersions
  return (
    wallet.chains.includes('solana:devnet') &&
    [StandardConnect, StandardEvents].every((k) => k in wallet.features) &&
    typeof signing?.signTransaction === 'function' &&
    // Older adapters omit the list. Arena sends only legacy transactions.
    (versions === undefined || (Array.isArray(versions) && versions.includes('legacy')))
  )
}
export function wallets(cb: (options: Compatible[]) => void) {
  const api = getWallets()
  const update = () => cb(api.get().filter(compatible))
  const a = api.on('register', update),
    b = api.on('unregister', update)
  update()
  return () => {
    a()
    b()
  }
}
export type Connected = WalletSigner & { disconnect: () => void; dispose: () => void }
export async function connect(wallet: Compatible, changed: () => void): Promise<Connected> {
  const { accounts } = await wallet.features[StandardConnect].connect()
  const account = accounts.find(
    (a) => a.chains.includes('solana:devnet') && a.features.includes(SolanaSignTransaction),
  )
  if (!account) throw Error('Switch your wallet account to Devnet and allow transaction signing.')
  const publicKey = new PublicKey(account.publicKey)
  if (publicKey.toBase58() !== account.address) throw Error('Wallet address mismatch.')
  let active = true
  const off = wallet.features[StandardEvents].on('change', (e) => {
    if (e.accounts || e.chains || e.features) {
      active = false
      off()
      changed()
    }
  })
  const dispose = () => {
    active = false
    off()
  }
  return {
    publicKey,
    dispose,
    disconnect: () => {
      dispose()
      void wallet.features[StandardDisconnect]?.disconnect().catch(() => {})
    },
    sign: async (tx) => {
      if (!active) throw Error('Wallet disconnected.')
      const [answer] = await wallet.features[SolanaSignTransaction].signTransaction({
        account,
        chain: 'solana:devnet',
        transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
      })
      if (!active) throw Error('Wallet account changed. Reconnect before signing.')
      return Transaction.from(answer.signedTransaction)
    },
  }
}
export type ChoiceSession = {
  wallet: WalletSigner
  token: PublicKey
  room: string
  owner: string
  expires: number
}
// @magicblock-labs/gum-sdk 3.0.10, src/idl/gpl_session.json create_session_v2.
// Explicit false top_up and None lamports. No session funds are transferred.
export function sessionIx(owner: PublicKey, key: PublicKey, expires: number) {
  const data = Buffer.alloc(20)
  data.set([223, 233, 108, 7, 65, 194, 235, 38, 1, 0, 1])
  data.writeBigInt64LE(BigInt(expires), 11)
  const keys = [
    { pubkey: sessionAddress(key, owner), isSigner: false, isWritable: true },
    { pubkey: key, isSigner: true, isWritable: true },
    { pubkey: owner, isSigner: true, isWritable: true },
    { pubkey: owner, isSigner: true, isWritable: false },
    { pubkey: PROGRAM, isSigner: false, isWritable: false },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ]
  return new TransactionInstruction({ programId: SESSION, keys, data })
}
// Issue the GUM token and bind the seat atomically while the room still
// belongs to the Arena program on Devnet. Phantom can simulate both steps.
export async function prepareSeat(
  client: NetworkClient,
  owner: WalletSigner,
  room: PublicKey,
  observer: (ref: TxRef) => void,
): Promise<ChoiceSession> {
  const state = await client.read(room)
  const { phase, mode, seats, count, created_at } = state.room
  const address = owner.publicKey.toBase58()
  const seat = seats.find((s) => s.wallet === address)
  const now = Math.floor(Date.now() / 1000)
  if (state.layer !== 'base' || mode !== 1 || phase !== 0 || now >= created_at + 300)
    throw Error('Prepare before delegation in a new Ninth Follower room.')
  if (seat?.ready || (!seat && count >= state.room.capacity))
    throw Error('No seat available to prepare. Refresh the room.')
  const key = Keypair.generate()
  const expires = now + 300
  const token = sessionAddress(key.publicKey, owner.publicKey)
  try {
    await client.transact(
      room,
      owner,
      'base',
      'prepare_seat',
      [
        sessionIx(owner.publicKey, key.publicKey, expires),
        client.codec.ix({ name: 'prepare_seat', token }, owner.publicKey, room),
      ],
      [key],
      observer,
    )
  } catch (error) {
    // Never resend a write on a lost acknowledgement. Recover only this fresh
    // binding from the authoritative room, including after host delegation.
    if (!client.hasPending(room)) throw error
    const snapshot = await client.read(room).catch(() => undefined)
    const bound = snapshot?.room.seats.find((s) => s.wallet === address)
    if (
      !snapshot ||
      snapshot.room.phase > 2 ||
      !bound?.ready ||
      bound.session !== key.publicKey.toBase58() ||
      bound.expires > expires ||
      bound.expires <= Date.now() / 1000
    )
      throw error
  }
  return {
    wallet: signer(key),
    token,
    room: room.toBase58(),
    owner: address,
    expires,
  }
}
export async function enableSession(
  client: NetworkClient,
  owner: WalletSigner,
  room: PublicKey,
  observer: (ref: TxRef) => void,
): Promise<ChoiceSession> {
  const key = Keypair.generate()
  const expires = Math.floor(Date.now() / 1000) + 300
  const token = sessionAddress(key.publicKey, owner.publicKey)
  await client.transact(
    room,
    owner,
    'base',
    'create_session_v2',
    sessionIx(owner.publicKey, key.publicKey, expires),
    [key],
    observer,
  )
  await client.send(
    room,
    owner,
    { name: 'bind_session', args: { key: key.publicKey, expires: new BN(expires) } },
    observer,
  )
  return {
    wallet: signer(key),
    token,
    room: room.toBase58(),
    owner: owner.publicKey.toBase58(),
    expires,
  }
}
export function useSession(
  session: ChoiceSession | undefined,
  wallet: string,
  room: string,
  bound: string,
  now: number,
) {
  return session &&
    session.room === room &&
    session.owner === wallet &&
    session.wallet.publicKey.toBase58() === bound &&
    now < session.expires
    ? session
    : undefined
}
