import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { replay, changes } from '../packages/engine/index.ts'
import { sample } from '../packages/data/index.ts'
import { assess, syntheticShock } from '../packages/sponsor/index.ts'
import local from '../evidence/chain-local.json' with { type: 'json' }

const a = replay(sample()),
  b = replay(sample('Harbor'))
const flip = changes(a, b)[0].n
const cash = (x: bigint | null) =>
  x === null ? '—' : (x < 0 ? '−' : '+') + '$' + (Math.abs(Number(x)) / 100).toFixed(2)
const rows = [1, flip - 1, flip, 100]
  .map(
    (n) =>
      '<tr><td>' +
      n +
      '</td><td>' +
      cash(a.at(n).net) +
      '</td><td>' +
      cash(b.at(n).net) +
      '</td></tr>',
  )
  .join('')
const shocks = ([10, 60] as const)
  .map((bps) => {
    const d = assess(a.signal, 1, syntheticShock(bps))
    return (
      '<tr><td>' +
      bps +
      ' bps</td><td>' +
      cash(d.stressed) +
      '</td><td>' +
      (d.pass ? 'Pass' : 'Fail') +
      '</td></tr>'
    )
  })
  .join('')
const caps = local.preview.caps
  .map((c) => '<tr><td>$' + c.priceCents / 100 + '</td><td>' + c.accepted + '</td></tr>')
  .join('')
const logo =
  'data:image/svg+xml;base64,' + readFileSync('submission/ASSETS/logo.svg').toString('base64')
