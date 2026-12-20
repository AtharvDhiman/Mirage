import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, ArrowUpRight, ChevronDown, RotateCcw, ScanLine, Upload } from 'lucide-react'
import { sample } from '../../../../packages/data'
import { replay, type Strategy } from '../../../../packages/engine'
import { money, num } from '../shared'
import { link, start } from '../state'
import { examples } from './examples'
import './lens.css'

type Reading = {
  strategy: Strategy | null
  total: number | null
  filled: number | null
  net: string | null
  raw: string
}
type Field = Exclude<keyof Reading, 'raw'>
const fields: Record<Field, string> = {
  strategy: 'Strategy',
  total: 'Followers',
  net: 'Group net (USD)',
  filled: 'Filled orders',
}
const local = location.origin === 'http://127.0.0.1:4189'
const setup = 'https://github.com/AtharvDhiman/Mirage/tree/codex/source/tools/vision'
const decimal = /^[+-]?\d+(?:\.\d{1,2})?$/
const inRange = (n: number, lower: number) => Number.isInteger(n) && n >= lower && n <= 10000

function valid(input: unknown): input is Reading {
  if (!input || typeof input !== 'object') return false
  const { strategy, net, filled, total, raw } = input as Reading
  return (
    (strategy === null || strategy === 'Flash' || strategy === 'Harbor') &&
    (net === null || (typeof net === 'string' && decimal.test(net))) &&
    (total === null || inRange(total, 1)) &&
    (filled === null || inRange(filled, 0)) &&
    typeof raw === 'string'
  )
}

function cents(decimal: string) {
  const [whole, fraction = ''] = decimal.replace(/^[+-]/, '').split('.')
  return (decimal.startsWith('-') ? -1n : 1n) * BigInt(whole + fraction.padEnd(2, '0'))
}

function compare(strategy: Strategy, total: number, net: string, filled: string) {
  const group = replay(sample(strategy, 'crossing'), total).at(total)
  return {
    href: link({ ...start, strategy, n: total }),
    context: strategy + ' · ' + num(total) + (total === 1 ? ' follower' : ' followers'),
    rows: [
      {
        name: 'Group net',
        input: net ? money(cents(net), true) : null,
        replay: money(group.net, true),
      },
      {
        name: 'Filled',
        input: filled ? num(Number(filled)) : null,
        replay: num(group.filled),
      },
    ],
  }
}

