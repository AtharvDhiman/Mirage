// The release is made from committed Git blobs. Never walk the user's working tree.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { zipSync, unzipSync } from 'fflate'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const git = (...args) => execFileSync('git', args, { maxBuffer: 32 << 20 })
const text = (...args) =>
  git(...args)
    .toString('utf8')
    .trim()
const rev = text('rev-parse', 'HEAD')
// A subsequent evidence-only commit may refer to an already published UI.
const buildRev = process.argv.find((a) => a.startsWith('--site-revision='))?.slice(16) ?? rev
assert(/^[a-f0-9]{40}$/.test(buildRev))
if (buildRev !== rev) {
  git('merge-base', '--is-ancestor', buildRev, rev)
  git(
    'diff',
    '--exit-code',
    buildRev,
    rev,
    '--',
    'apps',
    'packages',
    'solana',
    'package.json',
    'package-lock.json',
    'vite.arena.ts',
    'vite.config.ts',
    'tools/build.mjs',
    'tools/arena/combine.mjs',
    'tools/arena/server.ts',
    'evidence/arena/network',
    'evidence/arena/private.json',
    'evidence/arena/private-timeout.json',
  )
}
const prefix = 'mirage-arena-'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const manifest = 'tools/arena/release-files.txt'
const list = text('show', 'HEAD:' + manifest).split('\n')
assert(
  list.includes(manifest) &&
    list.includes('evidence/chain-history.json') &&
    list.includes('evidence/chain-local.json') &&
    list.includes('solana/idl/mirage_arena.json') &&
    list.includes('package-lock.json'),
)
assert.deepEqual(list, Array.from(new Set(list)).sort())
for (const file of list) {
  assert(/^[\w./-]+$/.test(file) && !file.startsWith('/') && !file.includes('..'))
  assert(
    !/(^|\/)(?:\.git|\.tmp|\.env(?!\.example$)|node_modules|target|cache|record\.ts|dist)(?:\/|$)|(?:keypair|\.pem|\.key|\.zip|\.webm|\.mp4|\.log|\.local)$/i.test(
      file,
    ),
    file,
  )
}
assert(!text('status', '--porcelain', '--untracked-files=no'), 'Commit intended changes first.')
const committed = unzipSync(git('archive', '--format=zip', 'HEAD', '--', ...list))
const source = {}
for (const file of list) {
  const bytes = committed[file]
  assert(bytes?.length, 'Missing ' + file)
  if (!file.endsWith('.png')) {
    const content = Buffer.from(bytes).toString('utf8')
    assert(
      !/-----BEGIN [A-Z ]*PRIVATE KEY-----|[a-z]:[\\/]Users[\\/]|github_pat_[A-Za-z0-9_]{20,}|ghp_[a-zA-Z0-9]{30,}|(?:\d{1,3},\s*){60,}\d{1,3}\s*\]/i.test(
        content,
      ),
      'Inspect ' + file,
    )
  }
  source[file] = bytes
}
const build = 'dist-arena/public/'
const site = {}
const files = JSON.parse(readFileSync('dist-arena/public.json', 'utf8'))
assert(files['index.html'] && files['mirage_arena.json'] && files['ARENA-NOTICES.txt'])
for (const file of Object.keys(files).sort()) {
  assert(
    /^(?:assets\/[\w.-]+\.(?:js|css|woff2)|index\.html|ARENA-NOTICES\.txt|mirage_arena\.json)$/.test(
      file,
    ),
  )
  site[file] = readFileSync(build + file)
  assert.equal(sha(site[file]), files[file], file)
}
const version = Object.keys(site).find((f) => f.endsWith('.js') && site[f].includes(buildRev))
assert(version, 'Build the Arena site from this commit first.')
assert.equal(sha(site['mirage_arena.json']), sha(source['solana/idl/mirage_arena.json']))
for (const [type, entries] of Object.entries({ source, site })) {
  const name = prefix + type + '-' + (type === 'site' ? buildRev : rev).slice(0, 8) + '.zip'
  const out = zipSync(entries, { level: 6, mtime: new Date(2026, 11, 21, 0, 0, 0) })
  if (existsSync(name))
    assert.equal(sha(readFileSync(name)), sha(out), 'Refusing to replace a different archive')
  else writeFileSync(name, out, { flag: 'wx' })
  const verify = unzipSync(readFileSync(name))
  assert.deepEqual(Object.keys(verify), Object.keys(entries))
  for (const file in entries) assert.equal(sha(verify[file]), sha(entries[file]), file)
  console.log(name, Object.keys(entries).length + ' files', out.length + ' bytes', sha(out))
}
