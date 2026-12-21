import { readFile, writeFile } from 'node:fs/promises'
const url = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml'
const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
if (!response.ok) throw Error('ECB download failed')
const raw = await response.text()
const records = Array.from(
  raw.matchAll(
    /<Cube time=["'](2024-06-0[34567])["']>\s*<Cube currency=["']USD["'] rate=["']([0-9.]+)["']/g,
  ),
  (m) => ({ day: m[1], usd: m[2] }),
).sort((a, b) => a.day.localeCompare(b.day))
if (
  records.length !== 5 ||
  records.some(({ day, usd }, i) => day !== '2024-06-0' + (i + 3) || !/^1\.\d{1,4}$/.test(usd))
)
  throw Error('Missing or unexpected ECB record')
const output =
  JSON.stringify(
    {
      source: 'European Central Bank',
      url,
      terms: 'https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html',
      market: 'EUR/USD',
      zone: 'Europe/Frankfurt',
      unit: 'USD per EUR',
      records,
    },
    null,
    2,
  ) + '\n'
const path = 'packages/arena-lab/ecb.json'
if (process.argv.includes('--write')) await writeFile(path, output)
else if ((await readFile(path, 'utf8')).replaceAll('\r\n', '\n') !== output)
  throw Error('EUR/USD source differs')
console.log(records)
