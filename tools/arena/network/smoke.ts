import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { type Idl } from '@coral-xyz/anchor'
import {
  PROGRAM,
  BASE,
  ER,
  GENESIS,
  VALIDATOR,
  ZERO,
  Codec,
  roomAddress,
  accountURL,
  txURL,
  type Input,
  type Snapshot,
} from '../../../packages/arena-client/codec'
import { audit } from '../../../packages/arena-client/audit'
import {
  signer,
  NetworkClient,
  type TxRef,
  type WalletSigner,
  failure,
} from '../../../packages/arena-client/transport'
import { buildReceipt, verifyChain } from '../../../packages/arena-client/receipt'

const execute = process.argv.includes('--execute')
const reverse = process.argv.includes('--reverse')
const output = 'evidence/arena/network'
const codec = new Codec(JSON.parse(readFileSync('solana/idl/mirage_arena.json', 'utf8')) as Idl)
const client = new NetworkClient(codec)
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const participants = [
  '4czWD7ZCu3LwzK29Qh6yr96UfExe2q65xjvYjZePM7iD',
  'HDJfiSR3Eb7KZTBkwAMCuwb7YiMWUprFKJbJNSdfHgfC',
]
function testWallet(index: number) {
  try {
    const cache =
      process.platform === 'win32'
        ? execFileSync(
            'wsl.exe',
            ['-d', 'Ubuntu', '--', 'bash', '-lc', 'wslpath -w ~/.cache/mirage-arena'],
            { encoding: 'utf8', windowsHide: true },
          ).trim()
        : join(homedir(), '.cache', 'mirage-arena')
    const path = join(cache, index ? 'second.json' : 'deploy.json')
    const wallet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, 'utf8'))))
    if (wallet.publicKey.toBase58() !== participants[index]) throw Error()
    return signer(wallet)
  } catch {
    throw Error('Missing or mismatched disposable Arena test wallet. No default wallet is used.')
  }
}
async function waitFor(
  read: () => Promise<Snapshot>,
  check: (s: Snapshot) => boolean,
  timeout = 70000,
) {
  const deadline = Date.now() + timeout
  let last = ''
  for (;;) {
    try {
      const s = await read()
      if (check(s)) return s
      last = s.layer + ' phase ' + s.room.phase + ' seq ' + s.room.seq
    } catch (e) {
      last = failure(e)
    }
    if (Date.now() > deadline) throw Error('Timed out. Last observation · ' + last)
    await sleep(1800)
  }
}
async function main() {
  if ((await client.base.getGenesisHash()) !== GENESIS) throw Error('Wrong cluster.')
  await client.validator(true)
  const exists = !!(await client.base.getAccountInfo(PROGRAM, 'finalized'))?.executable
  console.log(
    JSON.stringify({
      utc: new Date().toISOString(),
      BASE,
      ER,
      GENESIS,
      validator: VALIDATOR.toBase58(),
      program: PROGRAM.toBase58(),
      exists,
      execute,
    }),
  )
  if (!exists) throw Error('Program is not finalized and executable.')
  if (!execute) return
  const host = testWallet(0),
    second = testWallet(1)
  const order = reverse ? [second, host] : [host, second]
  const id = crypto.getRandomValues(new Uint8Array(16))
  const resume = process.argv.find((x) => x.startsWith('--resume='))?.slice(9)
  const room = resume ? new PublicKey(resume) : roomAddress(id)
  const address = room.toBase58()
  const startedAt = new Date().toISOString()
  const file = join(output, address)
  mkdirSync(output, { recursive: true })
  const prior = resume ? JSON.parse(readFileSync(file + '.json', 'utf8')) : undefined
  if (prior && (prior.address !== address || prior.reverse !== reverse))
    throw Error('Wrong resume file or test direction.')
  const refs: TxRef[] = prior?.transactions ?? []
  const samples: { action: string; submittedAt: string; observedMs: number; seq: number }[] =
    prior?.samples ?? []
  let source='unversioned'
  try {
    const relevant=['packages/arena-client','tools/arena/network','solana/idl','solana/programs']
    if(!execFileSync('git',['status','--porcelain','--',...relevant],{encoding:'utf8'}).trim())
      source=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  } catch { /* Source archives carry no Git metadata. */ }
  const failures: {at:string;reason:string}[]=prior?.failures??[]
  const provisioning:TxRef[]=prior?.provisioning??[]
  const save = (detail: string) =>
    writeFileSync(
      file + '.json',
      JSON.stringify(
        {
          schema: 'mirage.arena.smoke.v1',
          source,
          startedAt: prior?.startedAt ?? startedAt,
          updatedAt: new Date().toISOString(),
          program: PROGRAM.toBase58(),
          genesis: GENESIS,
          validator: VALIDATOR.toBase58(),
          address,
          roomURL: accountURL(address),
          reverse,
          participants,
          provisioning,
          transactions: refs,
          samples,
          failures,
          timings:{
            environment:'Windows CLI · Devnet + MagicBlock Asia',
            sampleCount:samples.length,
            failureCount:failures.length,
            observed:'Request to reconciled account read, including wallet signing and polling.',
            finalizedMs:samples.find(v=>v.action==='finalize')?.observedMs??null,
          },
          detail,
        },
        null,
        2,
      ) + '\n',
    )
  const submitted = (r: TxRef) => {
    refs.push(r)
    save('Awaiting ' + r.action)
    console.log(r.action, r.layer, r.signature, r.layer === 'base' ? txURL(r.signature) : '')
  }
  const read = () => client.read(room)
  const send = async (actor: WalletSigner, input: Input, check: (s: Snapshot) => boolean) => {
    const t = Date.now()
    console.log('request', input.name, address)
    await client.send(room, actor, input, submitted)
    const observed = await waitFor(read, check)
    samples.push({
      action: input.name,
      submittedAt: new Date(t).toISOString(),
      observedMs: Date.now() - t,
      seq: observed.room.seq,
    })
    save('Observed ' + input.name)
    console.log('observed', observed.layer, observed.room.phase, observed.room.seq)
    return observed
  }
  try {
    // Only the two designated disposable addresses are allowed. No payment or
    // token sale. Provision the second signer with a small Devnet rent reserve.
    if ((await client.base.getBalance(second.publicKey, 'confirmed')) < 5_000_000) {
      if(provisioning.length)throw Error('Review the previous test transfer before further provisioning.')
      await client.transact(
        room,
        host,
        'base',
        'provision',
        SystemProgram.transfer({
          fromPubkey: host.publicKey,
          toPubkey: second.publicKey,
          lamports: 10_000_000,
        }),
        [],(ref)=>{provisioning.push(ref);save('Waiting for secondary test account provision.')}
      )
    }
    let state = resume
      ? await read()
      : await send(
          host,
          { name: 'create', args: { id: [...id], mode: 1, capacity: 2 } },
          (s) => s.room.phase === 0,
        )
    if (
      state.room.mode !== 1 ||
      state.room.host !== participants[0] ||
      state.room.seats.some((v) => !participants.includes(v.wallet))
    )
      throw Error('Unexpected account or signer in test room.')
    if (state.room.phase === 0)
      state = await send(host, { name: 'delegate' }, (s) => s.layer === 'er' && s.room.phase === 1)
    if (state.room.count < 2)
      state = await send(second, { name: 'join' }, (s) => s.room.count === 2)
    for (const actor of [host, second]) {
      const isReady = (s: Snapshot) =>
        s.room.seats.some((v) => v.wallet === actor.publicKey.toBase58() && v.ready)
      if (!isReady(state)) state = await send(actor, { name: 'ready' }, isReady)
    }
    if (state.room.phase === 1)
      state = await send(host, { name: 'start' }, (s) => s.room.phase === 2)
    for (const [i, actor] of order.entries()) {
      const acted = (s: Snapshot) =>
        s.room.seats.some((v) => v.wallet === actor.publicKey.toBase58() && v.action_id > 0)
      if (state.room.phase === 2 && !acted(state) && state.room.deadline > Date.now() / 1000)
        state = await send(
          actor,
          { name: 'copy_order', args: { strategy: 1, action_id: i + 1 } },
          acted,
        )
    }
    if (state.room.phase === 2)
      state = await send(host, { name: 'settle' }, (s) => s.room.phase === 3)
    audit(state)
    if (state.layer === 'er') {
      const t = Date.now()
      await client.send(room, host, { name: 'finalize' }, submitted)
      state = await waitFor(
        () => client.read(room, true),
        (s) => s.room.phase === 3 && s.room.seq === state.room.seq,
        125000,
      )
      samples.push({
        action: 'finalize',
        submittedAt: new Date(t).toISOString(),
        observedMs: Date.now() - t,
        seq: state.room.seq,
      })
      save('Observed finalized state')
    }
    const committed = await waitFor(
      () => client.read(room, true),
      (s) => s.room.phase === 3,
    )
    audit(committed)
    if (committed.room.winner !== order[0].publicKey.toBase58())
      throw Error('Expected both actions and rank-eight winner. Inspect test evidence.')
    if (committed.room.asset === ZERO)
      await send(order[0], { name: 'claim' }, (s) => s.room.asset !== ZERO)
    const observer = new NetworkClient(codec)
    const result = await waitFor(
      () => observer.read(room, true),
      (s) => s.room.asset !== ZERO,
    )
    if (!(await observer.ownership(result))) throw Error('Could not verify the collectible owner.')
    const exported = JSON.stringify(buildReceipt(result, source, refs), null, 2) + '\n'
    writeFileSync(file + '.receipt.json', exported)
    save('Finalized and ownership checked. Checking transaction history.')
    const report = await verifyChain(exported, observer)
    console.log(
      result.room.seats.map((v) => [v.wallet, v.rank, v.entry, v.exit, v.net]),
      result.room.asset,
      report,
    )
    save('Finalized with award. History check · ' + report.status + ' · ' + report.message)
    if (report.status !== 'verified') process.exitCode = 2
  } catch (e) {
    failures.push({at:new Date().toISOString(),reason:failure(e)})
    save(failure(e))
    throw e
  }
}
main().catch((e) => {
  console.error(failure(e))
  process.exitCode = 1
})
