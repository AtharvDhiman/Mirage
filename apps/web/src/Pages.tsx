import { useMemo, useState } from 'react'
import localRounds from '../../../evidence/chain-history.json'
import { ArrowRight, Download, FlaskConical, Clock, Network } from 'lucide-react'
import { atoms, replay, type Scenario, type Signal } from '../../../packages/engine/index.ts'
import { asImport, parseSignal, sample } from '../../../packages/data/index.ts'
import {
  cash,
  date,
  download,
  Upload,
  money,
  pending,
  result,
  safeError,
  scenarios,
  ViewTitle,
} from './shared.tsx'
import { start, type Go, type View } from './state.ts'
import { Explorer } from './explore/Explorer'
import { labScene } from './explore/lab'
import { historyScene } from './explore/history'
import { methodScene } from './explore/method'
import { CaptureClock, EntryLevels, MethodModel, Volume } from './Instruments.tsx'
import './explore/pages.css'

const entries = Object.entries(scenarios) as [Scenario, string][]

function Capture({ signal, phase }: { signal: Signal; phase: 'entry' | 'exit' }) {
  const book = signal[phase]
  const { policy } = signal
  const time = phase === 'entry' ? policy.entryAt : policy.exitAt
  return (
    <div className="capture-row">
      <div>
        <b>{phase === 'entry' ? 'Entry asks' : 'Exit bids'}</b>
        <br />
        <small>{date(time)}</small>
      </div>
      <CaptureClock signal={signal} phase={phase} />
      <b>
        {book.status === 'missing'
          ? 'Missed'
          : book.observedAt - book.timestamp > policy.maxAge
            ? 'Stale'
            : 'Closed'}
      </b>
    </div>
  )
}

function editSettings() {
  const field = document.getElementById('entry-cap')
  field?.focus({ preventScroll: true })
  field?.scrollIntoView({ block: 'center' })
}

