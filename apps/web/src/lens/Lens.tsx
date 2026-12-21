import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  ScanLine,
  Upload,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Download,
  TriangleAlert,
  Maximize2,
  X,
  CheckCircle2,
  CircleHelp,
  Github,
  FileSearch,
} from 'lucide-react'
import { browserRead } from './ocr'
import { highlights, parseText, parseVision } from './extraction'
import { examples } from './examples'
import { Optics } from './Optics'
import { downloadReport, type LensReport } from './report'
import {
  assess,
  checkPreview,
  empty,
  fields,
  keys,
  qualityNotes,
  valid,
  valuesOf,
  type Reading,
  type Quality,
} from './review'
import './lens.css'

const local = location.origin === 'http://127.0.0.1:4189'
const repo = 'https://github.com/AtharvDhiman/Mirage/tree/codex/source'
const offline = location.protocol === 'file:'
const browser = !local && !offline
type Result = Extract<ReturnType<typeof assess>, { report: LensReport }>

function Comparison({ result, edited }: { result: Result; edited: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const { report, flags, href, context } = result
  const { verdict, rows, source } = report
  const differs = verdict === 'Figures differ',
    missing = verdict === 'Incomplete reading'
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
    })
  }, [result])
  return (
    <div className="ml-result" ref={ref} tabIndex={-1} aria-labelledby="ml-verdict" role="region">
      <div className="ml-result-head">
        <div>
          <div className="ml-eyebrow">03 / Simulation check</div>
          <h3 id="ml-verdict" className={differs ? 'ml-diff' : missing ? 'ml-warn' : 'ml-ok'}>
            {differs ? <TriangleAlert /> : missing ? <CircleHelp /> : <CheckCircle2 />}
            {verdict}
          </h3>
          <p>
            {context}
            {edited ? ' · Includes your edits' : ''}
          </p>
        </div>
        <button className="ml-download" onClick={() => downloadReport(report)}>
          <Download /> Download report
        </button>
      </div>
      {flags.map((flag) => (
        <p key={flag} className="ml-flag">
          {flag}
        </p>
      ))}
      <table aria-label="Model reading, reviewed values and synthetic replay">
        <thead>
          <tr>
            <th>Field</th>
            {source !== 'manual' && <th>Model</th>}
            <th>Reviewed</th>
            <th>Replay</th>
            <th>Check</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.label}
              className={
                row.status === 'Differs' ? 'is-diff' : row.status === 'Missing' ? 'is-missing' : ''
              }
            >
              <th scope="row">{row.label}</th>
              {source !== 'manual' && <td>{row.original || '—'}</td>}
              <td>
                {row.reviewed || '—'}
                {source !== 'manual' && row.reviewed !== row.original && <small>Edited</small>}
              </td>
              <td>{row.replay || '—'}</td>
              <td
                className={
                  row.status === 'Match' ? 'ml-ok' : row.status === 'Differs' ? 'ml-diff' : ''
                }
              >
                {row.status}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ml-result-foot">
        <p>
          Strategy and followers set the simulation. Only the amount and fill count are checked. A
          match cannot prove a screenshot is authentic.
        </p>
        <a href={href}>
          Open this comparison <ArrowUpRight />
        </a>
      </div>
    </div>
  )
}

