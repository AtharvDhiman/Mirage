import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Keypair, PublicKey } from '@solana/web3.js'
import { BASE, GENESIS, txURL } from '../../../packages/arena-client/codec.ts'
import { connection, signer } from '../../../packages/arena-client/transport.ts'
import { privateProgram, teeValidator } from '../../../packages/arena-lab/private.ts'
import {
  privateParticipant,
  privateCard,
  readPublicPair,
  replayPublicRecord,
} from '../../../packages/arena-lab/privateRoom.ts'

const participants = [
  '4czWD7ZCu3LwzK29Qh6yr96UfExe2q65xjvYjZePM7iD',
  'HDJfiSR3Eb7KZTBkwAMCuwb7YiMWUprFKJbJNSdfHgfC',
]
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const base = connection(BASE)
const expire = process.argv.includes('--expire')
const runName = process.argv.find((v) => v.startsWith('--run='))?.slice(6)
if (runName !== undefined && !/^[a-z0-9]{1,20}$/.test(runName))
  throw Error('Invalid local run name')
const output = runName
  ? '.tmp/arena-private-' + runName + (expire ? '-timeout' : '') + '.json'
  : expire
    ? 'evidence/arena/private-timeout.json'
    : 'evidence/arena/private.json'
const file = output + '.progress'
const deployment =
  '3LWQhRz2Dc2x3n1JUHVLgtyQBUA53HQ899ZZfZpWLGGJFztfMfyvgAXMZVYKNNqTbq84uYzSTKBcjbDLKSQjN17h'
