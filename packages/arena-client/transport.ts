import './runtime'
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  type AccountInfo,
} from '@solana/web3.js'
import bs58 from 'bs58'
import { Buffer } from 'buffer'
import {
  BASE,
  ER,
  GENESIS,
  VALIDATOR,
  MAGIC,
  PROGRAM,
  DELEGATION,
  CORE,
  ZERO,
  delegationRecord,
  assetAddress,
  type Codec,
  type Input,
  type Snapshot,
} from './codec'

export interface WalletSigner {
  publicKey: PublicKey
  sign: (tx: Transaction) => Promise<Transaction>
}
export function signer(key: Keypair): WalletSigner {
  return {
    publicKey: key.publicKey,
    sign: async (tx) => {
      tx.partialSign(key)
      return tx
    },
  }
}
// Phantom may fill in missing budget instructions at approval time. Pin the
// single-program defaults before anyone signs, including the session co-signer.
export function walletBudget() {
  return [
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 0 }),
    ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
  ]
}
export function freezeSignature(wallet: WalletSigner, tx: Transaction) {
  const message = tx.serializeMessage()
  return wallet.sign(tx).then((signed) => {
    if (!message.equals(signed.serializeMessage()) || !signed.verifySignatures(true))
      throw Error('Wallet changed the request or omitted a required signature.')
    return signed
  })
}
export function failure(error: unknown) {
  const msg =
    error instanceof Error ? error.message : 'Network unavailable. Check your connection and retry.'
  if (/429|rate limit/i.test(msg))
    return 'RPC rate limit reached. Wait a moment and refresh the room.'
  if (
    /user rejected|user declined|user denied|request rejected|cancelled|denied by user/i.test(msg)
  )
    return 'Signature cancelled. Refresh before trying again.'
  if (/blockhash\s*not\s*found|block height exceeded|blockhash.*expired/i.test(msg))
    return 'The network could not use this request. It may have expired. Refresh the room and retry only if the action is still missing.'
  if (/insufficient|debit an account/i.test(msg))
    return 'Check your Devnet balance and network, then refresh the room.'
  if (/fetch|timeout|network error/i.test(msg))
    return 'The RPC did not respond. Refresh to reconcile any pending action.'
  return msg.split('\n')[0].slice(0, 230)
}
export function connection(url: typeof BASE | typeof ER) {
  return new Connection(url, {
    commitment: 'confirmed',
    disableRetryOnRateLimit: true,
    fetch: async (input, init) => {
      const method = typeof init?.body === 'string' ? JSON.parse(init.body).method : ''
      const request = () =>
        fetch(input, {
          ...init,
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        })
      let response = await request()
      // Only re-read. A write always needs explicit reconciliation.
      if (typeof method === 'string' && method.startsWith('get')) {
        for (const delay of [1200, 3000, 5200]) {
          if (response.status !== 429) break
          const backoff = Number(response.headers.get('retry-after')) * 1000
          if (backoff > 5000) break
          await response.body?.cancel()
          await sleep(Math.max(backoff || 0, delay))
          response = await request()
        }
      }
      return response
    },
  })
}
export type TxRef = { layer: 'base' | 'er'; action: string; signature: string }
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
export function confirmDelegation(record: AccountInfo<Buffer> | null) {
  if (
    !record ||
    !record.owner.equals(DELEGATION) ||
    record.lamports === 0 ||
    record.data.length < 40 ||
    !VALIDATOR.equals(new PublicKey(record.data.subarray(8, 40)))
  )
    throw Error('Waiting for the delegated room on MagicBlock Asia. Refresh to retry.')
}
export function confirmsAsset(asset: AccountInfo<Buffer> | null, winner: string) {
  // Metaplex Core AssetV1 begins with its Key enum then 32-byte owner.
  return (
    !!asset &&
    asset.lamports > 0 &&
    winner !== ZERO &&
    !asset.executable &&
    asset.owner.equals(CORE) &&
    asset.data[0] === 1 &&
    asset.data.length >= 33 &&
    new PublicKey(asset.data.subarray(1, 33)).toBase58() === winner
  )
}
export type Collectible = {
  matches: boolean
  owner?: string
  image?: { name: string; src: string }
}
// Only show the exact embedded artwork minted by this program. Neither remote
// URLs nor arbitrary XML supplied through account metadata reach the browser.
export function inspectCollectible(s: Snapshot, asset: AccountInfo<Buffer> | null): Collectible {
  if (
    s.room.asset !== assetAddress(new PublicKey(s.address)).toBase58() ||
    !asset ||
    asset.data.length < 34
  )
    return { matches: false }
  const owner = new PublicKey(asset.data.subarray(1, 33)).toBase58()
  if (!confirmsAsset(asset, owner)) return { matches: false }
  const info: Collectible = { matches: owner === s.room.winner, owner }
  const seat = s.room.seats.find((v) => v.wallet === owner)
  if (
    !info.matches ||
    !seat ||
    seat.status !== 3 ||
    seat.rank < 1 ||
    !Number.isSafeInteger(seat.rank) ||
    !/^[1-9]\d{0,18}$/.test(seat.net)
  )
    return info
  const name = `Mirage #${seat.rank} +${seat.net}c`
  try {
    // AssetV1 owner is followed by the update authority enum and Borsh strings.
    const kind = asset.data[33]
    if (kind > 2) return info
    let cursor = kind === 0 ? 34 : 66
    const field = () => {
      const n = asset.data.readUInt32LE(cursor)
      cursor += 4
      if (n > 4096 || cursor + n > asset.data.length) throw Error('Invalid Core metadata length.')
      const value = asset.data.toString('utf8', cursor, cursor + n)
      cursor += n
      return value
    }
    if (field() !== name) return info
    const uri = field()
    const json = 'data:application/json,'
    if (!uri.startsWith(json)) return info
    const metadata = JSON.parse(decodeURIComponent(uri.slice(json.length)))
    const svg = 'data:image/svg+xml,'
    if (
      metadata.name !== name ||
      typeof metadata.image !== 'string' ||
      !metadata.image.startsWith(svg) ||
      metadata.attributes?.[0]?.value !== s.address ||
      metadata.attributes?.[1]?.value !== seat.rank ||
      String(metadata.attributes?.[2]?.value) !== seat.net
    )
      return info
    const expected = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 300'><rect width='300' height='300' fill='#242529'/><path d='M40 180L95 60l55 100 55-100 55 120' stroke='#ffca96' stroke-width='9' fill='none'/><text x='150' y='233' text-anchor='middle' font-size='24' fill='#b8def3'>${name}</text></svg>`
    if (decodeURIComponent(metadata.image.slice(svg.length)) === expected)
      info.image = { name, src: svg + encodeURIComponent(expected) }
  } catch {
    // Ownership is independently verifiable even when metadata cannot be read.
  }
  return info
}
export type Pending = { ref: TxRef; maxHeight: number }
export class NetworkClient {
  readonly base = connection(BASE)
  readonly er = connection(ER)
  readonly codec: Codec
  private verifiedAt = 0
  private routeAt = 0
  private pending = new Map<string, Pending>()
  constructor(codec: Codec) {
    this.codec = codec
  }
  async cluster(force = false) {
    if (!force && Date.now() - this.verifiedAt < 60000) return
    if ((await this.base.getGenesisHash()) !== GENESIS)
      throw Error('Wrong Solana cluster. Devnet is required.')
    const executable = await this.base.getAccountInfo(PROGRAM, 'finalized')
    if (
      !executable?.executable ||
      executable.owner.toBase58() !== 'BPFLoaderUpgradeab1e11111111111111111111111'
    )
      throw Error(
        'This Arena program is not deployed on Solana Devnet. Ranked play requires a funded Devnet deployment.',
      )
    this.verifiedAt = Date.now()
  }
  async validator(force = false) {
    if (!force && Date.now() - this.routeAt < 60000) return
    const response = await fetch(ER, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getIdentity' }),
      signal: AbortSignal.timeout(9000),
    })
    const data = await response.json()
    if (
      !response.ok ||
      data.result?.identity !== VALIDATOR.toBase58() ||
      !(await this.er.getAccountInfo(MAGIC))?.executable
    )
      throw Error('MagicBlock Asia did not confirm the configured validator.')
    this.routeAt = Date.now()
  }
  async read(key: PublicKey, finalized = false): Promise<Snapshot> {
    await this.cluster()
    const base = await this.base.getMultipleAccountsInfoAndContext(
      [key, delegationRecord(key)],
      finalized ? 'finalized' : 'confirmed',
    )
    const [account, record] = base.value
    if (!account)
      throw Error('Room not found on Devnet. Check the invite, or wait for confirmation.')
    if (account.owner.equals(PROGRAM) && !account.executable) {
      return {
        room: this.codec.decode(account.data, key),
        layer: 'base',
        slot: base.context.slot,
        address: key.toBase58(),
        raw: account.data.toString('base64'),
      }
    }
    if (!account.owner.equals(DELEGATION)) throw Error('The room belongs to another program.')
    confirmDelegation(record)
    if (finalized) throw Error('Pending commitment to Solana Devnet.')
    return this.readDelegated(key)
  }
  // UI refresh only, following a verified delegation. Signing, settlement,
  // receipts and claims always perform their own fresh network checks.
  async readDelegated(key: PublicKey): Promise<Snapshot> {
    await this.validator()
    const info = await this.er.getAccountInfoAndContext(key, 'confirmed')
    if (!info.value?.owner.equals(PROGRAM) || info.value.executable)
      throw Error('Room delegated. Waiting for the validator to receive the state.')
    return {
      room: this.codec.decode(info.value.data, key),
      layer: 'er',
      slot: info.context.slot,
      address: key.toBase58(),
      raw: info.value.data.toString('base64'),
    }
  }
  async collectible(s: Snapshot): Promise<Collectible> {
    if (s.room.asset === ZERO) return { matches: false }
    return inspectCollectible(
      s,
      await this.base.getAccountInfo(assetAddress(new PublicKey(s.address)), 'finalized'),
    )
  }
  async ownership(s: Snapshot) {
    return (await this.collectible(s)).matches
  }
  hasPending(key: PublicKey) {
    return this.pending.has(key.toBase58())
  }
  async clearPending(key: PublicKey) {
    const pending = this.pending.get(key.toBase58())
    if (!pending) return
    const c = pending.ref.layer === 'base' ? this.base : this.er
    const status = (
      await c.getSignatureStatuses([pending.ref.signature], { searchTransactionHistory: true })
    ).value[0]
    if (!status && (await c.getBlockHeight('confirmed')) <= pending.maxHeight)
      throw Error('The previous action is pending. Refresh after confirmation or blockhash expiry.')
    if (status && !status.err && status.confirmationStatus === 'processed')
      throw Error('Previous signature is still being confirmed.')
    this.pending.delete(key.toBase58())
    if (!status?.err)
      throw Error('Previous request reconciled. Check the updated seat before signing again.')
  }
  async send(
    key: PublicKey,
    wallet: WalletSigner,
    command: Input,
    observer?: (ref: TxRef) => void,
  ) {
    const layer = ['create', 'prepare_seat', 'delegate', 'claim'].includes(command.name)
      ? 'base'
      : 'er'
    return this.transact(
      key,
      wallet,
      layer,
      command.name,
      this.codec.ix(command, wallet.publicKey, key),
      [],
      observer,
    )
  }
  async transact(
    key: PublicKey,
    wallet: WalletSigner,
    layer: 'base' | 'er',
    action: string,
    ix: TransactionInstruction | [TransactionInstruction, TransactionInstruction],
    extra: Keypair[] = [],
    observer?: (ref: TxRef) => void,
  ) {
    await this.clearPending(key)
    await this.cluster(true)
    if (layer === 'er') {
      await this.validator(true)
      const [account, record] = await this.base.getMultipleAccountsInfo(
        [key, delegationRecord(key)],
        'confirmed',
      )
      if (!account?.owner.equals(DELEGATION) || account.executable)
        throw Error('The room is not delegated to the rollup.')
      confirmDelegation(record)
    } else if (action === 'claim') {
      const final = await this.read(key, true)
      if (
        final.room.phase !== 3 ||
        final.room.winner !== wallet.publicKey.toBase58() ||
        final.room.asset !== ZERO
      )
        throw Error('Only the recorded winner may claim once after finalization.')
    }
    const c = layer === 'base' ? this.base : this.er
    const latest = await c.getLatestBlockhash('confirmed')
    const tx = new Transaction({
      feePayer: wallet.publicKey,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    }).add(...walletBudget(), ...(Array.isArray(ix) ? ix : [ix]))
    if (extra.length) tx.partialSign(...extra)
    const signed = await freezeSignature(wallet, tx)
    if (!signed.signature) throw Error('Missing signature.')
    const ref = { action, layer, signature: bs58.encode(signed.signature) }
    this.pending.set(key.toBase58(), { ref, maxHeight: latest.lastValidBlockHeight })
    try {
      const sig = await c.sendRawTransaction(signed.serialize(), {
        skipPreflight: false,
        preflightCommitment: 'confirmed',
        maxRetries: 2,
      })
      if (sig !== ref.signature) throw Error('The RPC returned a different transaction signature.')
      observer?.(ref)
    } catch (error) {
      if (error instanceof Error && /simulation failed|preflight/i.test(error.message))
        this.pending.delete(key.toBase58())
      throw error
    }
    for (let i = 0; i < 30; i++) {
      await sleep(Math.min(1800, 350 + i * 100))
      const status = (await c.getSignatureStatuses([ref.signature])).value[0]
      if (!status) continue
      if (status.err) {
        this.pending.delete(key.toBase58())
        throw Error(
          'The program rejected this action. Refresh the authoritative room before retrying.',
        )
      }
      if (
        status.confirmationStatus === 'confirmed' ||
        status.confirmationStatus === 'finalized' ||
        status.confirmations === null
      ) {
        this.pending.delete(key.toBase58())
        return ref
      }
    }
    throw Error('Submitted. Confirmation is pending. Refresh before retrying.')
  }
}