function Review({ reading }: { reading: Reading }) {
  const original = {
    strategy: reading.strategy ?? '',
    total: String(reading.total ?? ''),
    net: reading.net ?? '',
    filled: String(reading.filled ?? ''),
  }
  const [values, setValues] = useState(original)
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<ReturnType<typeof compare> | null>(null)
  const output = useRef<HTMLDivElement>(null)
  const keys = Object.keys(fields) as Field[]
  const edited = keys.filter((key) => values[key] !== original[key])
  const missing = result?.rows.some((row) => row.input === null)
  const differs = result?.rows.some((row) => row.input !== null && row.input !== row.replay)
  useEffect(() => {
    if (result) output.current?.focus()
  }, [result])

  function change(next: typeof original) {
    setResult(null)
    setMessage('')
    setValues(next)
  }
  function check(event: FormEvent) {
    event.preventDefault()
    const { strategy } = values
    const total = values.total.trim()
    const filled = values.filled.trim()
    const net = values.net.trim().replace(/^−/, '-')
    if (strategy !== 'Flash' && strategy !== 'Harbor')
      return setMessage('Choose a strategy to run the replay.')
    if (!/^\d+$/.test(total) || !inRange(Number(total), 1))
      return setMessage('Enter a follower count from 1 to 10,000.')
    if (net && !decimal.test(net))
      return setMessage('Enter dollars with up to two decimal places, such as −2.00.')
    if (filled && (!/^\d+$/.test(filled) || !inRange(Number(filled), 0)))
      return setMessage('Use a whole number from 0 to 10,000 for filled orders.')
    setResult(compare(strategy, Number(total), net, filled))
  }
  return (
    <section className="ml-review" aria-labelledby="review-title">
      <h2 id="review-title">
        <span>02</span> Review the reading
      </h2>
      <p>Check each value against the image. Leave unreadable figures blank.</p>
      <form onSubmit={check} autoComplete="off">
        <div className="ml-fields">
          {keys.map((key) => (
            <div key={key}>
              <div className="ml-label">
                <label htmlFor={'ml-' + key}>{fields[key]}</label>
                <small id={'ml-status-' + key}>
                  {edited.includes(key) ? 'Edited' : !original[key] ? 'Missing' : ''}
                </small>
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
                  id={'ml-' + key}
                  type="text"
                  inputMode={key === 'net' ? 'text' : 'numeric'}
                  aria-describedby={'ml-status-' + key}
                  value={values[key]}
                  placeholder="Unknown"
                  onChange={(e) => change({ ...values, [key]: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
        <div className="ml-context">
          <span>Original comparison · Synthetic replay</span>
          {edited.length > 0 && (
            <button type="button" onClick={() => change(original)}>
              <RotateCcw /> Reset edits
            </button>
          )}
        </div>
        <button className="ml-submit" type="submit">
          Compare with replay <ArrowRight />
        </button>
        {message && <p role="alert">{message}</p>}
      </form>
      {result && (
        <div
          className="ml-result"
          ref={output}
          tabIndex={-1}
          aria-labelledby="ml-verdict"
          role="region"
        >
          <h3 id="ml-verdict">
            {differs ? 'Figures differ' : missing ? 'Incomplete reading' : 'Both figures match'}
          </h3>
          <p>
            {result.context}
            {edited.length > 0 ? ' · Includes your edits' : ''}
          </p>
          <table aria-label="Reviewed values and synthetic replay">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Reviewed</th>
                <th>Replay</th>
                <th>Check</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.name}>
                  <th scope="row">{row.name}</th>
                  <td>{row.input ?? '—'}</td>
                  <td>{row.replay}</td>
                  <td
                    className={
                      row.input === null ? '' : row.input === row.replay ? 'ml-ok' : 'ml-diff'
                    }
                  >
                    {row.input === null
                      ? 'Missing'
                      : row.input === row.replay
                        ? 'Match'
                        : 'Differs'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <a href={result.href}>
            Open this comparison <ArrowUpRight />
          </a>
        </div>
      )}
    </section>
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
  const controller = useRef<AbortController | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const example = examples[index]
  const reading: Reading | null = error ? null : upload ? live : example.reading
  const image = upload?.url ?? example.image
  useEffect(
    () => () => {
      controller.current?.abort()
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
  }
  function select(file: File) {
    reset()
    if (
      !local ||
      !['image/png', 'image/jpeg'].includes(file.type) ||
      !file.size ||
      file.size > 4194304
    ) {
      preview(null)
      warn('Choose a PNG or JPEG up to 4 MiB and 8 megapixels.')
      return
    }
    preview({ file, url: URL.createObjectURL(file) })
  }
  async function read() {
    if (!local || !upload || !loaded || busy) return
    const request = new AbortController()
    controller.current = request
    const { file } = upload
    waiting(true)
    warn('')
    receive(null)
    try {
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
            <img alt="" src="./mirage.svg" />
            Mirage
          </a>
          <nav aria-label="Mirage">
            <a href="#/compare">Compare</a>
            <a href="#/pulse">Pulse</a>
          </nav>
        </div>
        <div className="ml-intro">
          <div>
            <span className="ml-id">VisionPsy2-850M · Image reader</span>
            <h1>
              Mirage <em>Lens</em>
            </h1>
            <p>Read a fictional scoreboard and check its figures against a synthetic order book.</p>
          </div>
          <svg className="ml-optics" viewBox="0 0 360 150" aria-hidden="true">
            {Array.from({ length: 19 }, (_, i) => (
              <ellipse
                key={i}
                cx={180 + i * 3.5}
                cy="75"
                rx="87"
                ry="42"
                transform={'rotate(' + (i * 5 - 64) + ' ' + (180 + i * 3.5) + ' 75)'}
                stroke={i < 9 ? '#f0c6a2' : '#c6d9e9'}
                opacity={0.25 + 0.36 * Math.sin((i / 18) * Math.PI)}
              />
            ))}
          </svg>
        </div>
        <div className="ml-body">
          <section className="ml-source" aria-labelledby="source-title">
            <h2 id="source-title">
              <span>01</span> Scoreboard
            </h2>
            <div className="ml-pick">
              <select
                aria-label="Example scoreboard"
                value={upload || error ? '' : index}
                onChange={(e) => {
                  reset()
                  preview(null)
                  choose(Number(e.target.value))
                }}
              >
                {(upload || error) && (
                  <option value="" disabled>
                    {upload ? 'Local image' : 'Select a scoreboard'}
                  </option>
                )}
                {examples.map((item, i) => (
                  <option key={i} value={i}>
                    {item.title}
                  </option>
                ))}
              </select>
              {local && (
                <>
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
                </>
              )}
            </div>
            {(!error || upload) && (
              <div className="ml-image" aria-busy={busy}>
                <img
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
                    ready(true)
                  }}
                  onError={() => {
                    ready(false)
                    warn('Image preview unavailable. Choose a valid image.')
                  }}
                />
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            {reading && (
              <details className="ml-raw" open>
                <summary>
                  <ChevronDown /> Raw answer{' '}
                  <span>{upload ? 'Live model output' : 'Recorded model output'}</span>
                </summary>
                <pre>{reading.raw || 'Empty response'}</pre>
              </details>
            )}
            <p className="ml-note">
              {local ? (
                'PNG or JPEG up to 4 MiB and 8 megapixels. Only the local reader receives the image when you choose Read image.'
              ) : (
                <>
                  Examples use recorded answers.{' '}
                  <a href={setup}>
                    Set up local reading <ArrowUpRight />
                  </a>{' '}
                  to use your own image.
                </>
              )}
            </p>
          </section>
          {reading ? (
            <Review key={upload ? upload.url : index} reading={reading} />
          ) : upload ? (
            <section className="ml-review">
              <h2>
                <span>02</span> Local reading
              </h2>
              <p>Preview your file, then run VisionPsy2 on this computer.</p>
              <button className="ml-submit" type="button" onClick={read} disabled={!loaded || busy}>
                <ScanLine />
                {busy ? 'Reading image…' : 'Read image'}
              </button>
              {busy && (
                <button
                  className="ml-cancel"
                  onClick={() => {
                    controller.current?.abort()
                    warn(
                      'Stopped waiting. A read already started on your computer may still finish.',
                    )
                  }}
                >
                  Stop waiting
                </button>
              )}
            </section>
          ) : null}
        </div>
      </div>
    </main>
  )
}
