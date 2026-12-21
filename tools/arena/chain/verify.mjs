// Read-only verification. No keypair, website, CLI defaults or writable RPC.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'

const rpc = 'https://api.devnet.solana.com'
const program = '6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa'
const signature =
  '5taXY4eGDDkpm3phhDp8v8nDYuBAbAB3qzuTtKPBY2wEWwaPLTqUhm8ieKZpUJAXnxXFkkxNuhksKr5LVPQzCd4e'
const authority = '4czWD7ZCu3LwzK29Qh6yr96UfExe2q65xjvYjZePM7iD'
const loader = 'BPFLoaderUpgradeab1e11111111111111111111111'
const hash = 'd0e242205c42fd7f0107411322959de9a0fe709535495d692f391e29e3370630'
const commitment = 'finalized'

async function read(method, params = []) {
  const response = await fetch(rpc, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw Error('Devnet HTTP ' + response.status)
  const json = await response.json()
  if (json.error || !json.result) throw Error('Unavailable public evidence for ' + method)
  return json.result
}

const genesis = await read('getGenesisHash')
assert.equal(genesis, 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG')
const [address] = PublicKey.findProgramAddressSync(
  [new PublicKey(program).toBuffer()],
  new PublicKey(loader),
)
const programData = address.toBase58()
const snapshot = await read('getMultipleAccounts', [
  [program, programData],
  { commitment, encoding: 'base64' },
])
const [account, code] = snapshot.value
assert.equal(account?.owner, loader)
assert.equal(account.executable, true)
assert.equal(code?.owner, loader)
const pointer = Buffer.from(account.data[0], 'base64')
const data = Buffer.from(code.data[0], 'base64')
assert.equal(pointer.readUInt32LE(0), 2)
assert.equal(new PublicKey(pointer.subarray(4)).toBase58(), programData)
assert.equal(data.readUInt32LE(0), 3)
assert.equal(data[12], 1)
assert.equal(new PublicKey(data.subarray(13, 45)).toBase58(), authority)
const sha256 = createHash('sha256').update(data.subarray(45)).digest('hex')
assert.equal(sha256, hash)
const tx = await read('getTransaction', [
  signature,
  { commitment, maxSupportedTransactionVersion: 1 },
])
assert.equal(tx.transaction.signatures[0], signature)
assert.equal(tx.meta.err, null)
assert.equal(BigInt(tx.slot), data.readBigUInt64LE(4))
assert.ok(tx.meta.logMessages.includes('Deployed program ' + program))
for (const account of [authority, program, programData, loader])
  assert.ok(tx.transaction.message.accountKeys.includes(account))
const rent = await read('getMinimumBalanceForRentExemption', [1467, { commitment }])
console.log(
  JSON.stringify(
    {
      type: 'mirage.devnet.deployment.v1',
      observed: new Date().toISOString(),
      rpc,
      genesis,
      program,
      authority,
      loader,
      programData,
      signature,
      deployed: new Date(tx.blockTime * 1000).toISOString(),
      deploymentSlot: tx.slot,
      observedSlot: snapshot.context.slot,
      version: tx.version,
      commitment,
      programBytes: data.length - 45,
      sha256,
      deploymentComputeUnits: tx.meta.computeUnitsConsumed,
      deploymentFinalTransactionFeeLamports: tx.meta.fee,
      programDataLamports: code.lamports,
      programLamports: account.lamports,
      roomBytes: 1467,
      roomRentLamports: rent,
      programURL: 'https://explorer.solana.com/address/' + program + '?cluster=devnet',
      transactionURL: 'https://explorer.solana.com/tx/' + signature + '?cluster=devnet',
    },
    null,
    2,
  ),
)