const slides = [
  [
    'Was the profit real for everyone?',
    'A solo result leaves organizers guessing how many people can copy a trading signal.',
    '',
    'Open Compare to replay one follower. Both signals use the same budget. All displayed trades are hypothetical.',
  ],
  [
    'Harbor takes the lead at ' + flip + ' followers',
    '<table><thead><tr><th>Followers</th><th>Flash</th><th>Harbor</th></tr></thead>' +
      rows +
      '</table>',
    'Flash has only eight units at $100. The ninth buyer pays $101 and sells for $100.50. At 100 followers, 80 miss entry.',
    'Group profit in USD before fees. Each strategy uses a separate finite book. Source: packages/data/crossing.json and the replay engine.',
  ],
  [
    'A reviewer can replay the decision',
    '<table><thead><tr><th>Entry cap</th><th>Full orders</th></tr></thead>' + caps + '</table>',
    'The local registry tests both caps on the same synthetic book. The recorded levels let a reviewer check the result. A native Elysium recording is still missing.',
    'Show the local rehearsal in Evidence. A paper receipt can establish consistency only. Source: evidence/chain-local.json.',
  ],
  [
    'Organizers can test a featured signal',
    '<table><thead><tr><th>Exit shock</th><th>Flash net</th><th>Badge</th></tr></thead>' +
      shocks +
      '</table>',
    'A leaderboard can run the free SDK after each signal. These synthetic shocks test one follower. A real CoinGecko input still needs approval.',
    'The example requires at least 80% closing coverage, no unresolved ranks and positive stressed group net. Source: packages/sponsor/index.ts and docs/COINGECKO.md.',
  ],
  [
    'Pilot one competition round',
    'Publish every result, including missed windows. Ask reviewers to repeat the calculations independently.',
    'Measure how quickly reviewers explain the reversal and how often their numbers agree.',
    'This is an invitation to a pilot. No deployment or adoption is claimed. Source: docs/PRODUCT.md.',
  ],
]
const font = readFileSync(
  'node_modules/@fontsource-variable/exo-2/files/exo-2-latin-wght-normal.woff2',
).toString('base64')
const license = readFileSync('node_modules/@fontsource-variable/exo-2/LICENSE', 'utf8')
const ribbons = ['#f0c6a2', '#c6d9e9']
  .map(
    (stroke, i) =>
      '<g stroke="' +
      stroke +
      '" transform="' +
      (i ? 'translate(0,220) scale(1,-1)' : '') +
      '">' +
      Array.from(
        { length: 21 },
        (_, j) =>
          `<path opacity="${j === 0 ? 0.82 : 0.33}" d="M0 110 C120 ${205 - j * 4} 180 ${14 + j * 5} 296 110 S440 ${30 + j * 5} 620 ${90 + j * 2}"/>`,
      ).join('') +
      '</g>',
  )
  .join('')
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Mirage · Was the profit real for everyone?</title>
<script type="text/plain" id="exo-2-license">${license}</script>
<style>
@font-face{font-family:'Exo 2';font-weight:100 900;src:url(data:font/woff2;base64,${font}) format('woff2')}
*{box-sizing:border-box}
body{margin:0;background:#1e1d1f;color:#eeeff2;font:400 30px/1.45 'Exo 2',sans-serif;overflow:hidden;-webkit-font-smoothing:antialiased}
section{width:1280px;height:720px;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(var(--scale));padding:76px 82px 54px;background:radial-gradient(ellipse 85% 83% at 67% -12%,#434247,transparent 86%),#1e1d1f;display:none}
.show{display:flex;flex-direction:column}
h1{font-size:56px;font-weight:300;line-height:1.12;margin:0;letter-spacing:-.012em}
main{display:grid;grid-template-columns:56% 1fr;gap:64px;align-items:center;margin:auto 0}
section:last-of-type main{grid-template-columns:53% 1fr}
p{margin:0;color:#d2d1d7;font-size:27px;line-height:1.5;text-wrap:pretty}
table{font-size:33px;font-weight:350;border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
th,td{text-align:right;padding:13px 16px;border-bottom:1px solid #515055}
th,footer,.brand{font-size:17px;text-transform:uppercase;font-weight:500;letter-spacing:.14em;color:#c4c3c9}
td:first-child,th:first-child{text-align:left}
td:last-child{color:#b0dec9}
section:nth-of-type(2) :is(th,td):nth-child(2){color:#f0c6a2}
section:nth-of-type(2) :is(th,td):last-child{color:#c6d9e9}
section:nth-of-type(2) tbody tr:nth-child(3){background:#c6d9e914;box-shadow:inset 2px 0 #c6d9e9}
section:nth-of-type(4) tbody tr:last-child td:last-child{color:#f3afa9}
footer{display:flex;align-items:center;gap:18px;border-top:1px solid #545358;padding-top:22px;font-size:15px}
footer img{width:36px}footer span{margin-left:auto}
aside{position:absolute;bottom:0;left:0;width:100%;font-size:21px;padding:20px 82px;background:#151416;border-top:1px solid #68676d;display:none}
.notes .show aside{display:block}
section:first-of-type{justify-content:center;padding-bottom:82px}
section:first-of-type h1{font-size:80px;width:735px;text-wrap:balance}
section:first-of-type p{margin-top:34px;max-width:690px;font-size:28px}
.brand{display:flex;align-items:center;gap:26px;font-size:19px;letter-spacing:.23em;color:#eeeff2;margin-bottom:54px}
.brand::after{content:'';height:1px;flex:1;background:linear-gradient(90deg,#eeeff25c,#eeeff211)}
.mark{position:absolute;width:300px;right:108px;top:218px}
.ribbon{position:absolute;width:540px;right:0;top:417px;mask-image:linear-gradient(90deg,transparent,black 27% 72%,transparent)}
section:last-of-type main div{font-size:42px;line-height:1.34;color:#eeeff2;font-weight:330;letter-spacing:-.012em}
@page{size:1280px 720px;margin:0}
@media print{body{overflow:visible;print-color-adjust:exact}section{position:relative;top:0;left:0;transform:none;display:flex;flex-direction:column;break-after:page}aside,.notes .show aside{display:none}}
</style><body>
${slides.map(([title, left, right, note], i) => '<section class="' + (i === 0 ? 'show' : '') + '">' + (i === 0 ? '<div class="brand">Mirage · One signal, many followers</div><svg class="ribbon" aria-hidden="true" viewBox="0 0 620 220" fill="none">' + ribbons + '</svg><img class="mark" alt="" src="' + logo + '">' : '') + '<h1>' + title + '</h1>' + (i === 0 ? '<p>' + left + '</p>' : '<main><div>' + left + '</div><p>' + right + '</p></main><footer><img alt="Mirage" src="' + logo + '">' + ['', 'Synthetic group profit, USD before fees', 'Local contract rehearsal on chain 31337', 'Synthetic calibration for one Flash follower', 'Proposed organizer pilot'][i] + '<span>0' + (i + 1) + '</span></footer>') + '<aside>' + note + '</aside></section>').join('')}
<script>
let n=0;const slides=document.querySelectorAll('section')
function adjust(){document.body.style.setProperty('--scale',Math.min(innerWidth/1280,innerHeight/720))}
adjust();onresize=adjust
function move(delta){slides[n].classList.remove('show');n=(n+delta+5)%5;slides[n].classList.add('show')}
onkeydown=e=>{if(e.key==='ArrowRight'||e.key===' ')move(1);if(e.key==='ArrowLeft')move(-1);if(e.key==='n')document.body.classList.toggle('notes')}
onclick=()=>move(1)
</script></body></html>`
writeFileSync('submission/PITCH.html', html)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.goto(pathToFileURL(resolve('submission/PITCH.html')).href)
  await page.evaluate(() => document.fonts.ready)
  const active = page.locator('.show')
  assert.equal(await page.locator('section').count(), 5)
  mkdirSync('.tmp/slides', { recursive: true })
  for (let i = 1; i <= 5; i++) {
    assert.equal(
      await active.evaluate((el) => el.scrollHeight <= 720 && el.scrollWidth <= 1280),
      true,
    )
    await page.screenshot({ path: '.tmp/slides/' + i + '.png' })
    await page.keyboard.press('ArrowRight')
  }
  await page.setViewportSize({ width: 1200, height: 630 })
  await page.screenshot({ path: 'submission/ASSETS/share.png' })
  console.log('Rendered five offline slides and the share image.')
} finally {
  await browser.close()
}