function Screenshot({ raw, start }: { raw: string; start: () => void }) {
  const { lines, details, amounts, rates } = highlights(raw)
  return (
    <section className="ml-review ml-insights">
      <h2>
        <span>02</span>Screenshot analysis
      </h2>
      <p role="status">
        {lines.length
          ? 'English text detected. Check the lines below against the original.'
          : 'No clear English text found. Try a larger image or crop around the text.'}
      </p>
      {lines.length > 0 && (
        <>
          <div className="ml-metrics">
            <div>
              <strong>{lines.length}</strong>Text lines
            </div>
            <div>
              <strong>{amounts}</strong>With currency
            </div>
            <div>
              <strong>{rates}</strong>With %
            </div>
          </div>
          {details.length > 0 && (
            <ul>
              {details.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <details open={!details.length}>
            <summary>
              Extracted text <ChevronDown />
            </summary>
            <pre>{raw}</pre>
          </details>
        </>
      )}
      <div className="ml-note">
        Replay needs a Flash or Harbor scorecard with a follower count. Crop to one card or enter
        its figures.
      </div>
      <button className="ml-repeat" onClick={start}>
        Review as a scorecard <ArrowRight />
      </button>
    </section>
  )
}

function Review({ reading, source }: { reading: Reading; source: LensReport['source'] }) {
  const manual = source === 'manual'
  const original = valuesOf(reading)
  const [values, setValues] = useState(original)
  const [message, setMessage] = useState('')
  const [checked, confirm] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const edited = keys.some((k) => values[k] !== original[k])
  const warnings = reading.quality ?? []
  const isBrowser = source === 'browser' || source === 'webgpu'
  const count = keys.filter((k) => original[k]).length
  const ratio =
    reading.total && reading.filled !== null ? (reading.filled / reading.total) * 100 : null
  function change(next: typeof original) {
    setResult(null)
    setMessage('')
    confirm(false)
    setValues(next)
  }
  function check(event: FormEvent) {
    event.preventDefault()
    if (warnings.length && !checked)
      return setMessage('Check the source image and confirm your review below the fields.')
    const next = assess(values, reading, source)
    if ('error' in next && next.error) return setMessage(next.error)
    if (next.report) {
      setMessage('')
      setResult(next)
    }
  }
  return (
    <>
      <section className="ml-review" aria-labelledby="review-title">
        <h2 id="review-title">
          <span>02</span>
          {manual ? 'Enter the figures' : 'Review the reading'}
        </h2>
        <p>
          {manual
            ? 'Manual review in this browser. Copy only what you can see.'
            : 'Check the sign and counts. Leave unreadable figures blank.'}
        </p>
        {isBrowser && (
          <div className="ml-summary" role="status">
            <strong>{count} of 4 fields read</strong>
            <span>
              {ratio !== null
                ? ratio > 100
                  ? 'Fills exceed followers'
                  : ratio.toLocaleString('en-US', { maximumFractionDigits: 1 }) + '% filled'
                : 'Check missing counts'}
            </span>
            <span>
              {reading.net
                ? reading.net.startsWith('-')
                  ? 'Negative net'
                  : 'Positive sign'
                : 'Check the signed amount'}
            </span>
          </div>
        )}
        {!!warnings.length && (
          <div className="ml-quality" role="status">
            <strong>
              <TriangleAlert /> Check image quality
            </strong>
            {warnings.map((q) => (
              <div key={q}>{qualityNotes[q]}</div>
            ))}
          </div>
        )}
        <form onSubmit={check} autoComplete="off">
          <div className="ml-fields">
            {keys.map((key) => {
              const status = manual
                ? ''
                : values[key] !== original[key]
                  ? 'Edited'
                  : !values[key]
                    ? 'Missing'
                    : warnings.length
                      ? 'Review'
                      : ''
              return (
                <div key={key}>
                  <div className="ml-label">
                    <label htmlFor={'ml-' + key}>{fields[key]}</label>
                    <small id={'ml-status-' + key}>{status}</small>
                  </div>
                  {key === 'strategy' ? (
                    <select
                      id="ml-strategy"
                      value={values.strategy}
                      aria-describedby="ml-status-strategy"
                      onChange={(e) => change({ ...values, strategy: e.target.value })}
                    >
                      <option value="">Unknown</option>
                      <option>Flash</option>
                      <option>Harbor</option>
                    </select>
                  ) : (
                    <input
                      type="text"
                      id={'ml-' + key}
                      aria-describedby={'ml-status-' + key}
                      inputMode={key === 'net' ? 'text' : 'numeric'}
                      value={values[key]}
                      maxLength={key === 'net' ? 20 : 6}
                      onChange={(e) => change({ ...values, [key]: e.target.value })}
                      placeholder={key === 'net' ? '± amount' : 'Unknown'}
                    />
                  )}
                </div>
              )
            })}
          </div>
          <div className="ml-context">
            <span>Flash &amp; Harbor · Simulated USD</span>
            {edited && (
              <button type="button" onClick={() => change(original)}>
                <RotateCcw /> Reset edits
              </button>
            )}
          </div>
          {!!warnings.length && (
            <label className="ml-confirm">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => {
                  confirm(e.target.checked)
                  setResult(null)
                  setMessage('')
                }}
              />
              I checked the figures and cleared unreadable values.
            </label>
          )}
          {message && <p role="alert">{message}</p>}
          <button className="ml-submit" type="submit">
            Compare with replay <ArrowRight />
          </button>
          <p className="ml-privacy">
            {manual ? 'No upload. ' : ''}Download a printable report after comparing.
          </p>
        </form>
      </section>
      {result && <Comparison result={result} edited={!manual && edited} />}
    </>
  )
}

type LocalPreview = { file: File; url: string }
export function Lens() {
  const [index, choose] = useState(0)
  const [upload, preview] = useState<LocalPreview | null>(null)
  const [live, receive] = useState<Reading | null>(null)
  const [busy, waiting] = useState(false)
  const [loaded, ready] = useState(false)
  const [error, warn] = useState('')
  const [manual, setManual] = useState(offline)
  const [engine, setEngine] = useState<'browser' | 'webgpu' | 'local'>(local ? 'local' : 'browser')
  const [progress, describe] = useState('')
  const [readingId, nextReading] = useState(0)
  const [asCard, setAsCard] = useState(false)
  const displayed = useRef<HTMLImageElement>(null)
  const lastAuto = useRef('')
  const [quality, setQuality] = useState<Quality[]>([])
  const [dragging, drag] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const controller = useRef<AbortController | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const example = examples[index]
  const image = upload?.url ?? example.image
  const reading = upload
    ? loaded && (manual || live)
      ? manual
        ? { ...empty, quality }
        : live
      : null
    : (!browser && (error || busy)) || (error && !loaded)
      ? null
      : (live ?? example.reading)
  const source = !upload && !live ? 'example' : manual ? 'manual' : engine
  const general = source === 'browser' && live && !live.strategy && !asCard
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const file = e.clipboardData?.files[0]
      if (!file || !file.type.startsWith('image/')) return
      e.preventDefault()
      select(file)
    }
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('paste', paste)
      controller.current?.abort()
    }
  }, [])
  useEffect(
    () => () => {
      if (upload) URL.revokeObjectURL(upload.url)
    },
    [upload],
  )
  function reset() {
    controller.current?.abort()
    controller.current = null
    warn('')
    waiting(false)
    ready(false)
    receive(null)
    setQuality([])
    setManual(offline)
    setAsCard(false)
    describe('')
  }
  function show(i: number) {
    reset()
    preview(null)
    choose((i + examples.length) % examples.length)
  }
  function select(file: File) {
    reset()
    if (!['image/png', 'image/jpeg'].includes(file.type) || !file.size || file.size > 4194304) {
      preview(null)
      warn('Choose a PNG or JPEG up to 4 MiB and 8 megapixels.')
      return
    }
    preview({ file, url: URL.createObjectURL(file) })
  }
  async function analyse(img: HTMLImageElement, flags: Quality[], vision = false) {
    if (!browser || controller.current) return
    const request = new AbortController()
    controller.current = request
    waiting(true)
    warn('')
    describe(vision ? 'Checking WebGPU…' : 'Preparing the on-device reader…')
    try {
      if (upload) {
        const head = new Uint8Array(await upload.file.slice(0, 8).arrayBuffer())
        if (request.signal.aborted) return
        const signature =
          upload.file.type === 'image/png' ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255]
        if (!signature.every((b, i) => head[i] === b)) {
          ready(false)
          warn('The file contents do not match the selected image format.')
          return
        }
      }
      const raw = await browserRead(img, vision, request.signal, describe)
      if (request.signal.aborted) return
      const result = vision ? parseVision(raw) : parseText(raw)
      setAsCard(false)
      setEngine(vision ? 'webgpu' : 'browser')
      setManual(false)
      nextReading((id) => id + 1)
      receive({ ...result, quality: flags })
      if (vision && !keys.some((k) => result[k] !== null))
        warn(
          'VisionPsy2 could not identify any scorecard fields. Try a closer crop or use the text reader.',
        )
    } catch (err) {
      if (request.signal.aborted) return
      warn(err instanceof Error ? err.message : 'Could not read this screenshot.')
      if (!live && upload) setManual(true)
    } finally {
      if (controller.current === request) {
        waiting(false)
        controller.current = null
      }
    }
  }
  async function read() {
    if (!local || !loaded || busy || controller.current) return
    const request = new AbortController()
    controller.current = request
    waiting(true)
    warn('')
    receive(null)
    try {
      // The loopback reader gets the exact card displayed, never an expected
      // answer, example ID or filename. Switching images cancels both requests.
      let file: Blob
      if (upload) file = upload.file
      else {
        const imageResponse = await fetch(example.image, {
          mode: 'same-origin',
          credentials: 'omit',
          redirect: 'error',
          signal: request.signal,
        })
        if (!imageResponse.ok) throw Error('Example unavailable')
        file = await imageResponse.blob()
      }
      const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer())
      const magic = file.type === 'image/png' ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255]
      if (request.signal.aborted) return
      if (!magic.every((value, i) => bytes[i] === value)) {
        ready(false)
        warn('The file contents do not match the selected image format.')
        return
      }
      const response = await fetch('/read', {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': file.type, 'X-Mirage-Lens': '1' },
        body: file,
        signal: request.signal,
      })
      if (request.signal.aborted) return
      if (!response.ok) {
        const errors: Record<number, string> = {
          413: 'Choose an image up to 4 MiB and 8 megapixels.',
          415: 'Use a single, non-animated PNG or JPEG.',
          422: 'Crop the image to one readable scoreboard and try again.',
          429: 'The previous image is still processing. Wait for it to finish and try again.',
          503: 'Local inference failed. Check the downloaded checkpoint and available memory.',
        }
        return warn(errors[response.status] || 'Could not read the image. Check the local server.')
      }
      const result: unknown = await response.json()
      if (request.signal.aborted) return
      if (!valid(result))
        return warn('Unexpected model response. Check the local reader and retry.')
      receive(result)
    } catch {
      if (!request.signal.aborted)
        warn('Could not read this image. Check your local VisionPsy2 server and try again.')
    } finally {
      if (controller.current === request) {
        waiting(false)
        controller.current = null
      }
    }
  }

  return (
    <main className="mirage-lens" data-experience="">
      <div className="ml-wrap">
        <div className="ml-top">
          <a className="ml-brand" href="#/mirage" aria-label="Mirage home">
            <img alt="" src="./mirage.svg" /> Mirage
          </a>
          <nav aria-label="Mirage">
            <a href="#/lens" aria-current="page">
              Lens
            </a>
            <a href="#/mirage">Story</a>
            <a href="#/compare">
              Compare <ArrowUpRight />
            </a>
            <a href={repo} aria-label="GitHub source">
              <Github />
            </a>
          </nav>
        </div>
        <div className="ml-intro">
          <div>
            <div className="ml-eyebrow">
              <ScanLine /> {browser ? 'On-device AI' : 'Scorecard review'} <i /> QVAC VisionPsy2
            </div>
            <h1>
              Mirage <em>Lens</em>
            </h1>
            <p>
              {browser
                ? 'Choose, drop or paste a screenshot. Lens reads English text and figures on your device. Compare a Flash or Harbor card with the simulation.'
                : 'Check a screenshot against a simulated order book. Spot flipped signs, missing amounts and mismatched fills.'}
            </p>
          </div>
          <Optics />
        </div>
        <div
          className={'ml-body' + (dragging ? ' is-dragging' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            drag(true)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) drag(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            drag(false)
            const file = e.dataTransfer.files[0]
            if (file) select(file)
          }}
        >
          <section className="ml-source" aria-labelledby="source-title">
            <h2 id="source-title">
              <span>01</span>Source image
            </h2>
            <div className="ml-pick">
              <select
                aria-label="Example scoreboard"
                value={upload || error ? '' : index}
                onChange={(e) => show(Number(e.target.value))}
              >
                {(upload || error) && (
                  <option value="" disabled>
                    {upload ? 'Your screenshot' : 'Select an example'}
                  </option>
                )}
                {examples.map((item, i) => (
                  <option key={i} value={i}>
                    {item.title}
                  </option>
                ))}
              </select>
              <input
                hidden
                ref={picker}
                type="file"
                accept="image/png,image/jpeg"
                aria-label="Local scoreboard file"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) select(file)
                }}
              />
              <button type="button" onClick={() => picker.current?.click()}>
                <Upload /> Choose image
              </button>
            </div>
            {(!error || upload || loaded) && (
              <div className="ml-image" aria-busy={busy}>
                <img
                  ref={displayed}
                  key={image}
                  alt={upload ? 'Local scoreboard preview' : example.title}
                  src={image}
                  onLoad={({ currentTarget }) => {
                    if (
                      upload &&
                      currentTarget.naturalWidth * currentTarget.naturalHeight > 8_000_000
                    ) {
                      ready(false)
                      warn(
                        'This image exceeds 8 megapixels. Crop to the scoreboard and choose it again.',
                      )
                      return
                    }
                    if (upload) {
                      const flags = checkPreview(currentTarget)
                      setQuality(flags)
                      if (browser && lastAuto.current !== image) {
                        lastAuto.current = image
                        void analyse(currentTarget, flags)
                      }
                    }
                    ready(true)
                  }}
                  onError={() => {
                    ready(false)
                    warn('Image preview unavailable. Choose a valid image.')
                  }}
                />
                {loaded && (
                  <button
                    type="button"
                    aria-label="Enlarge image"
                    className="ml-enlarge"
                    onClick={() => dialog.current?.showModal()}
                  >
                    <Maximize2 />
                  </button>
                )}
                {busy && <i className="ml-scan" />}
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="ml-carousel">
              <button aria-label="Previous example" onClick={() => show(index - 1)}>
                <ChevronLeft />
              </button>
              <span>
                {upload || error
                  ? 'Try an example'
                  : 'Example ' + (index + 1) + ' / ' + examples.length}
              </span>
              <button aria-label="Next example" onClick={() => show(index + 1)}>
                <ChevronRight />
              </button>
              {reading && source !== 'manual' && !general && (
                <details className="ml-raw" key={image + source}>
                  <summary>
                    <ChevronDown />
                    {source === 'browser' ? 'Extracted text' : 'Raw answer'}
                  </summary>
                  <pre>{reading.raw || 'Empty response'}</pre>
                </details>
              )}
            </div>
            {browser ? (
              <>
                {busy ? (
                  <div className="ml-running">
                    <span role="status">{progress}</span>
                    <button
                      onClick={() => {
                        controller.current?.abort()
                        if (upload && !live) setManual(true)
                      }}
                    >
                      Stop
                    </button>
                  </div>
                ) : (
                  <p className="ml-note" role="status">
                    {live
                      ? engine === 'webgpu'
                        ? 'VisionPsy2 · WebGPU'
                        : 'Tesseract · Browser AI'
                      : upload
                        ? 'Manual review'
                        : loaded
                          ? 'Recorded example · VisionPsy2-850M'
                          : ''}
                    {loaded && ' · Your image stays on this device.'}
                  </p>
                )}
                {loaded && !busy && (
                  <div className="ml-readers">
                    <button
                      className="ml-repeat"
                      onClick={() => displayed.current && void analyse(displayed.current, quality)}
                    >
                      <ScanLine />
                      {upload ? 'Read again' : 'Read example with AI'}
                    </button>
                    <details>
                      <summary>
                        VisionPsy2 <ChevronDown />
                      </summary>
                      <p className="ml-note">
                        Optional WebGPU model for scorecards. First use downloads about 810 MB of
                        weights from Hugging Face plus 28 MB of runtime files. Downloads can repeat
                        if browser storage is limited. Requires a compatible GPU. A new reading
                        replaces edits.
                      </p>
                      <button
                        className="ml-repeat"
                        onClick={() =>
                          displayed.current && void analyse(displayed.current, quality, true)
                        }
                      >
                        Run VisionPsy2 on this device <ArrowRight />
                      </button>
                    </details>
                  </div>
                )}
              </>
            ) : (
              <p className="ml-note">
                {live
                  ? 'Live model output'
                  : upload
                    ? manual
                      ? 'This image stays in your browser.'
                      : 'Only the local reader receives this file when you choose Read image.'
                    : busy
                      ? 'Reading example on this computer…'
                      : error
                        ? 'Choose another example or retry.'
                        : 'Recorded model output · VisionPsy2-850M'}
              </p>
            )}
            {local && !upload && loaded && !busy && (
              <button className="ml-repeat" onClick={read}>
                <ScanLine /> Read example locally
              </button>
            )}
            {upload && local && loaded && !busy && (manual || live) && (
              <button
                className="ml-repeat"
                onClick={() => {
                  setManual(false)
                  receive(null)
                  warn('')
                }}
              >
                Return to image reader
              </button>
            )}
          </section>
          {general && live ? (
            <Screenshot raw={live.raw} start={() => setAsCard(true)} />
          ) : reading ? (
            <Review
              key={(upload ? upload.url : index) + source + readingId}
              reading={reading}
              source={source}
            />
          ) : (
            <section className="ml-review">
              <h2>
                <span>02</span>
                {busy && browser ? 'Analysing screenshot' : local ? 'Local reading' : 'Review'}
              </h2>
              <p>
                {browser && busy
                  ? 'Lens is reading the image here in your browser. You can stop at any time.'
                  : local && (upload || busy)
                    ? 'Run VisionPsy2 on your computer. The first read can take a minute.'
                    : 'Choose a clear image or try one of the examples.'}
              </p>
              {(upload || busy) && local && (
                <>
                  <button
                    className="ml-submit"
                    type="button"
                    onClick={read}
                    disabled={!loaded || busy}
                  >
                    <ScanLine />
                    {busy ? 'Reading image…' : 'Read image'}
                  </button>
                  {busy ? (
                    <button
                      className="ml-cancel"
                      onClick={() => {
                        controller.current?.abort()
                        warn('Stopped waiting. A local read already started may still finish.')
                      }}
                    >
                      Stop waiting
                    </button>
                  ) : upload ? (
                    <button
                      disabled={!loaded}
                      className="ml-cancel"
                      onClick={() => {
                        warn('')
                        setManual(true)
                      }}
                    >
                      Enter manually
                    </button>
                  ) : null}
                </>
              )}
            </section>
          )}
          <div className="ml-foot">
            <p>
              <FileSearch />{' '}
              {local
                ? 'Drop a Flash or Harbor scorecard for local AI reading.'
                : browser
                  ? 'Free on-device reading · No sign-in.'
                  : 'Drop a Flash or Harbor scorecard for manual review.'}{' '}
              PNG or JPEG up to 4 MiB and 8 MP.
            </p>
            <a href={repo.replace('/tree/', '/blob/') + '/tools/vision/RESULTS.md'}>
              Evaluation <ArrowUpRight />
            </a>
          </div>
        </div>
        <details className="ml-guide">
          <summary>
            How does Lens check a scorecard? <ChevronDown />
          </summary>
          <p>
            {browser
              ? 'Lens uses Tesseract to read English text in your browser, then looks for the labels Strategy, Total followers, Group net and Filled. A signed amount needs two decimal places. You can also run the independent WebGPU conversion of VisionPsy2 on a compatible device.'
              : local
                ? 'VisionPsy2 reads the card on your local server.'
                : 'Enter the numbers manually in this offline copy.'}{' '}
            Examples open with saved model answers.
          </p>
          <p>
            Check each value, then compare. Mirage runs a separate simulation with the chosen
            strategy and crowd size. Missing numbers stay unknown. Reports include the reviewed
            figures and any VisionPsy2 answer. The image and full OCR transcript stay out of the
            report.
          </p>
          <a href="#/method">
            Explore the replay method <ArrowUpRight />
          </a>
        </details>
        <dialog ref={dialog} className="ml-modal" aria-label="Enlarged scorecard">
          <button aria-label="Close image" onClick={() => dialog.current?.close()}>
            <X />
          </button>
          <img src={image} alt="Enlarged source image" />
        </dialog>
      </div>
    </main>
  )
}
