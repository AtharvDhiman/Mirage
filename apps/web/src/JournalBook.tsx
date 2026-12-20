import { memo, useLayoutEffect, useRef } from 'react'
import { sample } from '../../../packages/data'
import { changes, replay, type Replay } from '../../../packages/engine'
import { money } from './shared'
import { attachLens } from './caseLens'

// Every chart point and readout comes from the same synthetic book as Compare.
// Only the small prefixes shown on the plates need to be materialized here.
function model(scenario: 'crossing' | 'capacity' | 'thin') {
  const total = scenario === 'thin' ? 20 : 100
  const flash = replay(sample('Flash', scenario), total)
  const harbor = replay(sample('Harbor', scenario), total)
  const end = flash.at(total)
  const limit = scenario === 'crossing' ? 20 : total
  const pivot =
    scenario === 'crossing'
      ? changes(flash, harbor)[0].n
      : scenario === 'capacity'
        ? end.filled
        : end.closed
  const profit = scenario === 'crossing'
  const entry = scenario === 'capacity'
  const rows = (n: number) => {
    const a = flash.at(n)
    if (profit) return [money(a.net, true), money(harbor.at(n).net, true)]
    return entry ? [String(a.filled), String(a.miss)] : [String(a.closed), String(a.open)]
  }
  const labels = profit ? ['Flash', 'Harbor'] : entry ? ['Filled', 'Missed'] : ['Closed', 'Open']
  const chart = profit ? 'Group profit' : entry ? 'Entry orders' : 'Exit orders'
  const metric = profit ? 'Bought' : entry ? 'Filled' : 'Closed'
  const title = profit ? 'Entry depth' : entry ? 'Order capacity' : 'Exit depth'
  const note = profit
    ? 'Flash ' + end.filled + ' · Harbor ' + harbor.at(total).filled
    : entry
      ? 'Cap ' + money(BigInt(flash.signal.policy.cap))
      : 'Open cost ' + money(end.inventoryBasis)
  const x = (n: number) => 48 + ((n - 1) * 354) / (limit - 1)
  const y = (n: number, second = false) => {
    const data = (second ? harbor : flash).at(n)
    return profit
      ? 317 - Number(data.net) * 0.39
      : 410 -
          ((entry ? (second ? data.miss : data.filled) : second ? data.open : data.closed) * 240) /
            (entry ? 80 : 15)
  }
  const points = (second: boolean) =>
    Array.from(
      { length: limit },
      (_, i) => x(i + 1).toFixed(2) + ',' + y(i + 1, second).toFixed(2),
    ).join(' ')
  // A page turn can show the same plot on the paper, the leaf and in the
  // lens. Keep every sample at its exact center and radius, but share the
  // circle subpaths instead of mounting up to 200 SVG nodes per copy.
  const dots: string[] = []
  function markers(series: number, detailed: boolean) {
    const step = detailed || limit === 20 ? 1 : 5
    const key = series + (step === 1 ? 0 : 2)
    if (dots[key]) return dots[key]
    const r = limit === 20 ? 3.25 : 1.75
    const arc = 'a' + r + ' ' + r + ' 0 1 0 '
    const circle = arc + 2 * r + ' 0' + arc + -2 * r + ' 0z'
    let path = ''
    for (let n = step; n <= limit; n += step) {
      path += 'M' + (x(n) - r) + ' ' + y(n, !!series) + circle
    }
    dots[key] = path
    return path
  }
  return {
    flash,
    harbor,
    limit,
    pivot,
    total,
    labels,
    rows,
    metric,
    title,
    chart,
    note,
    x,
    y,
    markers,
    series: [points(false), points(true)],
  }
}
const books = [model('crossing'), model('capacity'), model('thin')]
type Book = (typeof books)[number]
const flashColor = '#f0c6a2'
const harborColor = '#c6d9e9'

