import {
  cpSync,
  copyFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const base = 'dist-arena/'
const target = base + 'public/'
const html = readFileSync(base + 'arena.html', 'utf8')
assert(!html.includes('src="/assets/') && html.includes('./assets/arena-'))
assert(existsSync('dist/index.html'))
const notices = [
  'Mirage Arena · Web libraries',
  'Anchor TypeScript 0.32.1 (MIT or Apache-2.0), MagicBlock Ephemeral Rollups SDK 0.20.1 (MIT).',
  'See packages and the lockfile in the source release for all pinned versions.',
  ...[
    '@noble/curves',
    '@noble/hashes',
    '@solana/web3.js',
    '@wallet-standard/app',
    'bn.js',
    'bs58',
    'buffer',
    '@fontsource-variable/inter',
    '@fontsource-variable/manrope',
    'react',
    'react-dom',
    'zod',
    'lucide-react',
  ].map((m) => {
    const path = 'node_modules/' + m + '/'
    const license = readdirSync(path).find((n) => /^license(?:\.md|\.txt)?$/i.test(n))
    if (!license) throw Error('License missing for ' + m)
    return m + '\n' + readFileSync(path + license, 'utf8')
  }),
].join('\n\n')
writeFileSync(base + 'ARENA-NOTICES.txt', notices)
mkdirSync(target + 'assets', { recursive: true })
const files = ['mirage_arena.json', 'ARENA-NOTICES.txt']
for (const name of readdirSync(base + 'assets')) {
  assert(/^(?:[\w-]+\.)*[\w-]+\.(?:js|css|woff2)$/.test(name), 'Unexpected generated file ' + name)
  files.push('assets/' + name)
}
for (const name of files) copyFileSync(base + name, target + name)
writeFileSync(target + 'index.html', html.replace('<html lang=', '<html data-isolated lang='))
files.push('index.html')
const hashes = {}
for (const name of files) {
  const bytes = readFileSync(target + name)
  if (!name.endsWith('.woff2')) {
    const text = bytes.toString('utf8')
    assert(
      !/-----BEGIN [A-Z ]*PRIVATE KEY|[a-z]:[\\/]Users[\\/]|github_pat_|ghp_[a-zA-Z0-9]{30,}|\.cache\/mirage-arena|\.env\.local/i.test(
        text,
      ),
      'Unexpected private content in ' + name,
    )
  }
  hashes[name] = createHash('sha256').update(bytes).digest('hex')
}
writeFileSync(base + 'public.json', JSON.stringify(hashes, null, 2))
cpSync(target, 'dist/arena', { recursive: true })
cpSync('dist', 'dist-arena', { recursive: true, force: false, errorOnExist: false })
console.log(files.length, 'files prepared for the isolated /arena/ site.')
