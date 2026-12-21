// Render invented scorecards. The reader never receives the rendering data.
import { chromium } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const browser = await chromium.launch()
try {
  for (const [name, strategy, n, filled, net, width, height] of [
    ['reversed', 'Flash', 100, 20, '+$2.00', 500, 312],
    ['ticket', 'Harbor', 37, 37, '+$7.40', 500, 312],
    ['blurred', 'Flash', 100, 20, '-$2.00', 370, 250],
    ['clipped', 'Harbor', 37, 37, '+$7.40', 600, 348],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, offline: true })
    const small = name === 'blurred'
    const rows =
      name === 'clipped'
        ? [
            ['Strategy', strategy],
            ['Total followers', n],
            ['Filled', filled],
            ['Group net', net],
          ]
        : [
            ['Total followers', n],
            ['Strategy', strategy],
            ['Filled', filled],
            ['Group net', net],
          ]
    const css = `
      body{color:#192323;background:#f6f4ed;margin:30px;font:21px Arial}
      h2{font-size:18px;letter-spacing:3px;color:#375766}
      section{padding:12px 0;border-top:1px solid #c3c1bc}b{float:right;font-size:23px}
      ${small ? 'body{margin:14px;filter:blur(1.65px);font-size:17px}h2{font-size:13px}b{font-size:19px}' : ''}
      ${name === 'clipped' ? 'body{margin:42px;background:#202b37;color:#f3eee8}h2{color:#ffcf9f}section{padding:15px 0}section:last-child b{transform:translateX(83px)}' : ''}
    `
    await page.setContent(
      `<style>${css}</style><h2>MIRAGE / FICTIONAL CARD</h2>${rows.map(([key, value]) => `<section>${key} <b>${value}</b></section>`).join('')}`,
    )
    await page.screenshot({
      path: fileURLToPath(new URL('./examples/' + name + '.png', import.meta.url)),
    })
    await page.close()
  }
} finally {
  await browser.close()
}
