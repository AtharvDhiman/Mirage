// Recheck the two published challenges with no wallet, indexer or local receipt.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { BorshAccountsCoder } from '@coral-xyz/anchor'
import { Connection, PublicKey } from '@solana/web3.js'

const endpoint = 'https://api.devnet.solana.com'
const rpc = new Connection(endpoint, 'finalized')
const genesis = await rpc.getGenesisHash()
assert.equal(genesis, 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG')
const program = new PublicKey('6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa')
const core = new PublicKey('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d')
const idl = JSON.parse(
  readFileSync(new URL('../../../solana/idl/mirage_arena.json', import.meta.url)),
)
assert.equal(idl.address, program.toBase58())
const coder = new BorshAccountsCoder(idl)
const rooms = [
  new PublicKey('2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL'),
  new PublicKey('FGcJijgNCuWxFaRXn2TZqCE6sPZxN583dtgxmJcJdXJe'),
]
function derive(prefix, seed) {
  return PublicKey.findProgramAddressSync([Buffer.from(prefix), seed], program)[0]
}
const assets = rooms.map((room) => derive('prize-v1', room.toBuffer()))
const { context, value } = await rpc.getMultipleAccountsInfoAndContext([...rooms, ...assets])
const claims = []
for (const [i, key] of rooms.entries()) {
  const account = value[i]
  const asset = value[i + rooms.length]
  assert(account?.owner.equals(program))
  assert(asset?.owner.equals(core))
  const room = coder.decode('Room', account.data)
  assert(key.equals(derive('arena-v1', Buffer.from(room.id))))
  assert.equal(room.phase, 3)
  assert.equal(room.mode, 1)
  assert.equal(room.count, 2)
  assert.equal(room.flash, 9)
  assert(room.asset.equals(assets[i]))
  // BaseAssetV1 is key, owner, update-authority variant, name and URI.
  const data = asset.data
  assert.equal(data[0], 1)
  assert.equal(data[33], 1)
  const owner = new PublicKey(data.subarray(1, 33))
  assert(owner.equals(room.winner))
  const [first, second] = room.seats.slice(0, 2).sort((a, b) => a.seq - b.seq)
  assert(first.wallet.equals(owner))
  assert.deepEqual(
    [first.rank, second.rank, first.net.toNumber(), second.net.toNumber()],
    [8, 9, 50, -50],
  )
  const nameEnd = 70 + data.readUInt32LE(66)
  const name = data.subarray(70, nameEnd).toString()
  const uri = data.subarray(nameEnd + 4, nameEnd + 4 + data.readUInt32LE(nameEnd)).toString()
  assert(uri.startsWith('data:application/json,'))
  const metadata = await (await fetch(uri)).json()
  assert.equal(metadata.name, name)
  assert.equal(metadata.attributes[0].value, key.toBase58())
  assert.equal(metadata.attributes[1].value, first.rank)
  assert.equal(metadata.attributes[2].value, first.net.toNumber())
  assert(metadata.image.startsWith('data:image/svg+xml,'))
  // Deployed v1 embeds a literal rank marker in the inner URI. Escape it
  // before using a URL parser, which otherwise treats it as a fragment.
  const normalizedImage = metadata.image.replaceAll('#', '%23')
  const image = await (await fetch(normalizedImage)).text()
  assert(image.includes('>' + name + '</text>'))
  claims.push({
    room: key.toBase58(),
    asset: assets[i].toBase58(),
    owner: owner.toBase58(),
    name,
    sequence: room.seq,
    roomLamports: account.lamports,
    assetLamports: asset.lamports,
    escapedRankMarker: normalizedImage !== metadata.image,
    imageSHA256: createHash('sha256').update(image).digest('hex'),
    url: 'https://explorer.solana.com/address/' + assets[i].toBase58() + '?cluster=devnet',
  })
}
assert.notEqual(claims[0].owner, claims[1].owner)
console.log(
  JSON.stringify(
    {
      observed: new Date().toISOString(),
      genesis,
      slot: context.slot,
      commitment: 'finalized',
      program: program.toBase58(),
      core: core.toBase58(),
      claims,
    },
    null,
    2,
  ),
)
