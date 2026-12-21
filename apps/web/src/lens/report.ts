export type LensReport = {
  source: 'browser' | 'webgpu' | 'local' | 'example' | 'manual'
  raw: string
  warnings: string[]
  verdict: string
  rows: { label: string; original: string; reviewed: string; replay: string; status: string }[]
  generatedAt: string
}

const sources = {
  browser: 'Browser OCR',
  webgpu: 'Browser WebGPU reading',
  local: 'Local model reading',
  example: 'Recorded example',
  manual: 'Manual entry',
}

const visionSources = {
  local: 'Processed on the local desktop reader.',
  example: 'Saved answer from an example card.',
  webgpu:
    'Processed in this browser using WebGPU and the independent cynthiateeters/VisionPsy2-850M-ONNX conversion (q4f16/fp16).',
}

// Data from the reader, including unstructured replies, is always inert text.
function text(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function renderRow(row: LensReport['rows'][number], model: boolean) {
  const { original, reviewed, replay, status } = row
  const change =
    !model || original === reviewed ? '' : !original ? 'Added' : !reviewed ? 'Cleared' : 'Edited'
  const style = status === 'Differs' || status === 'Missing' ? 'flag' : ''
  return `<tr class="${style}">
      <th scope="row">${text(row.label)}</th>
      ${model ? `<td>${text(original) || '—'}</td>` : ''}
      <td>${text(reviewed) || '—'}${change ? `<small>${change}</small>` : ''}</td>
      <td>${text(replay) || '—'}</td>
      <td><strong>${text(status)}</strong></td>
    </tr>`
}

const styles = `
  *{box-sizing:border-box}
  body{background:#f6f4ef;color:#192b3c;font:15px/1.55 system-ui,sans-serif;margin:0;overflow-wrap:anywhere}
  main{width:min(100%,56rem);margin:2rem auto;background:white;padding:clamp(1rem,5vw,3.25rem)}
  header,footer{display:flex;align-items:baseline;justify-content:space-between;gap:.4rem 1rem;flex-wrap:wrap;padding:.7rem 0;font-size:.82em}
  header{border-block:3px solid #152e45;border-bottom-width:1px}
  header strong,h2,small{text-transform:uppercase;font-weight:700;letter-spacing:.105em;color:#93401b}
  h1{font:normal clamp(2.1rem,5vw,3.3rem)/1.1 Georgia,serif;letter-spacing:-.03em;margin:.2em 0}
  h2{font-size:.82em;margin:1.8em 0 .5em}
  p{margin:.5em 0}
  .label{margin:1.6em 0 .2em;font-size:.92em;font-weight:600}
  .muted,footer{color:#455769}
  table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;table-layout:fixed;font-size:.95em}
  th,td{border-bottom:1px solid #bec8ce;padding:.65em .3em;text-align:right;vertical-align:top}
  th[scope=row],th:first-child{text-align:left;width:23%}
  thead th{border-block:1px solid #152e45}
  small{display:block;font-size:.77em}
  .flag{background:#fff6ed}
  .flag strong{color:#923b15}
  ul{padding:.5em 1em .5em 2.1em;border-left:3px solid #ad542b;margin:.5em 0;background:#fff6ed}
  li+li{margin-top:.35em}
  pre{border-left:2px solid #81909d;margin:.8em 0;padding:.4em 1em;white-space:pre-wrap;font: .91em/1.45 ui-monospace,Consolas,monospace}
  .note,section{font-size:.91em}
  footer{margin-top:2em;border-top:1px solid #152e45}
  @media screen and (max-width:560px){
    main{margin:auto;padding:.8rem}body{font-size:14px}table{font-size:clamp(11px,2.8vw,14px)}
    td,th{padding:.8em .12em}th[scope=row],th:first-child{width:21%}small{letter-spacing:0}
  }
  @page{margin:16mm}
  @media print{
    body{background:white;font-size:10pt}main{width:100%;padding:0;margin:0}
    h1{font-size:26pt}h2{margin-top:1.25em;break-after:avoid}
    tr,li,footer,header{break-inside:avoid}td,th{padding:.45em .3em}
  }`

function readerEvidence({ source, raw }: LensReport) {
  if (source === 'manual') return ''
  // Full-page OCR can capture unrelated personal details outside the card.
  // Keep only the extracted fields in the exported comparison.
  if (source === 'browser')
    return `<section>
      <h2>Browser reading</h2>
      <p><strong>Tesseract.js · English LSTM</strong> read the screenshot on this device in the browser.</p>
      <p>The OCR column shows the extracted fields. The export omits the full screenshot text for privacy.</p>
    </section>`
  return `<section>
      <h2>Model evidence</h2>
      <p><strong>QVAC VisionPsy2-850M</strong> · ${visionSources[source]}</p>
      <p><strong>Prompt</strong> · Transcribe the scoreboard. Return only a JSON object with keys strategy (name), net (signed dollar amount including the sign), filled (integer), total (total followers as an integer). Use null for any hidden or unreadable value. Do not guess.</p>
      <h2>Original model answer</h2>
      <pre>${text(raw) || 'Empty response'}</pre>
    </section>`
}

export function renderReport(data: LensReport): string {
  const model = data.source !== 'manual'
  const column = data.source === 'browser' ? 'OCR' : 'Model'
  const date = new Date(data.generatedAt)
  const stamp = Number.isFinite(date.getTime()) ? date.toISOString() : ''
  const time = stamp
    ? `<time datetime="${stamp}">${stamp.slice(0, 10)} · ${stamp.slice(11, 19)} UTC</time>`
    : 'Time unavailable'
  const changes = model ? data.rows.filter((r) => r.original !== r.reviewed).length : 0
  const review = model
    ? `${changes} reviewer ${changes === 1 ? 'change' : 'changes'} after normalization.`
    : 'The reviewer entered these figures directly. No model ran.'
  const notes = data.warnings.length
    ? `<section><h2>Review notes</h2><ul>${data.warnings.map((w) => '<li>' + text(w) + '</li>').join('')}</ul></section>`
    : ''
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mirage Lens · Scorecard verification</title>
<style>${styles}</style></head>
<body><main>
  <header><strong>Mirage Lens / Scorecard verification</strong>${time}</header>
  <p class="label">${sources[data.source]} · Simulated USD</p>
  <h1>${text(data.verdict)}</h1>
  <p class="muted">${review}</p>
  <h2 id="figures">Review and replay</h2>
  <table aria-labelledby="figures">
    <thead><tr><th scope="col">Field</th>${model ? '<th scope="col">' + column + '</th>' : ''}<th scope="col">Reviewed</th><th scope="col">Replay</th><th scope="col">Check</th></tr></thead>
    <tbody>${data.rows.map((row) => renderRow(row, model)).join('')}</tbody>
  </table>
  <p class="note muted">Mirage runs the simulation with the reviewed strategy and follower count. It compares the reviewed group net and filled orders with the replay results. A dash means unavailable or inapplicable.</p>
  ${notes}
  ${readerEvidence(data)}
  <section><h2>Scope</h2><p>This check covers fictional Flash and Harbor scorecards. A match cannot establish image authenticity, confirm a real trade or predict returns.</p></section>
  <footer><span>Mirage Lens · Local export</span><span>Source image and file name excluded</span></footer>
</main></body></html>`
}

export function downloadReport(data: LensReport): void {
  const blob = new Blob([renderReport(data)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  try {
    link.download = 'mirage-lens-report.html'
    link.href = url
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    // Give the browser time to start the download before releasing its blob.
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}
