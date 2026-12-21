import { existsSync } from 'node:fs'
import { build } from 'vite'

// The original, core-only source archive omits the Arena source and its config.
// A full checkout builds the same two entry points that Pages serves.
const arena = process.argv.includes('--arena') || existsSync('vite.arena.ts')
await build({ mode: arena ? 'arena' : 'production' })
if (arena) {
  await build({ configFile: 'vite.arena.ts' })
  await import('./arena/combine.mjs')
}
