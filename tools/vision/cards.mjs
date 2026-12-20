// Rebuild the fictional reference cards locally. No fonts or images from the network.
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const target = new URL('examples/', import.meta.url)
mkdirSync(target, { recursive: true })
const font = readFileSync(
  new URL(
    '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
    import.meta.url,
  ),
).toString('base64')
const logo = readFileSync(new URL('../../apps/web/public/mirage.svg', import.meta.url), 'utf8')
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 704, height: 448 }, offline: true })
  for (const [file, strategy, net, filled, total] of [
    ['flash', 'Flash', '-$2.00', 20, 100],
    ['harbor', 'Harbor', '+$8.00', 80, 100],
    ['covered', 'Flash', null, 12, 12],
  ]) {
    const tint = strategy === 'Flash' ? '#f0c6a2' : '#c6d9e9'
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      @font-face{font-family:Inter;src:url(data:font/woff2;base64,${font})}
      *{box-sizing:border-box}
      body{margin:0;padding:0 40px;height:100vh;background:linear-gradient(125deg,#343338,#18181b 75%);border-top:6px solid ${tint};color:#eeeff2;font:450 26px Inter;font-variant-numeric:tabular-nums}
      header,section{display:flex;align-items:center;height:90px;border-bottom:1px solid #ffffff30}
      header{font-size:20px;letter-spacing:4px;font-weight:640;height:82px}
      header svg{width:42px;margin-right:12px}
      header span{margin-left:auto;letter-spacing:0;font-weight:440;font-size:21px;color:#cfced4}
      section{height:84px;color:#d2d2d8}
      b,i{font-size:38px;font-weight:540;color:#fafafb;margin-left:auto}
      section:first-of-type b{color:${tint}}
      section:last-of-type{border:none}
      i{display:block;width:180px;height:48px;background:repeating-linear-gradient(120deg,#434349 0 6px,#38383e 6px 12px);border-radius:5px}
    </style>
    <header>${logo} MIRAGE <span>Synthetic replay</span></header>
    <section>Strategy <b>${strategy}</b></section>
    <section>Group net ${net === null ? '<i></i>' : '<b>' + net + '</b>'}</section>
    <section>Filled <b>${filled}</b></section>
    <section>Total followers <b>${total}</b></section>`)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: fileURLToPath(new URL(file + '.png', target)) })
  }
} finally {
  await browser.close()
}