export function accepts(previous: Snapshot | undefined, next: Snapshot) {
  if (!previous) return true
  if (previous.address !== next.address || next.room.seq < previous.room.seq) return false
  if (previous.layer === next.layer && next.slot < previous.slot) return false
  if (previous.layer === 'base' && previous.room.phase >= 3 && next.layer === 'er') return false
  return true
}

// WebSocket notifications invalidate the cache. Every update re-reads the full
// canonical room and owner, so a missed sequence never requires guessing a delta.
export function observe(
  client: NetworkClient,
  key: PublicKey,
  update: (s: Snapshot) => void,
  error: (e: unknown) => void,
) {
  let done = false,
    reading = false,
    again = false,
    failures = 0,
    last: Snapshot | undefined,
    erSub: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastEventRead = 0
  let routeUntil = 0
  const refresh = async () => {
    if (done) return
    if (reading) {
      again = true
      return
    }
    reading = true
    lastEventRead = Date.now()
    clearTimeout(timer)
    try {
      const onRollup = last?.layer === 'er' && last.room.phase < 3 && Date.now() < routeUntil
      const next = onRollup ? await client.readDelegated(key) : await client.read(key)
      if (done) return
      if (!accepts(last, next)) throw Error('Stale RPC response. Waiting for the current sequence.')
      if (!onRollup && !again) routeUntil = lastEventRead + 10000
      if (next.layer === 'er' && erSub === undefined)
        erSub = client.er.onAccountChange(key, wake, 'confirmed')
      if (next.layer === 'base' && erSub !== undefined) {
        void client.er.removeAccountChangeListener(erSub).catch(() => {})
        erSub = undefined
      }
      last = next
      failures = 0
      update(next)
    } catch (e) {
      routeUntil = 0
      if (!done) {
        failures = Math.min(failures + 1, 5)
        error(e)
      }
    } finally {
      reading = false
      if (!done) {
        timer = setTimeout(
          refresh,
          again && !failures
            ? 550
            : failures
              ? Math.min(25000, 1200 * 2 ** failures)
              : last?.layer === 'base' && last.room.phase >= 3 && last.room.asset !== ZERO
                ? 16000
                : last?.room.phase === 2
                  ? 4000
                  : 6500,
        )
        again = false
      }
    }
  }
  function wake() {
    if (done) return
    const delay = 550 - (Date.now() - lastEventRead)
    if (!reading && delay > 0) {
      clearTimeout(timer)
      timer = setTimeout(refresh, delay)
    } else void refresh()
  }
  function reconcile() {
    routeUntil = 0
    wake()
  }
  const sub = client.base.onAccountChange(key, reconcile, 'confirmed')
  window.addEventListener('focus', reconcile)
  window.addEventListener('online', reconcile)
  wake()
  return {
    refresh: wake,
    stop: () => {
      done = true
      clearTimeout(timer)
      window.removeEventListener('focus', reconcile)
      window.removeEventListener('online', reconcile)
      void client.base.removeAccountChangeListener(sub).catch(() => {})
      if (erSub !== undefined) void client.er.removeAccountChangeListener(erSub).catch(() => {})
    },
  }
}
