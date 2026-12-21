import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { type Idl } from '@coral-xyz/anchor'
import { PublicKey } from '@solana/web3.js'
import { Codec, PROGRAM, invite } from '../../../packages/arena-client/codec'
import {
  maxFile,
  verifyChain,
  references,
  buildReceipt,
} from '../../../packages/arena-client/receipt'
import { NetworkClient, failure } from '../../../packages/arena-client/transport'

function revision() {
  try {
    const cfg = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] } as const
    const status = execFileSync(
      'git',
      ['status', '--porcelain', '--', 'packages/arena-client', 'tools/arena/network', 'solana/idl'],
      { ...cfg, stdio: [...cfg.stdio] },
    )
    if (!status.trim())
      return execFileSync('git', ['rev-parse', 'HEAD'], { ...cfg, stdio: [...cfg.stdio] }).trim()
  } catch {
    /* A standalone source archive may have no Git history. */
  }
  return 'unversioned'
}

async function main() {
  const file = process.argv[2]
  const idlBytes = readFileSync('solana/idl/mirage_arena.json')
  const codec = new Codec(JSON.parse(idlBytes.toString('utf8')) as Idl)
  const client = new NetworkClient(codec)
  if (file?.startsWith('--recheck=')) {
    const key = new PublicKey(invite(file.slice(10)))
    const observed = await client.read(key, true)
    const refs = await references(client, key)
    const verifierRevision = revision()
    const current = buildReceipt(observed, verifierRevision, refs)
    const result = await verifyChain(JSON.stringify(current), client)
    const program = await client.base.getAccountInfo(PROGRAM, 'finalized')
    if (!program?.executable || program.data.readUInt32LE() !== 2)
      throw Error('Expected upgradeable Arena program.')
    const programDataKey = new PublicKey(program.data.subarray(4, 36))
    const data = await client.base.getAccountInfo(programDataKey, 'finalized')
    if (
      !data?.owner.equals(program.owner) ||
      data.data.readUInt32LE() !== 3 ||
      data.data.length <= 45
    )
      throw Error('Missing program executable bytes.')
    const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
    const report = {
      checkedAt: new Date().toISOString(),
      verifierRevision,
      verifierFileSha256: sha(readFileSync('tools/arena/network/verify.ts')),
      idlSha256: sha(idlBytes),
      programData: programDataKey.toBase58(),
      programDataSlot: String(data.data.readBigUInt64LE(4)),
      deployedBytesSha256: sha(data.data.subarray(45)),
      accountSha256: sha(Buffer.from(current.account, 'base64')),
      result,
      current,
    }
    console.log(JSON.stringify(report, null, 2))
    if (result.status !== 'verified') process.exitCode = result.status === 'mismatch' ? 1 : 2
    return
  }
  if (!file || !statSync(file).isFile() || statSync(file).size > maxFile)
    throw Error('Use a Devnet receipt file up to 128 KiB.')
  const result = await verifyChain(readFileSync(file, 'utf8'), client)
  console.log(JSON.stringify(result))
  if (result.status !== 'verified') process.exitCode = result.status === 'mismatch' ? 1 : 2
}
main().catch((e) => {
  console.error(failure(e))
  process.exitCode = 1
})