// The lens and the plates reuse the same drawing. The lens shows a brighter,
// enlarged cross-section, including individual samples along each polyline.
function Plot({ data, detailed }: { data: Book; detailed: boolean }) {
  const focus = data.x(data.pivot)
  return (
    <div className="plate-plot" aria-hidden="true">
      <svg viewBox="0 0 450 605">
        <g stroke="#c6d9e9" strokeOpacity=".25" strokeWidth=".9">
          {Array.from({ length: 9 }, (_, i) => (
            <path
              key={i}
              d={'M48 ' + (146 + i * 33) + 'h354'}
              strokeDasharray={i === 8 ? '' : '2 6'}
            />
          ))}
          {Array.from({ length: 13 }, (_, i) => (
            <path key={i} d={'M' + (48 + i * 29.5) + ' 146v264'} opacity=".4" />
          ))}
          <path
            d={'M' + focus + ' 138V418'}
            stroke="#ffffff"
            strokeOpacity=".85"
            strokeDasharray="4 4"
          />
        </g>
        {data.series.map((points, i) => (
          <g key={i} color={i === 0 ? flashColor : harborColor} fill="currentColor">
            <polygon points={'48,410 ' + points + ' 402,410'} opacity=".085" />
            <polyline
              points={points}
              stroke="currentColor"
              strokeWidth="10"
              opacity=".12"
              fill="none"
            />
            <polyline
              points={points}
              stroke="currentColor"
              strokeWidth="3.5"
              fill="none"
              strokeLinejoin="round"
            />
            <path d={data.markers(i, detailed)} />
            <circle
              cx={focus}
              cy={data.y(data.pivot, !!i)}
              r="6.5"
              stroke="#19191d"
              strokeWidth="2"
            />
          </g>
        ))}
        {data.chart === 'Group profit' && (
          <path d="M48 317H402" stroke="#e0e5ec" strokeOpacity=".5" strokeDasharray="4 3" />
        )}
      </svg>
      {/* Keep labels on the same CSS plane as the page title. SVG text can drift
        independently of the paths when Chromium rasterizes a tilted page. */}
      {[1, data.pivot, data.limit].map((n) => (
        <span className="plate-tick" key={n} style={{ left: data.x(n) }}>
          {n}
        </span>
      ))}
      {data.chart === 'Group profit' && <span className="plate-zero">$0</span>}
    </div>
  )
}

function band(book: Replay, radius: number, width: number, exit: boolean) {
  const count = book.ranks.length
  let lit = '',
    dim = ''
  for (const row of book.ranks) {
    const t = ((row.rank - 1) * Math.PI * 2) / count - Math.PI / 2
    const length = (exit ? row.exit : row.entry) ? width : width * 0.44
    const ray =
      'M' +
      (225 + radius * Math.cos(t)).toFixed(2) +
      ' ' +
      (277 + radius * Math.sin(t)).toFixed(2) +
      'l' +
      (length * Math.cos(t)).toFixed(2) +
      ' ' +
      (length * Math.sin(t)).toFixed(2)
    if (exit ? row.exit : row.entry) lit += ray
    else dim += ray
  }
  return { lit, dim }
}

function Depth({ data, index }: { data: Book; index: number }) {
  const count = data.total
  const a = data.flash.at(count)
  const b = data.harbor.at(count)
  const rings =
    index === 0
      ? [band(data.harbor, 115, 38, false), band(data.flash, 77, 28, false)]
      : [band(data.flash, 103, 50, index === 2)]
  const figure =
    index === 0 ? a.filled + ' · ' + b.filled : (index === 1 ? a.filled : a.closed) + '/' + count
  return (
    <div className="plate-plot" aria-hidden="true">
      <svg viewBox="0 0 450 605">
        <g transform="translate(15 32) scale(.93)">
          {[80, 106, 115, 154, 161].map((r) => (
            <circle key={r} cx="225" cy="277" r={r} fill="none" stroke="#e2e8ee" opacity=".2" />
          ))}
          {rings.map((ring, i) => (
            <g
              key={i}
              stroke={i || index !== 0 ? flashColor : harborColor}
              strokeWidth={index === 2 ? 16 : i ? 3 : 4.25}
              fill="none"
            >
              <path d={ring.dim} stroke="#b3bac4" opacity=".45" />
              <path d={ring.lit} className="depth-band" />
            </g>
          ))}
          <path d="M225 103v18m0 312v18M51 277h17m314 0h17" stroke="#e5ebef" strokeWidth="1.5" />
        </g>
      </svg>
      <span className="plate-depth">
        {figure}
        <span>{data.metric}</span>
      </span>
    </div>
  )
}