const hash = 'e9711e4854f4618cd21eaa03ae3c395b4f606e11beabb434182e2ffc6ef37b48'
const slot = 535432532
const stringify = (v: unknown) =>
  JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x), 2) + '\n'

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
    return wallet
  } catch {
    throw Error('Missing or mismatched disposable Arena test wallet.')
  }
}
async function login(key: Keypair) {
  const x = key.publicKey.toBuffer().toString('base64url')
  const d = Buffer.from(key.secretKey.subarray(0, 32)).toString('base64url')
  const sk = await crypto.subtle.importKey(
    'jwk',
    { kty: 'OKP', crv: 'Ed25519', x, d },
    'Ed25519',
    false,
    ['sign'],
  )
  return privateParticipant(signer(key), async (message) => {
    const parts = new TextDecoder().decode(message).split('\n')
    if (
      parts.length !== 3 ||
      parts[0] !== 'Login to Query Filtering Service' ||
      !/^Timestamp: \d{10}$/.test(parts[1]) ||
      Math.abs(Number(parts[1].slice(11)) - Date.now() / 1000) > 90 ||
      parts[2] !== 'User: ' + key.publicKey.toBase58()
    )
      throw Error('Unexpected challenge')
    return new Uint8Array(await crypto.subtle.sign('Ed25519', sk, new Uint8Array(message)))
  })
}
type Ref = { signature: string; layer: string; slot?: number; url?: string; status?: string }
type Progress = { room: string; refs: Record<string, Ref>; checks: Record<string, unknown> }
async function assertProgramBytes() {
  const loader = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111')
  const account = PublicKey.findProgramAddressSync([privateProgram.toBytes()], loader)[0]
  const [program, data] = await base.getMultipleAccountsInfo([privateProgram, account], 'finalized')
  if (
    !program?.executable ||
    !program.owner.equals(loader) ||
    program.data.readUInt32LE(0) !== 2 ||
    !program.data.subarray(4).equals(account.toBuffer()) ||
    !data?.owner.equals(loader) ||
    data.data.readUInt32LE(0) !== 3 ||
    data.data.readBigUInt64LE(4) !== BigInt(slot) ||
    createHash('sha256').update(data.data.subarray(45)).digest('hex') !== hash
  )
    throw Error('Program bytes or deployment changed')
}
let stage = 'preflight'
async function main() {
  if ((await base.getGenesisHash()) !== GENESIS) throw Error('Devnet extension unavailable')
  await assertProgramBytes()
  if (!process.argv.includes('--execute')) {
    const evidence = JSON.parse(readFileSync(output, 'utf8'))
    const id = Buffer.from(evidence.room, 'hex')
    if (
      evidence.genesis !== GENESIS ||
      evidence.program !== privateProgram.toBase58() ||
      evidence.validator !== teeValidator.toBase58() ||
      evidence.sha256 !== hash ||
      evidence.deployment !== txURL(deployment) ||
      evidence.slot !== slot ||
      stringify(evidence.participants) !== stringify(participants) ||
      stringify(evidence.cards) !==
        stringify([privateCard(id, 0).toBase58(), privateCard(id, 1).toBase58()])
    )
      throw Error('Wrong private test record')
    const refs: Ref[] = [
      { signature: deployment, slot, layer: 'Devnet' },
      evidence.refs.open,
      evidence.refs.route0,
      evidence.refs.route1,
    ]
    const { value } = await base.getSignatureStatuses(
      refs.map((r) => r.signature),
      { searchTransactionHistory: true },
    )
    if (
      value.some(
        (s, i) => s?.confirmationStatus !== 'finalized' || s.err || s.slot !== refs[i].slot,
      )
    )
      throw Error('Devnet history mismatch or unavailable')
    const pair = await replayPublicRecord(evidence)
    if (pair.expired !== expire || stringify(pair) !== stringify(evidence.pair))
      throw Error('Public pair mismatch')
    console.log('Finalized pair replay matched', evidence.room)
    return
  }
  if (!runName) throw Error('Provide a unique --run name for a separate local test')
  if (existsSync(output)) throw Error('Test already recorded')
  const balance = await base.getBalance(new PublicKey(participants[0]))
  if (balance < 1_500_000_000) throw Error('Insufficient test reserve')
  mkdirSync('.tmp', { recursive: true })
  const progress: Progress = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : {
        room: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex'),
        refs: {},
        checks: {},
      }
  const save = () => writeFileSync(file, stringify(progress))
  const id = Buffer.from(progress.room, 'hex')
  const actors = []
  for (const wallet of [testWallet(0), testWallet(1), Keypair.generate()]) {
    stage = 'login ' + actors.length
    actors.push(await login(wallet))
    console.log(stage, 'authenticated')
  }
  const [a, , spectator] = actors
  const seats = [0, 1] as const
  const submit = async (actor: typeof a, action: Parameters<typeof a.submit>[1]) => {
    stage = action.kind + ('seat' in action ? action.seat : '')
    const ref = progress.refs[stage] ?? (progress.refs[stage] = await actor.submit(id, action))
    save()
    if (ref.slot) return
    for (let i = 0; i < 18; i++) {
      await sleep(700)
      const status =
        ref.layer === 'Devnet'
          ? (await base.getSignatureStatuses([ref.signature])).value[0]
          : await actor.status(ref.signature)
      if (!status || ('confirmationStatus' in status && status.confirmationStatus === 'processed'))
        continue
      if (status.err) throw Error('Transaction rejected ' + JSON.stringify(status.err))
      ref.slot = status.slot
      ref.status = 'accepted'
      if (ref.layer === 'Devnet') ref.url = txURL(ref.signature)
      save()
      console.log(stage, 'accepted', ref.slot)
      return
    }
    throw Error('Unknown status')
  }
  try {
    await submit(a, { kind: 'open', other: new PublicKey(participants[1]) })
    for (const seat of seats) await submit(a, { kind: 'route', seat })
    await sleep(2000)
    for (const seat of seats) await submit(actors[seat], { kind: 'protect', seat })
    for (const phase of expire ? [1] : [1, 2]) {
      if (phase === 1 && progress.checks['1']) continue
      if (phase === 2)
        for (const seat of seats)
          await submit(actors[seat], {
            kind: 'pick',
            seat,
            strategy: crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'Flash' : 'Harbor',
          })
      if (progress.checks[String(phase)]) continue
      const observations = []
      for (const seat of seats) {
        stage = 'check phase ' + phase + ' seat ' + seat
        const card = privateCard(id, seat)
        const own = await actors[seat].read(id, seat)
        if (own.owner.toBase58() !== participants[seat] || own.phase !== phase)
          throw Error('Failed owner read')
        const opponent = await actors[1 - seat].visibility(card)
        const observer = await spectator.visibility(card)
        if (opponent === 'readable' || observer === 'readable') throw Error('Unexpected visibility')
        const trace =
          phase === 2
            ? await spectator.traceVisibility(progress.refs['pick' + seat].signature)
            : undefined
        if (trace === 'readable') throw Error('Unexpected trace visibility')
        observations.push({ seat, owner: 'readable', opponent, observer, trace })
        console.log(stage, opponent, observer)
      }
      progress.checks[String(phase)] = observations
      save()
    }
    if (
      expire &&
      !progress.refs.reveal &&
      Number((await a.read(id, 0)).deadline) > Date.now() / 1000
    )
      throw Error('Wait until timeout')
    await submit(a, { kind: 'reveal' })
    await submit(a, { kind: 'publish' })
    stage = 'finalized pair replay'
    for (let i = 0; i < 38; i++) {
      await sleep(2400)
      const pair = await readPublicPair(id).catch(() => null)
      if (!pair) continue
      if (pair.expired !== expire || pair.results.some((v, n) => v.wallet !== participants[n]))
        throw Error('Public pair mismatch')
      writeFileSync(
        output,
        stringify({
          schema: 'mirage.lab.private.v1',
          utc: new Date().toISOString(),
          genesis: GENESIS,
          program: privateProgram.toBase58(),
          deployment: txURL(deployment),
          slot,
          sha256: hash,
          validator: teeValidator.toBase58(),
          participants,
          cards: seats.map((seat) => privateCard(id, seat).toBase58()),
          ...progress,
          pair,
        }),
      )
      console.log(stage, 'passed')
      return
    }
    throw Error('Finalized pair unavailable')
  } finally {
    for (const actor of actors) actor.close()
  }
}
main().catch((error) => {
  const reason = String(error?.message ?? '')
  console.error(
    stage,
    /429|rate limit/i.test(reason)
      ? 'Devnet rate limit. Wait before retrying.'
      : /^[A-Za-z0-9 ,'.(){}":_-]{1,140}$/.test(reason) && !/[A-Za-z0-9]{43}/.test(reason)
        ? reason
        : 'Request failed',
  )
  process.exitCode = 1
})
