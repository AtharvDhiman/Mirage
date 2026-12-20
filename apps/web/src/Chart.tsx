import { memo, useMemo, useState, useRef, useLayoutEffect, type CSSProperties } from 'react'
import { ChartNoAxesCombined, Table2, ArrowLeftRight } from 'lucide-react'
import { changes, leader, type Replay } from '../../../packages/engine/index.ts'
import { num, result } from './shared.tsx'
import './chartDepth.css'

const series = ['var(--flash)', 'var(--harbor)']

// In this oblique projection, every actual observation lies on z = 0.
// A unit square maps to a segment vector and the scroll-dependent depth
// vector. Only its back edge moves, preserving the exact reading on each axis.
function Facet({
  x,
  y,
  dx,
  dy,
  fill,
}: {
  x: number
  y: number
  dx: number
  dy: number
  fill: string
}) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <rect
        className="profit-facet"
        width="1"
        height="1"
        fill={fill}
        style={{ '--run': dx, '--rise': dy } as CSSProperties}
      />
    </g>
  )
}

function Rail({ x, y }: { x: number; y: number }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <path className="profit-rail" d="M0 0L1 1" vectorEffect="non-scaling-stroke" />
    </g>
  )
}

const ChartMaterials = memo(function ChartMaterials() {
  return (
    <defs>
      <linearGradient id="plot-glass" x2="0" y2="1">
        <stop stopColor="#afc7ee" stopOpacity=".055" />
        <stop offset=".48" stopColor="#474a51" stopOpacity=".09" />
        <stop offset="1" stopColor="#111218" stopOpacity=".38" />
      </linearGradient>
      <linearGradient id="plot-rail" x2="0" y2="1">
        <stop stopColor="#ebf3ff" stopOpacity=".15" />
        <stop offset=".6" stopColor="#bad3f1" stopOpacity=".065" />
        <stop offset="1" stopColor="#dce9ff" stopOpacity=".015" />
      </linearGradient>
      {series.map((color, i) => (
        <g key={i}>
          <linearGradient id={'wash' + i} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={color} stopOpacity=".19" />
            <stop offset=".66" stopColor={color} stopOpacity=".055" />
            <stop offset="1" stopColor={color} stopOpacity=".015" />
          </linearGradient>
          <linearGradient id={'edge' + i} x2="0" y2="1">
            <stop stopColor={color} stopOpacity=".83" />
            <stop offset=".18" stopColor={color} stopOpacity=".52" />
            <stop offset=".61" stopColor={color} stopOpacity=".14" />
            <stop offset=".93" stopColor={color} stopOpacity=".26" />
            <stop offset="1" stopColor={color} stopOpacity=".54" />
          </linearGradient>
          <radialGradient id={'beacon' + i} cx=".34" cy=".26" r=".72">
            <stop stopColor="#fff" />
            <stop offset=".38" stopColor={color} />
            <stop offset="1" stopColor={i ? '#6b8fb2' : '#bd7d4f'} />
          </radialGradient>
        </g>
      ))}
    </defs>
  )
})
export const who = { a: 'Flash', b: 'Harbor', tie: 'Tie', unavailable: 'Unranked' }
export type Pair = { a: Replay; b: Replay; n: number; setN: (n: number) => void }
export function Chart({ a, b, n, setN }: Pair) {
  const [table, setTable] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [dims, resize] = useState([660, 260])
  useLayoutEffect(() => {
    const node = box.current
    if (!node) return
    // A route or table switch can report a collapsed box just before detach.
    // Keep the last drawable plane until both axes fit their margins again.
    const measure = (width: number, height: number) => {
      if (!node.isConnected || box.current !== node || width <= 84 || height <= 70) return
      resize([width, height])
    }
    measure(node.clientWidth, node.clientHeight)
    const observer = new ResizeObserver(([entry]) => {
      if (entry) measure(entry.contentRect.width, entry.contentRect.height)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [table])
  const [w, h] = dims
  const mobile = w < 470
  const max = n <= 100 ? 100 : n <= 1000 ? 1000 : 10000
  const shifts = useMemo(() => changes(a, b), [a, b])
  const points = useMemo(() => {
    const unique = new Set<number>([1, max, ...shifts.flatMap((s) => [s.n - 1, s.n])])
    // Keep every early rank, every slope change beyond it and all boundaries.
    for (let i = 1; i <= max; i++) {
      if (
        i <= 100 ||
        i === max ||
        i % 25 === 0 ||
        [a, b].some((r) => r.ranks[i - 1].net !== r.ranks[i].net)
      )
        unique.add(i)
    }
    return [...unique].filter((i) => i <= max).sort((x, y) => x - y)
  }, [a, b, max, shifts])
  const val = (r: Replay, i: number) => Number(r.at(i).net) / 100
  const values = points.flatMap((i) => [val(a, i), val(b, i)])
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values)
  const raw = (high - low || 1) / 6,
    mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw) ?? mag * 10
  const minY = Math.floor(low / step),
    maxY = Math.ceil(high / step) || (low === 0 ? 5 : 0)
  const left = mobile ? 42 : 60,
    right = w - (mobile ? 12 : 24),
    top = 32,
    bottom = h - 38
  const x = (i: number) => left + ((i - 1) / (max - 1)) * (right - left)
  const y = (v: number) => bottom - ((bottom - top) * (v / step - minY)) / (maxY - minY)
  const at = hover !== null && hover <= max ? hover : n
  const closePair =
    a.at(at).rankable && b.at(at).rankable && Math.abs(y(val(a, at)) - y(val(b, at))) < 12
  const ticks = mobile
    ? [1, max * 0.25, max * 0.5, max * 0.75, max]
    : [1, ...Array.from({ length: 10 }, (_, i) => (max * (i + 1)) / 10)]
  const marks = shifts.filter((s) => s.n <= max)
  const first = marks[0]
  const axis = (v: number) =>
    (v < 0 ? '−' : '') +
    '$' +
    (Math.abs(v) >= 1000
      ? Number((Math.abs(v) / 1000).toPrecision(3)) + 'k'
      : Number(Math.abs(v).toFixed(3)))
  const lines = [a, b].map((r, j) => {
    const shown = points.filter((i) => r.at(i).rankable)
    // Equal marginal fills run along a single straight edge, even when the
    // queue spans ten thousand buyers. Keep every change in marginal result.
    const data = shown.filter(
      (i, k) => !k || k === shown.length - 1 || r.ranks[i - 1].net !== r.ranks[i].net,
    )
    if (!data.length) return null
    const path = data.map((i, k) => (k ? 'L' : 'M') + x(i) + ',' + y(val(r, i))).join(' ')
    const color = series[j]
    const last = data.at(-1)!
    const depth = (
      <g key={j} color={color}>
        <path
          fill={'url(#wash' + j + ')'}
          d={path + ' L' + x(last) + ' ' + y(0) + ' L' + x(1) + ' ' + y(0) + 'Z'}
        />
        {val(r, last) !== 0 && (
          <g opacity=".66">
            <Facet
              x={x(last)}
              y={y(val(r, last))}
              dx={0}
              dy={y(0) - y(val(r, last))}
              fill={'url(#edge' + j + ')'}
            />
            <g stroke={color}>
              <Rail x={x(last)} y={y(0)} />
            </g>
          </g>
        )}
        <path className="profit-back" d={path} fill="none" stroke={color} opacity=".48" />
        {data.slice(1).map((rank, i) => (
          <Facet
            key={rank}
            x={x(data[i])}
            y={y(val(r, data[i]))}
            dx={x(rank) - x(data[i])}
            dy={y(val(r, rank)) - y(val(r, data[i]))}
            fill={'url(#edge' + j + ')'}
          />
        ))}
        <g stroke={color} opacity=".52">
          {data.map((rank) => (
            <Rail key={rank} x={x(rank)} y={y(val(r, rank))} />
          ))}
        </g>
      </g>
    )
    const front = (
      <g key={j} fill="none" strokeLinejoin="round" strokeLinecap="round" color={color}>
        <path d={path} stroke={color} strokeWidth="8" opacity=".085" />
        <path
          d={path}
          stroke="#101115"
          strokeWidth="4.6"
          opacity=".53"
          strokeDasharray={j ? '9 5' : undefined}
        />
        <path d={path} stroke={color} strokeWidth="2.65" strokeDasharray={j ? '9 5' : undefined} />
        {data.slice(1, -1).map((rank) => (
          <circle
            key={rank}
            cx={x(rank)}
            cy={y(val(r, rank))}
            r={mobile ? 1.8 : 2.5}
            stroke={color}
            fill="#22232a"
            strokeWidth="1.3"
          />
        ))}
        <g className={'profit-flow ' + (j ? 'ice' : 'champagne')}>
          <path
            d={path}
            pathLength="1000"
            stroke={color}
            strokeWidth="6"
            strokeDasharray="38 962"
            opacity=".36"
          />
          <path d={path} pathLength="1000" stroke="#fff" strokeWidth="2" strokeDasharray="10 990" />
        </g>
      </g>
    )
    return { depth, front }
  })
  const position = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect?.width) return n
    const local = ((clientX - rect.left) * w) / rect.width
    return Math.max(1, Math.min(max, 1 + Math.round(((local - left) / (right - left)) * (max - 1))))
  }
  const list = Array.from(
    new Set([1, 8, 10, n, 20, 50, 100, max, ...marks.flatMap((s) => [s.n - 1, s.n])]),
  ).sort((l, r) => l - r)
  return (
    <section className="panel chart">
      <div className="spread">
        <h2>Group profit &amp; loss</h2>
        <div className="switch">
          <button aria-label="Show chart" aria-pressed={!table} onClick={() => setTable(false)}>
            <ChartNoAxesCombined />
          </button>
          <button aria-label="Show table" aria-pressed={table} onClick={() => setTable(true)}>
            <Table2 />
          </button>
        </div>
      </div>
      <div className="inline key">
        <span>
          <i />
          Flash
        </span>
        <span>
          <i />
          Harbor
        </span>
        <span className="muted">{a.signal.policy.feeBps ? 'Net' : 'Gross'} · USD</span>
      </div>
      {table ? (
        <div className="table-scroll" tabIndex={0} aria-label="Comparison table">
          <table>
            <thead>
              <tr>
                <th>Queue</th>
                <th>Flash</th>
                <th>Harbor</th>
                <th>Lead</th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i} className={n === i ? 'active' : ''}>
                  <td>
                    <button className="link" onClick={() => setN(i)}>
                      {num(i)}
                    </button>
                  </td>
                  <td>
                    {result(a.at(i))}
                    <br />
                    <small>{a.at(i).filled} filled</small>
                  </td>
                  <td>
                    {result(b.at(i))}
                    <br />
                    <small>{b.at(i).filled} filled</small>
                  </td>
                  <td>{who[leader(a, b, i)]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className={'plot profit-chart' + (mobile ? ' narrow' : '')}
          ref={box}
          tabIndex={0}
          role="group"
          aria-label={
            num(n) +
            (n === 1 ? ' follower' : ' followers') +
            ' selected. Use left and right arrows, Home or End to change the count.'
          }
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey) return
            const next: Record<string, number> = {
              ArrowLeft: Math.max(1, n - 1),
              ArrowRight: Math.min(10000, n + 1),
              Home: 1,
              End: max,
            }
            if (!Object.hasOwn(next, e.key)) return
            e.preventDefault()
            setHover(null)
            setN(next[e.key])
          }}
          onPointerMove={(e) => setHover(position(e.clientX))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => setN(position(e.clientX))}
        >
          <svg
            width="100%"
            height="100%"
            role="img"
            aria-label={
              'Group profit and loss in USD by follower count. ' +
              num(n) +
              (n === 1 ? ' follower. Flash ' : ' followers. Flash ') +
              result(a.at(n)) +
              ', Harbor ' +
              result(b.at(n)) +
              '. ' +
              (first ? 'First change at ' + first.n : 'No leadership change.')
            }
          >
            <ChartMaterials />
            <g aria-hidden="true">
              <rect
                className="profit-back"
                x={left}
                y={top}
                width={right - left}
                height={bottom - top}
                fill="url(#plot-glass)"
                stroke="#bbcce8"
                strokeOpacity=".14"
              />
              <Facet x={left} y={bottom} dx={right - left} dy={0} fill="url(#plot-rail)" />
              <Facet x={right} y={top} dx={0} dy={bottom - top} fill="url(#plot-rail)" />
              {minY < 0 && (
                <Facet x={left} y={y(0)} dx={right - left} dy={0} fill="url(#plot-rail)" />
              )}
              <g stroke="#d3dfec" strokeWidth=".9" opacity=".34">
                <Rail x={left} y={top} />
                {ticks.map((t) => (
                  <Rail key={t} x={x(t)} y={bottom} />
                ))}
                {Array.from({ length: maxY - minY + 1 }, (_, i) => (
                  <Rail key={i} x={right} y={y((i + minY) * step)} />
                ))}
              </g>
            </g>
            {ticks.map((t) => (
              <g key={t}>
                <path
                  d={'M' + x(t) + ' ' + top + ' V' + bottom}
                  stroke="var(--line)"
                  strokeDasharray="2 5"
                />
                <text x={x(t)} y={h - 14} textAnchor={t === max && max > 100 ? 'end' : 'middle'}>
                  {t >= 1000 ? t / 1000 + 'k' : t}
                </text>
              </g>
            ))}
            {Array.from({ length: maxY - minY + 1 }, (_, i) => i + minY).map((t) => (
              <g key={t}>
                <path
                  d={'M' + left + ' ' + y(t * step) + ' H' + right}
                  stroke={t === 0 ? 'var(--miss)' : 'var(--line)'}
                  strokeDasharray={t === 0 ? '' : '3 4'}
                />
                <text x={left - 12} y={y(t * step) + 4} textAnchor="end">
                  {axis(t * step)}
                </text>
              </g>
            ))}
            {lines.map((line) => line?.depth)}
            {lines.map((line) => line?.front)}
            {marks.map((m) => (
              <path
                key={m.n}
                d={'M' + x(m.n) + ' 24 V' + bottom}
                stroke="var(--muted)"
                strokeOpacity=".6"
                strokeDasharray="4 5"
              />
            ))}
            {first && (
              <g transform={'translate(' + Math.min(right - 122, x(first.n) - 6) + ',1)'}>
                <rect width="126" height="23" rx="2" fill="var(--raised)" />
                <text x="63" y="15.5" textAnchor="middle" className="annotation">
                  {first.leader === 'unavailable'
                    ? 'Unranked'
                    : first.leader === 'tie'
                      ? 'Tie'
                      : 'Lead flips'}{' '}
                  at {first.n}
                </text>
              </g>
            )}
            <path d={'M' + x(at) + ' ' + top + ' V' + bottom} stroke="var(--ink)" opacity=".65" />
            <g transform={'translate(' + x(at) + ' ' + bottom + ')'} className="profit-cursor">
              <ellipse rx="9" ry="3.6" fill="var(--ink)" opacity=".16" />
              <ellipse rx="4" ry="1.7" fill="var(--ink)" opacity=".85" />
            </g>
            {[a, b].map(
              (r, i) =>
                r.at(at).rankable && (
                  <g key={i} transform={'translate(' + x(at) + ',' + y(val(r, at)) + ')'}>
                    <circle r="10" fill={series[i]} opacity=".17" />
                    {(!closePair || !i) && (
                      <circle className="profit-pulse" r="9" fill="none" stroke={series[i]} />
                    )}
                    <g fill={'url(#beacon' + i + ')'} stroke="var(--panel)" strokeWidth="1.5">
                      {i ? (
                        <path
                          d={closePair ? 'M0 -5 5 0 0 5 -5 0Z' : 'M0 -6.5 6.5 0 0 6.5 -6.5 0Z'}
                        />
                      ) : closePair ? (
                        <circle r="7" stroke={series[0]} strokeWidth="1.9" fill="var(--well)" />
                      ) : (
                        <circle r="5" />
                      )}
                    </g>
                  </g>
                ),
            )}
            {!lines.some(Boolean) && (
              <text x={w / 2} y={h / 2} textAnchor="middle">
                No rankable fills
              </text>
            )}
          </svg>
          {hover !== null && (
            <div
              className="tip"
              style={x(at) > w / 2 ? { right: w - x(at) + 8 } : { left: x(at) + 8 }}
            >
              <b>{num(at)} followers</b>
              <span className="Flash">Flash {result(a.at(at))}</span>
              <span className="Harbor">Harbor {result(b.at(at))}</span>
            </div>
          )}
        </div>
      )}
      <div className="chart-caption spread">
        <span>
          Followers per strategy · <b>{num(n)} selected</b>
        </span>
        {first ? (
          <button className="link" onClick={() => setN(first.n)}>
            <ArrowLeftRight /> Jump to {num(first.n)}
          </button>
        ) : (
          <span>Lead unchanged</span>
        )}
      </div>
    </section>
  )
}
