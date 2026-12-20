import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { zipSync, unzipSync } from 'fflate'

// Release files are listed explicitly. Adding a tracked file never publishes it
// automatically. Update the list only after reviewing each new artifact.
// The financial illustrations and scenes are generated locally.
const group = (folder, names) => names.trim().split(/\s+/).map(name => folder + name)
const allow = [
  ...group('', `
    README.md START-HERE-HI.md Start-Pulse.cmd Check-Camera.cmd .env.example .gitattributes .gitignore .npmrc
    package.json package-lock.json eslint.config.js tsconfig.json
    vite.config.ts vitest.config.ts playwright.config.ts
  `),
  ...group('apps/web/', `
    index.html public/mirage.svg public/Inter-LICENSE.txt public/Manrope-LICENSE.txt
    src/Chart.tsx src/Compare.tsx src/Evidence.tsx src/FlowScene.tsx src/Pages.tsx src/Stress.tsx
    src/chartDepth.css src/depth.css src/depth.ts src/Instruments.tsx src/instruments.css
    src/outcomes.css src/QueueChapter.tsx src/queue.css src/queueField.ts
    src/flow.ts src/ribbon.ts src/navigation.ts src/main.tsx src/motion.css src/shared.tsx src/state.ts src/style.css
    src/caseAura.ts src/caseInput.ts src/caseLens.ts src/Casebook.tsx
    src/casebook.css src/JournalBook.tsx src/ledger.css
  `),
  ...group('apps/web/src/pulse/', 'Arena.tsx game.ts Pulse.tsx pulse.css'),
  ...group('apps/web/src/lens/', 'examples.ts Lens.tsx lens.css'),
  ...group('tools/presage/', 'package.json package-lock.json capture.mjs directshow.mjs frames.mjs frames.test.mjs webcam.py test_webcam.py preview.py test_preview.py server.mjs server.test.mjs smoke.mjs record.mjs start.ps1'),
  ...group('tools/vision/', 'README.md RESULTS.md results.json cards.mjs reader.py requirements.txt serve.py test_server.py test_reader.py examples/covered.png examples/flash.png examples/harbor.png'),
  ...group('apps/web/src/explore/', 'types.ts Explorer.tsx explore.css pages.css useChapterScroll.ts method.ts lab.ts receipt.ts history.ts'),
  ...group('apps/web/src/story/', `
    benchmark.ts compositor.ts market.ts story.css Story.tsx overlay.css
    Overlay.tsx renderer.ts sculpture.ts scroll.ts canvasStory.ts
  `),
  ...group('packages/engine/', 'index.ts reference.test-helper.ts replay.test.ts schema.ts types.ts'),
  ...group('packages/data/', 'crossing.json index.ts receipt.test.ts samples.ts'),
  ...group('packages/sponsor/', `
    history.ts index.ts leaderboard.ts operator.ts probe.ts provider.ts
    relay.ts server.ts sponsor.test.ts
  `),
  ...group('contracts/', `
    canonical.ts check.ts compile.ts hardhat.config.cjs ISpotBook.abi.json
    LocalRegistry.abi.json MirageRegistry.abi.json MirageRegistry.sol
    network.ts operator.ts probe.ts rehearse.ts unpack.ts verify.ts
    local/evm.ts local/Rehearsal.sol
  `),
  ...group('tools/', 'benchmark.ts deck.ts doctor.mjs evidence.mjs handoff.mjs receipt.ts record.ts'),
  ...group('tests/', 'labs.spec.ts pulse.test.ts touch.spec.ts casebook.spec.ts depth.spec.ts explore.spec.ts journey.spec.ts motion.spec.ts story.spec.ts'),
  ...group('docs/', `
    ARCHITECTURE.md BUILD_LOG.md CHAIN.md COINGECKO.md DEPLOY.md ENABLE_EL1READ.md
    PULSE.md METHOD.md NOTICES.md PRODUCT.md RULES.md THREAT_MODEL.md VERIFICATION.md
  `),
  ...group('evidence/', `
    benchmark.json chain-history.json chain-local.json chain-probe.json
    manifest.json mirage-agent.json mirage-flash-100.json mirage-harbor-100.json
    recording.json verification.json
  `),
  ...group('submission/', 'DEV.md DORAHACKS.md DEMO.md PITCH.md PITCH.html QA.md READINESS.md REHEARSAL.webm TAIKAI.md'),
  ...group('submission/ASSETS/', `
    comparison.png desktop.png mobile.png mobile-100.png rank-9.png stress.png
    share.png favicon.svg logo.svg
  `),
].sort()

class ReleaseIssue extends Error {}
function ensure(ok, message) {
  if (!ok) throw new ReleaseIssue(message)
}

