import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { createProvider } from './provider.ts'

export function operatorProvider() {
  const local = existsSync('.env.local') ? parseEnv(readFileSync('.env.local','utf8')) : {}
  return createProvider({
    key: process.env.COINGECKO_DEMO_KEY ?? local.COINGECKO_DEMO_KEY,
    approved: (process.env.MIRAGE_CG_FREE_APPROVED ?? local.MIRAGE_CG_FREE_APPROVED) === 'yes',
  })
}
