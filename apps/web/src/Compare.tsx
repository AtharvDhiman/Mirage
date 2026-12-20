import { useId, useMemo, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Crown,
  Users,
  ReceiptText,
  RotateCcw,
  SlidersHorizontal,
  ScanLine,
  Activity,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Layers,
} from 'lucide-react'
import {
  changes,
  leader,
  type Replay,
  type Strategy,
  type Signal,
  type Fill,
} from '../../../packages/engine/index.ts'
import { Chart, who, type Pair } from './Chart.tsx'
import { num, money, pending, names, result, Integer, Badge, Modal, cash } from './shared.tsx'
import { QueueChapter } from './QueueChapter'
import { Stress } from './Stress.tsx'
import './outcomes.css'

export function Controls({ n, setN }: { n: number; setN: (n: number) => void }) {
  const scale = n > 100 ? 10000 : 100
  const [wide, setWide] = useState(false)
  const limit = wide ? 10000 : scale
  return (
    <section className="panel controls">
      <div className="inline count">
        <Users />
        <div>
          <label htmlFor="crowd">Followers per strategy</label>
          <div className="presets">
            {[1, 10, 100, 1000, 10000].map((i) => (
              <button
                key={i}
                onClick={() => {
                  setN(i)
                  setWide(false)
                }}
                aria-pressed={n === i}
              >
                {num(i)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="slider">
        <input
          id="crowd"
          aria-label="Follower slider"
          type="range"
          min="1"
          max={limit}
          value={n}
          style={{
            background:
              'linear-gradient(to right,var(--action) ' +
              ((n - 1) / (limit - 1)) * 100 +
              '%,var(--border) 0)',
          }}
          onChange={(e) => {
            setWide(limit === 10000)
            setN(+e.target.value)
          }}
        />
        <div className="spread">
          <small>1</small>
          <button
            className="link"
            onClick={() => {
              if (wide || n > 100) {
                setWide(false)
                setN(Math.min(n, 100))
              } else setWide(true)
            }}
          >
            {wide || n > 100 ? 'Fine range 1–100' : 'Full range 1–10,000'}
          </button>
          <small>{num(limit)}</small>
        </div>
      </div>
      <Integer value={n} max={10000} label="Follower count" onSet={setN} />
      <button
        className="primary"
        onClick={() => {
          setN(n === 100 ? 1 : 100)
          setWide(false)
        }}
      >
        {n === 100 ? (
          <>
            <RotateCcw /> Return to 1
          </>
        ) : (
          <>
            Try 100 followers <ArrowRight />
          </>
        )}
      </button>
    </section>
  )
}
type Inspect = (r: Replay, i: number) => void

function QueueMarks({ r, n, inspect }: { r: Replay; n: number; inspect: Inspect }) {
  const group = Math.ceil(n / 100)
  const blocks = Array.from({ length: Math.ceil(n / group) }, (_, index) => {
    const start = index * group,
      end = Math.min(n, start + group)
    const parts = r.ranks.slice(start, end)
    const bins = Array.from(new Set(parts.map((t) => t.outcome)))
    const desc =
      group === 1
        ? names[bins[0]]
        : bins.map((b) => parts.filter((t) => t.outcome === b).length + ' ' + names[b]).join(', ')
    const text =
      r.signal.name + ' rank ' + (start + 1) + (group === 1 ? '' : '–' + end) + ' · ' + desc
    return (
      <button
        className={'mark ' + (bins.length === 1 ? bins[0] : 'mixed')}
        key={index}
        title={text}
        aria-label={text}
        onClick={() => inspect(r, start + 1)}
        tabIndex={index === 0 ? 0 : -1}
      >
        <i className="rank-face" aria-hidden="true" />
      </button>
    )
  })
  return (
    <>
      <div
        className="marks"
        role="group"
        aria-label={r.signal.name + ' queue. Use arrow keys to navigate.'}
        onKeyDown={(e) => {
          const columns = getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length
          const offset: Record<string, number> = {
            ArrowRight: 1,
            ArrowLeft: -1,
            ArrowDown: columns,
            ArrowUp: -columns,
          }
          if (e.key in offset) {
            e.preventDefault()
            const all = Array.from(e.currentTarget.querySelectorAll('button'))
            all[all.indexOf(e.target as HTMLButtonElement) + offset[e.key]]?.focus()
          }
        }}
      >
        {blocks}
      </div>
      {group > 1 && <small>Up to {group} ranks per mark. Stripes combine outcomes.</small>}
    </>
  )
}

// The segmented dial is a second reading of Filled. The arc uses the full
// ratio, even when many ranks share a single queue mark.
function FillDial({ filled, count }: { filled: number; count: number }) {
  const id = useId()
  const metal = id + '-rim'
  const track = id + '-scale'
  const offset = 100 - (100 * filled) / count
  return (
    <span
      className="fill-dial"
      aria-hidden="true"
      title={num(filled) + ' of ' + num(count) + ' filled'}
    >
      <svg viewBox="0 0 84 84" fill="none">
        <defs>
          <linearGradient id={metal} x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="white" />
            <stop offset=".28" stopColor="currentColor" />
            <stop offset=".54" stopColor="#706e72" />
            <stop offset=".74" stopColor="currentColor" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
          <mask id={track} maskUnits="userSpaceOnUse" x="0" y="0" width="84" height="84">
            <circle
              cx="42"
              cy="37"
              r="28"
              pathLength="100"
              stroke="white"
              strokeWidth="17"
              strokeDasharray="2.75 .375"
              transform="rotate(-90 42 37)"
            />
          </mask>
        </defs>
        <circle cx="42" cy="44" r="29" stroke="#111113" strokeWidth="22" />
        <circle
          cx="42"
          cy="43"
          r="29"
          stroke={'url(#' + metal + ')'}
          strokeOpacity=".56"
          strokeWidth="19"
        />
        <circle cx="42" cy="37" r="28" stroke="#151417" strokeWidth="21" />
        <circle cx="42" cy="37" r="37" stroke={'url(#' + metal + ')'} strokeWidth="1.7" />
        <g mask={'url(#' + track + ')'}>
          <circle cx="42" cy="37" r="28" stroke="#515056" strokeWidth="16" />
          <circle
            className="filled-arc"
            cx="42"
            cy="37"
            r="28"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={offset}
            strokeWidth="15"
            stroke={'url(#' + metal + ')'}
            transform="rotate(-90 42 37)"
          />
        </g>
        <circle cx="42" cy="37" r="19" stroke={'url(#' + metal + ')'} strokeWidth="1.5" />
        <path d="M42 24v6m0 14v6M29 37h6m14 0h6" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </span>
  )
}

function Card({
  r,
  n,
  best,
  inspect,
  open,
}: {
  r: Replay
  n: number
  best: boolean
  inspect: Inspect
  open: () => void
}) {
  const a = r.at(n),
    s = r.signal,
    solo = r.at(1)
  const fee = a.entryFees + a.exitFees
  const amount = result(a)
  const soloPct = solo.closed
    ? ((Number(solo.net) * 100) / Number(solo.spent + solo.entryFees)).toFixed(2) + '%'
    : '—'
  return (
    <section data-scene-step="" className={'panel bot ' + (best ? 'best ' : '') + s.name}>
      <div className="spread">
        <div className="inline">
          <Badge name={s.name as Strategy} />
          <h2>{s.name}</h2>
          {best && (
            <span className="leader" aria-label="Leader">
              <Crown /> Leader
            </span>
          )}
        </div>
        <button className="link subtle" aria-label={'Inspect receipt for ' + s.name} onClick={open}>
          <ReceiptText /> <span>Inspect receipt</span> <ArrowUpRight />
        </button>
      </div>
      <div className={'spread totals' + (amount.length > 8 ? ' wide-amount' : '')}>
        <strong
          key={amount}
          className={!a.closed || a.net === 0n ? '' : a.net > 0n ? 'pos' : 'neg'}
        >
          {amount}
        </strong>
        <div>
          <small>Solo</small>
          <b>
            {solo.net > 0n ? '+' : ''}
            {soloPct}
          </b>
        </div>
        <FillDial filled={a.filled} count={n} />
        <div>
          <small>Filled</small>
          <b>
            {num(a.filled)} / {num(n)}
          </b>
        </div>
      </div>
      {fee > 0n && (
        <small>
          Net after {money(fee)} total fees · {money(a.inventoryBasis)} held basis
        </small>
      )}
      {pending(a) > 0 && (
        <small className="warn">
          Partial result · {a.open} open · {a.unknownEntry + a.unknownExit} unknown
        </small>
      )}
      {n >= 21 && <QueueMarks r={r} n={n} inspect={inspect} />}
      <div className="outcomes">
        {(['win', 'loss', 'miss', 'flat', 'open', 'unknownEntry', 'unknownExit'] as const).map(
          (k, index) => {
            if (index > 2 && !a[k]) return null
            const idx = a[k] ? r.ranks.findIndex((row) => row.outcome === k) + 1 : 0
            const title = k === 'win' ? 'Gains' : k === 'loss' ? 'Losses' : names[k]
            return (
              <button
                key={k}
                className="link"
                disabled={!a[k]}
                onClick={() => inspect(r, idx)}
                aria-label={s.name + ' ' + title + ' ' + a[k]}
              >
                <i className={k} />
                {title} <b>{num(a[k])}</b>
              </button>
            )
          },
        )}
      </div>
    </section>
  )
}

function Trade({ side, fill, s }: { side: string; fill: Fill; s: Signal }) {
  return (
    <div className="subpanel">
      <div className="spread">
        <b>{side}</b>
        <strong>{cash(s, fill.gross)}</strong>
      </div>
      {fill.slices.map((t, i) => (
        <div className="spread" key={i}>
          <span>
            {String(t.size)} × <b className="pos">{cash(s, t.price)}</b>
          </span>
          <small>{String(t.left)} left at this price</small>
        </div>
      ))}
      <small>Fee {cash(s, fill.fee)}</small>
    </div>
  )
}
export function RankDetail({ r, i }: { r: Replay; i: number }) {
  const row = r.ranks[i - 1],
    s = r.signal
  return (
    <>
      <div className="spread">
        <h3>
          {s.name} · Rank {i}
        </h3>
        <b className={row.outcome === 'loss' ? 'neg' : row.outcome === 'win' ? 'pos' : ''}>
          {names[row.outcome]} {row.net !== null && cash(s, row.net, true)}
        </b>
      </div>
      {row.entry ? (
        <Trade side="Buy · asks" fill={row.entry} s={s} />
      ) : (
        <p>
          {row.outcome === 'unknownEntry'
            ? 'The snapshot stops inside the cap. More asks might exist.'
            : row.blockedAt
              ? 'The next ask of ' +
                cash(s, row.blockedAt) +
                ' exceeds the cap of ' +
                cash(s, BigInt(s.policy.cap)) +
                '.'
              : 'No complete lot remains within the cap of ' +
                cash(s, BigInt(s.policy.cap)) +
                '.'}{' '}
          No purchase or fee.
        </p>
      )}
      {row.exit ? (
        <Trade side="Sell · bids" fill={row.exit} s={s} />
      ) : (
        row.entry && (
          <p>
            {row.outcome === 'unknownExit'
              ? 'The captured bids end too soon to prove an exit.'
              : 'No full sale is possible from the remaining bids.'}{' '}
            Inventory stays open at {cash(s, row.entry.gross + row.entry.fee)} basis.
          </p>
        )
      )}
    </>
  )
}
export function Inspect({
  r,
  n,
  initial,
  close,
}: {
  r: Replay
  n: number
  initial: number
  close: () => void
}) {
  const [i, set] = useState(initial)
  return (
    <Modal title="Queue inspector" onClose={close}>
      <div className="inline">
        <button
          className="square"
          disabled={i === 1}
          aria-label="Previous rank"
          onClick={() => set(i - 1)}
        >
          <ChevronLeft />
        </button>
        <Integer label="Queue rank" max={n} value={i} onSet={set} />
        <span>of {num(n)}</span>
        <button
          className="square"
          disabled={i === n}
          aria-label="Next rank"
          onClick={() => set(i + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      <RankDetail r={r} i={i} />
      <div className="inline">
        {[...new Set([1, Math.ceil(n / 2), n])].map((k) => (
          <button key={k} onClick={() => set(k)}>
            Rank {k}
          </button>
        ))}
      </div>
      <small>
        Hypothetical queue position. Each full order permanently uses that size within this run.
      </small>
    </Modal>
  )
}

export function Compare({
  a,
  b,
  n,
  setN,
  open,
  lab,
  running,
}: Pair & { running: boolean; open: (name: Strategy) => void; lab: () => void }) {
  const lead = leader(a, b, n),
    shifts = useMemo(() => changes(a, b), [a, b])
  const [selected, select] = useState<[Replay, number] | null>(null)
  const [stress, show] = useState(false)
  const inspect: Inspect = (r, i) => select([r, i])
  const first = shifts.find((m) => m.leader === 'a' || m.leader === 'b')
  const changed = first && n >= first.n && lead !== leader(a, b, 1) && ['a', 'b'].includes(lead)
  const line =
    lead === 'tie'
      ? 'Both strategies finish level.'
      : lead === 'unavailable'
        ? pending(a.at(n)) + pending(b.at(n))
          ? 'Unresolved orders prevent ranking.'
          : 'No fills for at least one strategy.'
        : who[lead] +
          ' leads by ' +
          money(a.at(n).net > b.at(n).net ? a.at(n).net - b.at(n).net : b.at(n).net - a.at(n).net) +
          '.'
  return (
    <>
      <div className="hero flow-hero" data-leader={lead}>
        <div className="flow-copy">
          <h1>
            Was the profit real <span>for everyone?</span>
          </h1>
          <p>
            <span className="desktop-insight">Each group shares a limited order book. </span>
            <b className="mobile-insight">{line}</b>
            <button className="link assumptions" onClick={lab}>
              <SlidersHorizontal /> Edit assumptions
            </button>
          </p>
        </div>
      </div>
      <Controls n={n} setN={setN} />
      <QueueChapter a={a} b={b} running={running} onChoose={setN} crossover={first?.n}>
        <div data-scene-step="">
          <Chart a={a} b={b} n={n} setN={setN} />
        </div>
        {[a, b].map((r, i) => (
          <Card
            key={i}
            r={r}
            n={n}
            inspect={inspect}
            best={lead === (i ? 'b' : 'a')}
            open={() => open(r.signal.name as Strategy)}
          />
        ))}
      </QueueChapter>
      <div className="takeaway panel">
        <div className="spread">
          <div className="inline headline">
            <Layers />
            <div role="status">
              <strong>{line}</strong>{' '}
              <span>
                {changed
                  ? 'The lead switched at ' + num(first.n) + ' followers.'
                  : first
                    ? 'The lead changes at ' + num(first.n) + ' followers.'
                    : 'Each strategy has its own book.'}
              </span>
            </div>
          </div>
          <div className="inline takeaway-actions">
            <button onClick={() => show(true)}>
              <Activity /> CoinGecko stress test <ChevronRight />
            </button>
          </div>
        </div>
        <details key={String(!!changed)}>
          <summary>
            {changed ? 'Why did the winner change?' : 'How does the queue work?'} <ChevronDown />
          </summary>
          <p>
            Each strategy has one shared pool of offers. Earlier followers use the cheapest asks
            first. Later followers pay more or miss entry. Everyone who enters tries to sell in the
            same order an hour later.
          </p>
          {[a, b].map((r) => {
            const t = r.at(n)
            return (
              <div key={r.signal.name} className="reason">
                <b>{r.signal.name}</b>
                <span>
                  {t.withinReference} bought at or below {money(BigInt(r.signal.reference))}.{' '}
                  {t.closed} closed. {t.miss} missed. {pending(t)} unresolved.
                </span>
                <div className="inline">
                  {(
                    ['win', 'loss', 'miss', 'unknownEntry', 'open', 'unknownExit', 'flat'] as const
                  ).map((k) => {
                    if (!t[k]) return null
                    const i = r.ranks.findIndex((row) => row.outcome === k) + 1
                    return (
                      <button key={k} onClick={() => inspect(r, i)}>
                        {r.signal.name} rank {i} · {names[k]}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </details>
      </div>
      <div className="inline footnote">
        <ScanLine /> Hypothetical HYPE/USD · {a.signal.policy.lot}{' '}
        {a.signal.policy.lot === '1' ? 'unit' : 'units'} per follower ·{' '}
        {money(BigInt(a.signal.policy.cap))} cap · {a.signal.policy.feeBps} bps per side · No live
        orders
      </div>
      {selected && (
        <Inspect r={selected[0]} initial={selected[1]} n={n} close={() => select(null)} />
      )}
      {stress && <Stress a={a} b={b} n={n} close={() => show(false)} />}
    </>
  )
}