function git(args, options = {}) {
  return execFileSync('git', args, {
    stdio:['pipe','pipe','pipe'], windowsHide:true, timeout:60_000,
    maxBuffer:192 * 1024 * 1024, ...options,
  })
}

const blocked = [
  /(?:[a-z]:[\\/](?:users|documents and settings)[\\/]|\/(?:users|home)\/)[^\s/\\]+/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[a-zA-Z0-9_]{30,}|sk-[a-zA-Z0-9_-]{24,}|CG-[A-Za-z0-9_-]{17,}|AKIA[A-Z0-9]{16})\b/,
  /\b(?:mnemonic|seed.?phrase|password|private.?key|PRESAGE_API_KEY|COINGECKO_DEMO_KEY|_authToken|client.?secret)\b["']?\s*[:=][ \t]*["']?[a-z0-9+-][a-z0-9/+_. -]{6,}/i,
  /\b(?:authorization\s*:\s*bearer\s+\S+|https?:\/\/[^/\s]*:[^/\s]+@|[?&](?:key|token|api_key|apiKey|secret|auth|access_token|signature|x-cg-demo-api-key)=[^&\s]+)/i,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
]

function inspect(name, data) {
  const bad = 'Review required for ' + name + '.'
  ensure(data.length > 0, 'Empty file ' + name + '.')
  if (name.endsWith('.png')) {
    ensure(data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),bad)
    let i = 8
    for (; i + 12 <= data.length;) {
      const tag = data.toString('ascii',i + 4,i + 8)
      ensure(!['tEXt','zTXt','iTXt','eXIf'].includes(tag),bad)
      i += data.readUInt32BE(i) + 12
      if (tag === 'IEND') {
        ensure(i === data.length,bad)
        return
      }
    }
    throw new ReleaseIssue(bad)
  }
  if (name.endsWith('.webm')) {
    ensure(data.length > 10_000 && data.readUInt32BE(0) === 0x1a45dfa3 &&
      data.subarray(0,128).includes('webm'),bad)
    // Media itself still requires a visual privacy review before public release.
    ensure(!blocked[0].test(data.toString('latin1')),bad)
    return
  }
  const text = new TextDecoder('utf-8',{fatal:true}).decode(data)
  // The public glob advisory includes a maintainer address. CoinGecko uses
  // the literal "token" query name for the base or quote side of a pool.
  // Keep the upstream meshoptimizer copyright line intact in the distributed notice.
  const reviewed = name === 'docs/NOTICES.md'
    ? text.replace(/^Copyright \(C\) 2016-2022, by Arseny Kapoulkine \(arseny\.kapoulkine@gmail\.com\)$/m,'Meshoptimizer copyright')
    : text
  const scan = (name === 'package-lock.json'
    ? text.replace(/by contacting i@izs\.me"/,'by contacting package support"')
    : reviewed)
    .replace(/^PRESAGE_API_KEY[=]replace_with_your_own_key\r?$/gm,'Example SDK setting')
    .replace(/mailto:support@presagetech\.com/g,'Presage public support')
    .replace(/currency=usd&token[=](?:quote'|base'|' \+ side|\{base or quote\})/g,'pool-side')
  ensure(!text.includes('\u0000') && !blocked.some(pattern => pattern.test(scan)),bad)
  if (name === '.npmrc') {
    const safe = /^(audit=false|fund=false|save-exact=true|fetch-retries=2|fetch-timeout=25000)$/
    ensure(text.trim().split(/\r?\n/).every(line => safe.test(line)),bad)
  }
  if (name === '.env.example') {
    const entries = text.split(/\r?\n/).filter(line => line && !line.startsWith('#'))
    ensure(entries.join('\n') === 'COINGECKO_DEMO_KEY=\nMIRAGE_CG_FREE_APPROVED=no',bad)
  }
  if (name.endsWith('.json')) {
    const parsed = JSON.parse(text)
    if (name.startsWith('evidence/')) {
      ensure(!/"(?:prices|ohlcv_list|rawResponse|historicalPrices|seedPhrase|privateKey)"\s*:/i.test(text),bad)
      if (name === 'evidence/mirage-agent.json') {
        // The sole allowed paper import is the exact public example.
        ensure(createHash('sha256').update(JSON.stringify(parsed)).digest('hex') ===
          '7b34fc9ea1dac66a9a0501fbd978a2494936dcd82d9d2bf04dd2429eacbc3356',bad)
      } else if (name.startsWith('evidence/mirage-')) {
        const signal = parsed.signal
        ensure(signal.issuer === 'Mirage' && signal.market?.network === 'offline' &&
          signal.market.source === 'synthetic' && signal.fixture === 'mirage-crossing-v1',bad)
      }
    }
  }
}

function releaseBlobs() {
  const revision = git(['rev-parse','--verify','HEAD']).toString().trim()
  const listing = git(['ls-tree','-rz',revision]).toString().split('\0')
  const tracked = new Map()
  for (const row of listing) {
    const match = /^100(?:644|755) blob ([a-f0-9]+)\t(.+)$/.exec(row)
    if (match) tracked.set(match[2], match[1])
  }
  const missing = allow.filter(name => !tracked.has(name))
  ensure(!missing.length, 'Required files absent from the committed revision · ' + missing.join(', '))
  try { git(['diff','--quiet','--no-ext-diff',revision,'--',...allow]) }
  catch { throw new ReleaseIssue('Release files changed after the commit. Review and commit the intended revision first.') }
  const ids = allow.map(name => tracked.get(name))
  const raw = git(['cat-file','--batch'],{input:ids.join('\n')+'\n'})
  const files = new Map()
  let cursor = 0
  for (const [i, name] of allow.entries()) {
    const end = raw.indexOf(10,cursor)
    const [hash, type, count] = raw.toString('utf8',cursor,end).split(' ')
    const size = Number(count)
    ensure(hash === ids[i] && type === 'blob' && Number.isSafeInteger(size) &&
      size > 0 && end + 1 + size < raw.length, 'Missing or empty committed blob for ' + name + '.')
    files.set(name,raw.subarray(end + 1, end + 1 + size))
    cursor = end + 2 + size
  }
  const commit = new Date(Number(git(['show','-s','--format=%ct',revision]).toString()) * 1000)
  // ZIP stores a local clock. Use the recorded commit's UTC fields everywhere.
  const mtime = new Date(commit.getUTCFullYear(),commit.getUTCMonth(),commit.getUTCDate(),
    commit.getUTCHours(),commit.getUTCMinutes(),commit.getUTCSeconds())
  return {files, revision, mtime}
}

function build(files, mtime = new Date()) {
  const entries = {}
  const video = files.get('submission/REHEARSAL.webm')
  const report = files.get('evidence/recording.json')
  if (video && report) {
    const metadata = JSON.parse(report)
    ensure(metadata.sha256 === createHash('sha256').update(video).digest('hex') &&
      metadata.bytes === video.length && metadata.duration >= 145 && metadata.duration < 180,
    'Recording metadata does not match the rehearsal.')
  }
  for (const [name, data] of files) {
    inspect(name,data)
    const level = /\.(?:webm|png)$/.test(name) ? 0 : 6
    entries['mirage/' + name] = [data,{level,mtime}]
  }
  const zip = zipSync(entries)
  const check = unzipSync(zip)
  ensure(Object.keys(check).length === files.size, 'Archive file count differs.')
  for (const [name,data] of files) {
    ensure(data.equals(check['mirage/' + name]), 'Archive readback differs for ' + name + '.')
  }
  return zip
}

try {
  ensure(new Set(allow).size === allow.length,'Duplicate release allowlist entries.')
  ensure(!allow.some(path => path.startsWith('apps/web/public/journal/') || path.startsWith('apps/web/public/north/')),
    'Original scene and journal media must stay outside the source handoff.')
  const option = process.argv[2]
  ensure(process.argv.length <= 3 && (option === undefined || ['--review', '--3d', '--versioned'].includes(option)),
    'Run npm run handoff with an optional -- --review, -- --versioned or -- --3d.')
  if (option === '--review') {
    // An in-memory preflight for work in progress. No output file is written.
    const files = new Map()
    const missing = []
    for (const name of allow) {
      const stat = lstatSync(name,{throwIfNoEntry:false})
      if (!stat?.isFile()) { missing.push(name); continue }
      files.set(name,readFileSync(name))
    }
    build(files)
    console.log('Preflight checked ' + files.size + ' working files. No archive written.')
    ensure(!missing.length,'Still missing · ' + missing.join(', '))
  } else {
    const {files, revision, mtime} = releaseBlobs()
    const zip = build(files, mtime)
    const target = option === '--versioned'
      ? 'mirage-source-' + revision.slice(0, 8) + '.zip'
      : option === '--3d' ? 'mirage-3d-source.zip' : 'mirage-source.zip'
    const existing = lstatSync(target,{throwIfNoEntry:false})
    if (existing) {
      ensure(existing.isFile() && existing.size === zip.length && readFileSync(target).equals(zip),
        'A different ' + target + ' already exists. Preserve it separately before making a new release.')
    } else writeFileSync(target, zip, {flag:'wx'})
    ensure(readFileSync(target).equals(zip),'Archive failed the final disk readback.')
    console.log(target + ' · ' + files.size + ' files · ' + zip.byteLength + ' bytes')
    console.log('Source revision ' + revision)
    console.log('SHA-256 ' + createHash('sha256').update(zip).digest('hex'))
  }
} catch (err) {
  console.error(err instanceof ReleaseIssue ? err.message : 'Handoff failed. Check the Git checkout, approved files and local dependencies.')
  process.exitCode = 1
}