const Plate = memo(function Plate({
  index,
  side,
  detailed = false,
}: {
  index: number
  side: 'left' | 'right'
  detailed?: boolean
}) {
  const data = books[index]
  const left = side === 'left'
  const n = left ? data.pivot : data.total
  const values = data.rows(n)
  const caption = left ? data.chart : data.title
  const summary =
    (left ? '' : data.note + '. ') + data.labels.map((name, i) => name + ' ' + values[i]).join(', ')
  return (
    <div
      className={'book-half book-' + side}
      data-case={'0' + (index + 7)}
      role="img"
      aria-label={caption + ' at ' + n + ' followers. ' + summary}
    >
      <div className="plate-top">
        <span>{left ? 'HYPE / USD' : 'Case 0' + (index + 7)}</span>
        <span>{left ? '1 hour' : 'Synthetic'}</span>
      </div>
      <div className="plate-title">{caption}</div>
      {left ? <Plot data={data} detailed={detailed} /> : <Depth data={data} index={index} />}
      <div className="plate-below">
        <div className="plate-caption">
          <span>{left ? data.chart : data.note}</span>
          <span className={left ? 'plate-n' : ''}>{n} followers</span>
        </div>
        <div className="plate-results">
          {data.labels.map((name, i) => (
            <div key={name}>
              {name} <span>{values[i]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
})

type BookProps = {
  index: number
  turn: number | null
  stacked: boolean
  still: boolean
  ready: boolean
}
export function JournalBook({ index, turn, stacked, still, ready }: BookProps) {
  const stage = useRef<HTMLDivElement>(null)
  const book = useRef<HTMLDivElement>(null)
  const lens = useRef<HTMLDivElement>(null)
  const small = useRef<HTMLDivElement>(null)
  const active = useRef(false)
  useLayoutEffect(() => {
    active.current = ready && turn === null
  }, [ready, turn])
  useLayoutEffect(() => {
    const data = books[index]
    const focus = data.pivot
    const left = book.current!.querySelector<HTMLElement>(':scope > .book-left')!
    const face = lens.current!
    const label = face.querySelector<HTMLElement>('.lens-value')!
    const counters = [left, face.querySelector<HTMLElement>('.book-left')!].map((node) => ({
      title: node.querySelector<HTMLElement>('.plate-n')!,
      values: node.querySelectorAll<HTMLElement>('.plate-results span'),
    }))
    let seen = 0
    function inspect(x: number) {
      const n =
        x >= 450
          ? data.total
          : Math.max(1, Math.min(data.limit, 1 + Math.round(((x - 48) * (data.limit - 1)) / 354)))
      const key = x >= 450 ? -n : n
      if (key === seen) return
      seen = key
      const values = data.rows(n)
      const quantity = n + (n === 1 ? ' follower' : ' followers')
      label.textContent = quantity
      const summary = data.labels.map((name, i) => name + ' ' + values[i]).join(', ')
      small.current!.textContent = quantity + '   ·   ' + summary
      if (x >= 450) return
      for (const counter of counters) {
        counter.title.textContent = quantity
        counter.values.forEach((item, i) => (item.textContent = values[i]))
      }
      left.setAttribute('aria-label', data.chart + ' at ' + quantity + '. ' + summary)
    }
    return attachLens(stage.current!, book.current!, face, {
      still,
      stacked,
      active: () => active.current,
      inspect,
      focus: [data.x(focus), Math.min(327, data.y(focus))],
    })
  }, [still, stacked, index])
  const forward = turn !== null && turn < index
  return (
    <>
      <div className="case-stage" ref={stage}>
        <div
          className={
            'case-book' + (turn !== null ? ' turning ' + (forward ? 'forward' : 'reverse') : '')
          }
          ref={book}
        >
          <div className="book-shadow" />
          <div className="book-stack" />
          <div className="book-stack" />
          <div className="book-stack" />
          <Plate index={index} side="left" />
          <Plate index={index} side="right" />
          {turn !== null && (
            <div className="plate-underlay" aria-hidden="true">
              <Plate index={turn} side={forward ? 'left' : 'right'} />
            </div>
          )}
          <div className="book-axis" />
          {turn !== null && (
            <div aria-hidden="true" className="case-leaf" key={turn + '-' + index}>
              <Plate index={turn} side={forward ? 'right' : 'left'} />
              <Plate index={index} side={forward ? 'left' : 'right'} />
            </div>
          )}
          <div className="case-lens" ref={lens} aria-hidden="true">
            <div className="lens-glass">
              <div className="lens-ink" data-case={'0' + (index + 7)}>
                <Plate index={index} side="left" detailed />
                <Plate index={index} side="right" detailed />
              </div>
              <span className="lens-value" />
            </div>
            <i />
          </div>
        </div>
      </div>
      <div className="case-readout" ref={small} aria-hidden="true" />
    </>
  )
}
