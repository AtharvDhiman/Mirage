import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const target = realpathSync(process.argv[2])
const git = (...args) => execFileSync('git', ['-C', target, ...args], { encoding: 'utf8' }).trim()
assert.equal(git('branch', '--show-current'), 'main')
assert.equal(
  git('remote', 'get-url', 'origin')
    .replace(/\.git$/, '')
    .toLowerCase(),
  'https://github.com/atharvdhiman/mirage',
)
assert.equal(git('status', '--porcelain'), '', 'Use a clean, independent Pages checkout.')
assert(existsSync(join(target, 'index.html')))
const manifest = JSON.parse(readFileSync('dist-arena/public.json', 'utf8'))
const safe = (path) => {
  if (existsSync(path)) assert(!lstatSync(path).isSymbolicLink())
  return path
}
const directory = safe(join(target, 'arena'))
safe(join(directory, 'assets'))
assert(manifest['index.html'] && manifest['mirage_arena.json'] && manifest['ARENA-NOTICES.txt'])
const files = Object.entries(manifest).map(([name, hash]) => {
  assert(
    /^(?:assets\/(?:[\w-]+\.)*[\w-]+\.(?:js|css|woff2)|index\.html|ARENA-NOTICES\.txt|mirage_arena\.json)$/.test(
      name,
    ),
  )
  const data = readFileSync('dist-arena/public/' + name)
  assert.equal(createHash('sha256').update(data).digest('hex'), hash)
  return { path: safe(join(directory, name)), data }
})
mkdirSync(join(directory, 'assets'), { recursive: true })
for (const f of files) writeFileSync(f.path, f.data)
git('add', '--', ...Object.keys(manifest).map((name) => 'arena/' + name))
assert(
  git('diff', '--cached', '--name-only')
    .split('\n')
    .every((n) => !n || n.startsWith('arena/')),
)
console.log(
  'Staged only arena/ in the Pages checkout. Existing hashed chunks retained for visitors with cached pages.',
)
