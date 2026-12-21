import { expect, test, vi } from 'vitest'
import { downloadReport, renderReport, type LensReport } from '../apps/web/src/lens/report'

const sample: LensReport = {
  source: 'local',
  raw: '{"strategy":"Flash","net":"+2.00","total":100,"filled":20}',
  warnings: ['Check the sign.'],
  verdict: 'Both figures match',
  generatedAt: '2026-12-20T05:05:02.123Z',
  rows: [
    { label: 'Strategy', original: 'Flash', reviewed: 'Flash', replay: '', status: 'Input' },
    {
      label: 'Group net (USD)',
      original: '+$2.00',
      reviewed: '−$2.00',
      replay: '−$2.00',
      status: 'Match',
    },
  ],
}

test('a local report shows the model, correction, simulation and UTC time', () => {
  const page = renderReport(sample)
  expect(page).toContain('Local model reading')
  expect(page).toContain('2026-12-20 · 05:05:02 UTC')
  expect(page).toContain('QVAC VisionPsy2-850M')
  expect(page).toContain('Transcribe the scoreboard')
  expect(page).toContain('1 reviewer change after normalization.')
  expect(page).toContain('Check the sign.')
  expect(page).toContain('+$2.00</td>')
  expect(page).toContain('−$2.00<small>Edited</small>')
  expect(page).toContain('−$2.00</td>')
  expect(page).toContain('&quot;strategy&quot;')
  expect(page).toContain('cannot establish image authenticity')
  expect(page).toContain('@media print')
  expect(page).not.toMatch(/<(?:script|link|img|iframe|form)\b|https?:\/\//i)
})

test('recorded responses distinguish missing, added, and cleared values', () => {
  const page = renderReport({
    ...sample,
    source: 'example',
    verdict: 'Incomplete reading',
    warnings: [],
    rows: [
      { label: 'Filled orders', original: '', reviewed: '0', replay: '20', status: 'Differs' },
      {
        label: 'Group net (USD)',
        original: '+$2.00',
        reviewed: '',
        replay: '−$2.00',
        status: 'Missing',
      },
    ],
  })
  expect(page).toContain('Recorded example')
  expect(page).toContain('Incomplete reading')
  expect(page).toContain('0<small>Added</small>')
  expect(page).toContain('—<small>Cleared</small>')
  expect(page).toContain('2 reviewer changes')
  expect(page).not.toContain('Review notes')
  expect(page).not.toContain('Local model reading')
})

test('manual entry omits stale raw text and model values', () => {
  const page = renderReport({ ...sample, source: 'manual', raw: 'private data' })
  expect(page).toContain('Manual entry')
  expect(page).toContain('No model ran')
  expect(page).not.toMatch(/private data|\+\$2\.00|QVAC|<pre>|>Model<|reviewer change/)
})

test('raw text, notes and every row value stay inert on disk', () => {
  const bad = '</pre><img src=x><script>"&"</script>'
  const page = renderReport({
    ...sample,
    generatedAt: bad,
    raw: bad,
    warnings: [bad],
    verdict: bad,
    rows: [{ label: bad, original: bad, reviewed: bad, replay: bad, status: bad }],
  })
  expect(page).toContain("default-src 'none'")
  expect(page).toContain('Time unavailable')
  expect(page).not.toMatch(/<img|<script/i)
  expect(page.match(/&lt;script&gt;&quot;&amp;&quot;/g)).toHaveLength(8)
})

test('download uses a temporary HTML blob and cleans it up', async () => {
  const link = { download: '', href: '', click: vi.fn(), remove: vi.fn() }
  const append = vi.fn()
  vi.stubGlobal('document', { body: { append }, createElement: () => link })
  vi.useFakeTimers()
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  try {
    downloadReport(sample)
    expect(link).toMatchObject({ download: 'mirage-lens-report.html', href: 'blob:test' })
    expect(append).toHaveBeenCalledWith(link)
    expect(link.click).toHaveBeenCalledOnce()
    expect(link.remove).toHaveBeenCalledOnce()
    const blob = create.mock.calls[0][0] as Blob
    expect(blob.type).toBe('text/html;charset=utf-8')
    expect(await blob.text()).toEqual(renderReport(sample))
    expect(revoke).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(revoke).toHaveBeenCalledWith('blob:test')
  } finally {
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
