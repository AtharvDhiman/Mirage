import { readFileSync, statSync } from 'node:fs'
import { verifyReceipt } from '../../packages/arena/receipt.ts'
try {
  const path = process.argv[2]
  if (!path || statSync(path).size > 100000)
    throw Error('Pass a local Arena receipt of at most 100 kB.')
  const { source, level, chain, detail, orders } = await verifyReceipt(readFileSync(path, 'utf8'))
  console.log(JSON.stringify({ source, level, chain, detail, orders: orders.length }))
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid receipt.')
  process.exitCode = 1
}