export function Lab({ v, go, load }: { v: View; go: Go; load: (s: Signal) => void }) {
  const [name, setName] = useState(v.strategy)
  const [choice, setChoice] = useState(v.scenario)
  const [cap, setCap] = useState(money(BigInt(v.cap), false, 2, '').replaceAll(',', ''))
  const [lot, setLot] = useState(v.lot)
  const [fee, setFee] = useState(String(v.feeBps))
  const [error, setError] = useState('')
  const [importError, setImportError] = useState('')
  const [imported, save] = useState<Signal | null>(null)
  function choose(s: Scenario) {
    setChoice(s)
    setLot(sample(name, s).policy.lot)
    setCap('101.00')
    setFee('0')
    save(null)
    setError('')
    setImportError('')
  }
  const s = useMemo(() => imported ?? sample(name, choice), [imported, name, choice])
  const chapter = useMemo(() => labScene(s, cap, lot, fee), [s, cap, lot, fee])
  const policy = s.policy
  function apply() {
    try {
      if (!/^\d{1,5}$/.test(fee) || +fee > 10000)
        throw Error('Fee must be 0–10,000 whole basis points.')
      const next = {
        cap: String(atoms(cap, imported ? s.market.priceDecimals : 2)),
        lot: String(atoms(lot, 0)),
        feeBps: +fee,
      }
      if (imported) {
        const copy = { ...asImport(s), policy: { ...policy, ...next } }
        replay(copy, 1)
        load(copy)
        return
      }
      if (+next.lot > 9999 || +next.cap > 999999)
        throw Error('Use 1–9,999 units and a maximum entry up to $9,999.99.')
      replay(sample(name, choice, next), 1)
      go({ ...next, scenario: choice, strategy: name, page: 'Compare' })
    } catch (err) {
      setError(safeError(err))
    }
  }
  return (
    <>
      <ViewTitle
        title="Run lab"
        description="Test a copy of a paper signal. Original receipts remain unchanged."
      />
      <Explorer chapter={chapter} action="Edit settings" onAction={editSettings}>
        <section className="panel stack" data-scene-step="">
          <h2>
            <FlaskConical /> What-if settings
          </h2>
          <div className="inline strategy-switch">
            {(['Flash', 'Harbor'] as const).map((k) => (
              <button
                key={k}
                className={k}
                aria-pressed={name === k && !imported}
                onClick={() => {
                  setName(k)
                  if (imported) choose('crossing')
                }}
              >
                {k}
              </button>
            ))}
          </div>
          {imported ? (
            <div className="subpanel">
              Unverified import · {s.name} · {s.market.asset}/{s.market.quote}
            </div>
          ) : (
            <label>
              Scenario
              <select value={choice} onChange={(e) => choose(e.target.value as Scenario)}>
                {entries.map(([k, title]) => (
                  <option key={k} value={k}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="form-grid">
            <label>
              Lot size (atoms)
              <input
                inputMode="numeric"
                maxLength={20}
                value={lot}
                onChange={(e) => setLot(e.target.value)}
              />
            </label>
            <label>
              Max entry ({s.market.quote} per atom)
              <input
                id="entry-cap"
                inputMode="decimal"
                maxLength={40}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
              />
            </label>
            <label>
              Fee per side (bps)
              <input
                inputMode="numeric"
                maxLength={5}
                value={fee}
                onChange={(e) => setFee(e.target.value)}
              />
            </label>
          </div>
          <EntryLevels signal={s} cap={cap} lot={lot} />
          <small>
            100 bps = 1%. Each purchase has a separate fee allowance. The comparison applies these
            settings to both examples.
          </small>
          {error && (
            <p className="neg" role="alert">
              {error}
            </p>
          )}
          <div className="inline">
            <button className="primary" onClick={apply}>
              {imported ? 'Replay paper copy' : 'Apply to comparison'} <ArrowRight />
            </button>
            <button onClick={() => go(start)}>Reset demo</button>
          </div>
        </section>
        <section className="panel stack" data-scene-step="">
          <h2>
            <Clock /> Capture windows
          </h2>
          <small>
            {imported ? 'Imported times' : 'Synthetic schedule'} · {policy.window}s windows · max
            age {policy.maxAge}s
          </small>
          <Capture signal={s} phase="entry" />
          <p>
            The first valid observation in each window fixes the book. Missing or stale data
            prevents a score. A buyer enters only if the remaining offers can cover the full lot at
            or below the cap.
          </p>
        </section>
        <section className="panel stack" data-scene-step="">
          <h2>Exit book</h2>
          <Capture signal={s} phase="exit" />
          {s.exit.status === 'captured' && s.exit.bids.length > 0 && (
            <div className="exit-levels">
              <small>{s.exit.bids.length > 3 ? 'First 3 bids' : 'Bid price'} · size in atoms</small>
              {s.exit.bids.slice(0, 3).map(({ price, size }) => (
                <div className="spread" key={price}>
                  <b>{cash(s, BigInt(price))}</b>
                  <span>× {BigInt(size).toLocaleString('en-US')}</span>
                </div>
              ))}
            </div>
          )}
          <p>
            Sellers keep their original place in line. If the bids cannot cover a full sale, the
            position stays open. An incomplete snapshot can leave the outcome unknown.
          </p>
        </section>
      </Explorer>
      <div className="columns">
        <section className="panel stack">
          <h2>Load a paper signal</h2>
          <small>Local JSON up to 64 KiB. Files stay in this tab.</small>
          {importError && (
            <p className="neg" role="alert">
              {importError}
            </p>
          )}
          <div className="inline">
            <Upload
              title="Import signal"
              onFile={async (f) => {
                try {
                  if (f.size > 65536) throw Error('File exceeds 64 KiB.')
                  const copy = parseSignal(await f.text())
                  save(asImport(copy))
                  setError('')
                  setImportError('')
                  setLot(copy.policy.lot)
                  setCap(
                    money(BigInt(copy.policy.cap), false, copy.market.priceDecimals, '').replaceAll(
                      ',',
                      '',
                    ),
                  )
                  setFee(String(copy.policy.feeBps))
                  editSettings()
                } catch (err) {
                  setImportError(safeError(err))
                }
              }}
            />
            <button onClick={() => download('signal.json', asImport(sample(name)))}>
              <Download /> Sample JSON
            </button>
          </div>
        </section>
        <section className="panel stack">
          <h2>
            <Network /> Elysium Testnet · registration preview
          </h2>
          <p>
            Expected chain 99801 · test HYPE · value 0. An upcoming round would need a reviewed
            native spot adapter and a future commitment. A testnet book and registry have yet to be
            confirmed.
          </p>
          <div className="inline">
            <button disabled>Register on testnet</button>
            <button onClick={() => go({ page: 'Evidence', strategy: name, scenario: 'crossing' })}>
              Inspect local rehearsal <ArrowRight />
            </button>
          </div>
        </section>
      </div>
    </>
  )
}

function historyRows() {
  return entries.map(([scenario, title]) => {
    const s = sample('Flash', scenario)
    try {
      const r = replay(s, 100),
        row = r.at(100)
      return {
        scenario,
        title,
        lot: s.policy.lot,
        state: pending(row) ? (row.open ? 'Open inventory' : 'Unknown depth') : 'Complete',
        outcome: result(row),
        count: row.closed,
        valid: true,
      }
    } catch {
      return {
        scenario,
        title,
        lot: s.policy.lot,
        state: scenario === 'missing' ? 'Missed exit' : 'Stale entry',
        outcome: '—',
        count: null,
        valid: false,
      }
    }
  })
}
const historyData = historyRows()
const localScale = Math.max(1, ...localRounds.rounds.map((r) => r.closed ?? 0))
export function History({ go }: { go: Go }) {
  const [filter, set] = useState('All')
  const visible = useMemo(
    () =>
      historyData.filter(
        (r) => filter === 'All' || (filter === 'Complete') === (r.state === 'Complete'),
      ),
    [filter],
  )
  const chapter = useMemo(() => historyScene(visible), [visible])
  const inspect = (r: (typeof historyData)[number]) =>
    go({
      ...start,
      n: 100,
      scenario: r.scenario,
      lot: r.lot,
      page: r.valid ? 'Evidence' : 'Run lab',
    })
  return (
    <>
      <ViewTitle
        title="Benchmark history"
        description="All local scenarios, including expired and incomplete observations."
      />
      <Explorer chapter={chapter} action="Inspect scenario" onAction={(i) => inspect(visible[i])}>
        <section className="panel stack">
          <div className="spread">
            <div>
              <h2>Synthetic replay</h2>
              <p>
                Flash · 100 followers · no fee ·{' '}
                {historyData.filter((r) => r.state === 'Complete').length} of {historyData.length}{' '}
                complete rounds
              </p>
            </div>
            <div className="inline filter-switch">
              {['All', 'Complete', 'Incomplete'].map((f) => (
                <button key={f} aria-pressed={filter === f} onClick={() => set(f)}>
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="history">
            {visible.map((r, i) => (
              <div key={r.scenario} data-scene-step="">
                <b data-round={chapter.stops[i].label}>{r.title}</b>
                <span className={r.state === 'Complete' ? 'pos' : 'warn'}>{r.state}</span>
                <span className="close-count">
                  <Volume count={r.count} scale={100} />
                  {r.count === null ? '—' : r.count + ' closed'}
                </span>
                <b>{r.outcome}</b>
                <button onClick={() => inspect(r)}>
                  Inspect <ArrowRight />
                </button>
              </div>
            ))}
          </div>
        </section>
      </Explorer>
      <section className="panel stack">
        <h2>{localRounds.mode}</h2>
        <p>
          Chain {localRounds.chainId} · {localRounds.complete} of {localRounds.rounds.length}{' '}
          registrations complete · Test-only data
        </p>
        <div className="history">
          {localRounds.rounds
            .filter((r) => filter === 'All' || (filter === 'Complete') === r.complete)
            .map((r) => (
              <div key={r.id}>
                <b>{r.label}</b>
                <span className={r.complete ? 'pos' : 'warn'}>{r.status}</span>
                <span>{r.entered ?? '—'} entered</span>
                <span className="close-count">
                  <Volume count={r.closed} scale={localScale} />
                  {r.closed ?? '—'} closed
                </span>
                <small title={r.id}>{r.id.slice(0, 8)}…</small>
              </div>
            ))}
        </div>
        <button onClick={() => download('local-history.json', localRounds)}>
          Download all registrations
        </button>
      </section>
      <section className="panel stack">
        <h2>Elysium Testnet</h2>
        <p>No verified runs yet</p>
      </section>
    </>
  )
}

export function Method({ go }: { go: Go }) {
  const chapter = useMemo(methodScene, [])
  return (
    <>
      <ViewTitle
        title="How Mirage works"
        description="Mirage 0.1.0 · mirage.queue.v1 · paper.v1 · Hypothetical spot orders only"
      />
      <Explorer
        chapter={chapter}
        action="Compare 100 followers"
        onAction={() => go({ ...start, n: 100 })}
      >
        <section className="panel stack reading" data-scene-step="">
          <div className="process-step">
            <div className="stat">
              <small>01 · Commit</small>
              <h2>One burst, two snapshots</h2>
            </div>
            <MethodModel step="commit" />
          </div>
          <p>
            Flash and Harbor each issue a paper signal for one unit at a $100 reference price. Both
            set the same $101 limit and try to sell one hour later.
          </p>
          <p>
            The two strategies use separate synthetic markets. Flash has fewer cheap offers. Harbor
            has a deeper book. The first snapshot captures offers to sell, and the second captures
            offers to buy.
          </p>
        </section>
        <section className="panel stack reading" data-scene-step="">
          <div className="process-step">
            <div className="stat">
              <small>02 · Decide</small>
              <h2>Who gets the next offer?</h2>
            </div>
            <MethodModel step="decide" />
          </div>
          <p>
            An ask is an offer to sell. Each follower buys the cheapest remaining units up to a
            fixed cap. The entire lot must fit. Later, everyone sells into bids, the offers to buy,
            from highest to lowest in the same queue order.
          </p>
          <p>
            A rank is a place in line. A miss means the remaining eligible asks cannot cover the
            lot. Missing depth leaves an unknown. An incomplete sale leaves inventory open.
          </p>
        </section>
        <section className="panel stack reading" data-scene-step="">
          <div className="process-step">
            <div className="stat">
              <small>03 · Replay</small>
              <h2>What can a judge verify?</h2>
            </div>
            <MethodModel step="replay" />
          </div>
          <p>
            We rank only comparable, fully resolved groups with at least one closed trade. Solo
            return divides one follower’s net by their entry cost including fees. Group profit sums
            dollars on closed orders. Each fee rounds up once per side to the nearest quote atom.
          </p>
          <p>
            Import a JSON receipt to repeat the arithmetic on your device. File consistency cannot
            establish where a price came from. The local EVM uses a test adapter. A native run would
            need authentic chain events and a trusted registry.
          </p>
        </section>
      </Explorer>
      <div className="columns">
        <section className="panel stack">
          <h2>Limits of the model</h2>
          <p>
            There is no replenishment, partial order or market reaction here. Latency,
            cancellations, hidden orders and fees can change outcomes. A signal can be selectively
            disclosed. No real orders, forecasts or financial advice.
          </p>
        </section>
        <section className="panel stack">
          <h2>For organizers</h2>
          <p>
            Download the sample and import it in Run lab. Run <code>npm run leaderboard</code> to
            evaluate the badge from the same TypeScript SDK.
          </p>
          <div className="inline">
            <button onClick={() => download('agent.json', asImport(sample()))}>
              <Download /> Sample signal
            </button>
            <button onClick={() => go({ page: 'Evidence' })}>
              Evidence <ArrowRight />
            </button>
          </div>
        </section>
      </div>
      <details className="panel">
        <summary>Terms, privacy and data sources</summary>
        <p>
          For educational benchmarking only. You are responsible for permissions on imported data.
          Files stay in memory until you navigate away or reload. Mirage uses no analytics or
          persistent account. Shared links include only public fixture settings. Hosting services
          can log web requests. The optional relay contacts CoinGecko only on request and uses a
          fixed asset. No account details or paper files go to it.
        </p>
        <p>
          <a download="NOTICES.md" href="./NOTICES.md">
            Third-party notices
          </a>
          . Exo 2, Inter and Manrope use the SIL Open Font License.{' '}
          <a download="Inter-LICENSE.txt" href="./Inter-LICENSE.txt">
            Inter license
          </a>{' '}
          ·{' '}
          <a download="Manrope-LICENSE.txt" href="./Manrope-LICENSE.txt">
            Manrope license
          </a>{' '}
          ·{' '}
          <a href="https://www.coingecko.com/en/api_terms" target="_blank" rel="noreferrer">
            CoinGecko terms
          </a>
        </p>
      </details>
    </>
  )
}
