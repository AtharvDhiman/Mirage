import { readFileSync, statSync } from 'node:fs'
import { type Idl } from '@coral-xyz/anchor'
import { Codec } from '../../../packages/arena-client/codec'
import { maxFile, verifyChain } from '../../../packages/arena-client/receipt'
import { NetworkClient } from '../../../packages/arena-client/transport'

const file = process.argv[2]
if (!file || !statSync(file).isFile() || statSync(file).size > maxFile)
  throw Error('Use a Devnet receipt file up to 128 KiB.')
const codec = new Codec(JSON.parse(readFileSync('solana/idl/mirage_arena.json', 'utf8')) as Idl)
const result = await verifyChain(readFileSync(file, 'utf8'), new NetworkClient(codec))
console.log(JSON.stringify(result))
if (result.status !== 'verified') process.exitCode = result.status === 'mismatch' ? 1 : 2
