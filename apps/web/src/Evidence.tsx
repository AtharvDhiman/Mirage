import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Download, RefreshCw, FileCheck2, ChevronDown, ArrowRight } from 'lucide-react'
import {
  budget,
  parseJson,
  replay,
  type Signal,
  type Strategy,
} from '../../../packages/engine/index.ts'
import { receipt, summary, verifyReceipt, type Receipt } from '../../../packages/data/index.ts'
import { replayEvidence, verifyTestnet } from '../../../contracts/verify.ts'
import {
  Stat,
  Upload,
  cash,
  date,
  money,
  num,
  download,
  pct,
  safeError,
  ViewTitle,
} from './shared.tsx'
import { Explorer } from './explore/Explorer'
import { receiptScene } from './explore/receipt'
import { Inspect } from './Compare.tsx'
import { OrderMix, ReceiptGlyph } from './Instruments.tsx'
import type { Go } from './state.ts'

declare const __REVISION__: string | null
type Report = { status: string; reason: string }
export const createRecord = (s: Signal, n: number) =>
  receipt(s, Math.min(n, s.policy.maxN), __REVISION__)
const files = import.meta.glob('../../../evidence/chain-local.json', {
  eager: true,
  import: 'default',
})
type Local = {
  replay: { net: string; closed: number }
  chainId: number
  registry: string
  signalId: string
  entry: { gas: number; accepted: number }
  exit: { gas: number; accepted: number }
  preview: {
    sourceBlock: string
    caps: {
      priceCents: number
      units: number
      accepted: number
      complete: boolean
      reason: string
    }[]
  }
}
const local = Object.values(files)[0] as Local | undefined
function Rehearsal() {
  const [checked, check] = useState<Report | null>(null)
  return (
    <section className="panel stack" id="rehearsal">
      <div className="spread">
        <h2>Local contract rehearsal</h2>
        <span className="chip">Local EVM · 31337</span>
      </div>
      {!local ? (
        <p>Local evidence unavailable. Run npm run test:contracts and rebuild.</p>
      ) : (
        <>
          <p>
            Separate synthetic book from a test-only adapter. The registry counts whole orders
            through each cap at source block {local.preview.sourceBlock}. Both previews read the
            same levels.
          </p>
          <div className="stats">
            {local.preview.caps.map((c) => (
              <Stat
                key={c.priceCents}
                label={money(BigInt(c.priceCents)) + ' cap · ' + c.units + ' units'}
              >
                {c.accepted} accepted{' '}
                <small>
                  {c.reason === 'CapExceeded' ? 'above cap' : c.reason} ·{' '}
                  {c.complete ? 'complete' : 'lower bound'}
                </small>
              </Stat>
            ))}
            <Stat label={'Entry · ' + num(local.entry.gas) + ' gas'}>
              {local.entry.accepted} accepted
            </Stat>
            <Stat label={'Exit · ' + num(local.exit.gas) + ' gas'}>
              {local.exit.accepted} accepted
            </Stat>
          </div>
          <p>
            Event replay · {local.replay.closed} closed · {money(BigInt(local.replay.net), true)}{' '}
            hypothetical group result.
          </p>
          <small>
            Registry {local.registry}
            <br />
            Signal {local.signalId}
          </small>
          <div className="inline">
            <button onClick={() => check(replayEvidence(local))}>Replay local EVM logs</button>
            <button onClick={() => download('local-capture.json', local)}>
              <Download /> Download local evidence
            </button>
          </div>
          {checked && (
            <p role="status">
              {checked.status} · {checked.reason}
            </p>
          )}
        </>
      )}
      <p>
        Elysium Testnet · No verified runs yet. A reviewed native spot interface and an approved
        deployment are still required.{' '}
        <a href="https://elysium.kinetiq.xyz/testnet-explorer" target="_blank" rel="noreferrer">
          Testnet explorer
        </a>
      </p>
    </section>
  )
}

export function Evidence({
  base,
  go,
  onImport,
  privateFile,
}: {
  base: Receipt
  go: Go
  onImport: (record: Receipt | null) => void
  privateFile: boolean
}) {
  const [report, set] = useState<Report | null>(null)
  const [rank, inspect] = useState(0)
  const [proof, attach] = useState<unknown>(null)
  // File reads and network verification may finish out of order, even after
  // this panel is gone. Only the latest action can replace the displayed record.
  const actionId = useRef(0)
  useLayoutEffect(
    () => () => {
      actionId.current++
    },
    [base],
  )
  const { signal: s, n } = base
  const chapter = useMemo(() => receiptScene(base), [base])
  const r = useMemo(() => replay(s, n), [s, n])
  const a = r.at(n),
    p = s.policy
  function check(text: string, action: 'import' | 'current' | 'tamper') {
    actionId.current++
    attach(null)
    try {
      const parsed = parseJson(text)
      if ((parsed as { schema?: string })?.schema === 'mirage.capture.v1') {
        const report = replayEvidence(parsed)
        if (report.status !== 'Mismatch') attach(parsed)
        set({
          ...report,
          reason: report.reason + ' Separate capture file. Paper receipt unchanged.',
        })
        return
      }
      const match = verifyReceipt(text)
      if (action === 'import') onImport(match.receipt)
      set({
        status: 'Replay matches',
        reason: match.fixtureMatch
          ? 'Synthetic input and all aggregates agree with the fixture.'
          : 'Paper arithmetic matches. Market provenance remains unverified.',
      })
    } catch (e) {
      set({
        status: 'Mismatch',
        reason:
          (action === 'tamper' ? 'Changed the first ask size in a temporary copy. ' : '') +
          safeError(e),
      })
    }
  }
  async function open(file: File) {
    const id = ++actionId.current
    attach(null)
    if (file.size > 65536) {
      set({ status: 'Invalid file', reason: 'Maximum 64 KiB.' })
      return
    }
    try {
      const text = await file.text()
      if (actionId.current === id) check(text, 'import')
    } catch {
      if (actionId.current === id)
        set({ status: 'Invalid file', reason: 'Could not read this file.' })
    }
  }
  function choose(name: Strategy) {
    actionId.current++
    attach(null)
    set(null)
    onImport(null)
    go({ strategy: name })
  }
  const md = (value: bigint | null) => cash(s, value)
  const avg = (value: bigint, count: number) => {
    const units = BigInt(count) * BigInt(p.lot)
    if (!units) return '— (no fills)'
    return money(
      (value * 100n) / units,
      false,
      s.market.priceDecimals + 2,
      s.market.quote === 'USD' ? '$' : s.market.quote + ' ',
    )
  }
  return (
    <>
      <ViewTitle
        title="Evidence"
        description="Replay the inputs on this device. No wallet or upload required."
      >
        <div className="inline strategy-switch">
          {(['Flash', 'Harbor'] as const).map((k) => (
            <button
              className={k}
              key={k}
              aria-pressed={s.name === k && !privateFile}
              onClick={() => choose(k)}
            >
              {k}
            </button>
          ))}
        </div>
      </ViewTitle>
      <Explorer chapter={chapter} action="Inspect last order" onAction={() => inspect(n)}>
        <section
          data-scene-step=""
          className={'panel stack receipt ' + (privateFile ? '' : s.name)}
        >
          <div className="spread">
            <h2>
              <FileCheck2 /> {s.name} · {num(n)} follower{n === 1 ? null : 's'}
            </h2>
            <ReceiptGlyph digest={base.digest} />
            <span className="chip">
              {s.market.source === 'import' ? 'Unverified paper import' : 'Synthetic replay'}
            </span>
          </div>
          <div className="stats">
            <Stat label="Realized net">{a.closed ? cash(s, a.net, true) : '— (none closed)'}</Stat>
            <Stat label="Entered / closed">
              {num(a.filled)} / {num(a.closed)}
            </Stat>
            <Stat label="Proven entry capacity">{num(r.capacity)}</Stat>
            <Stat label="Entry / exit fees">
              {md(a.entryFees)} / {md(a.exitFees)}
            </Stat>
          </div>
          <div className="inline">
            <button className="primary" onClick={() => check(JSON.stringify(base), 'current')}>
              <RefreshCw /> Replay receipt
            </button>
            <button
              onClick={() =>
                download(
                  s.market.source === 'import'
                    ? 'paper.json'
                    : s.name.toLowerCase() + '-' + n + '.json',
                  base,
                )
              }
            >
              <Download /> Export JSON
            </button>
            <Upload title="Import and replay" onFile={open} />
            <button onClick={() => download('summary.txt', summary(base), true)}>
              Export summary
            </button>
            <button
              onClick={async () => {
                const id = ++actionId.current
                set({ status: 'Checking', reason: 'Looking for chain evidence…' })
                const result = await verifyTestnet(proof ?? base)
                if (id === actionId.current) set(result)
              }}
            >
              {proof ? 'Verify capture against testnet' : 'Verify against testnet'}
            </button>
            <button
              className="link"
              disabled={!s.entry.asks.length}
              onClick={() => {
                const copy = structuredClone(base)
                const L = copy.signal.entry.asks[0]
                L.size = String(BigInt(L.size) + 1n)
                check(JSON.stringify(copy), 'tamper')
              }}
            >
              Test a changed quantity <ArrowRight />
            </button>
          </div>
          <div className="subpanel" role="status">
            {report ? (
              <>
                <strong className={report.status === 'Replay matches' ? 'pos' : 'warn'}>
                  {report.status}
                </strong>{' '}
                · {report.reason}
                {report.status === 'Mismatch' && ' Displayed receipt is unchanged.'}
              </>
            ) : (
              'Replay checks file consistency. A paper receipt cannot prove a trade or a chain event.'
            )}
          </div>
        </section>
        <section data-scene-step="" className="panel stack">
          <h2>Queue and accounting</h2>
          <OrderMix total={a} />
          <div className="stats">
            <Stat label="Gains / losses / flat">
              {a.win} / {a.loss} / {a.flat}
            </Stat>
            <Stat label="Missed / open">
              {a.miss} / {a.open}
            </Stat>
            <Stat label="Unknown entry / exit">
              {a.unknownEntry} / {a.unknownExit}
            </Stat>
            <Stat label="Gains of all / closed">
              {pct(a.win, n)} / {pct(a.win, a.closed)}
            </Stat>
            <Stat label="Total turnover">{md(a.spent + a.proceeds)}</Stat>
            <Stat label="Entry and exit coverage">
              {pct(a.filled, n)} / {pct(a.closed, n)}
            </Stat>
            <Stat label="Modeled fees">{md(a.entryFees + a.exitFees)}</Stat>
            <Stat label="Reference price">{md(BigInt(s.reference))}</Stat>
            <Stat label="Spent / proceeds">
              {md(a.spent)} / {md(a.proceeds)}
            </Stat>
            <Stat label="Inventory basis">{md(a.inventoryBasis)}</Stat>
            <Stat label="At or below reference">{a.withinReference}</Stat>
            <Stat label="Eligible ask / bid units left">
              {String(a.askLeft)} / {String(a.bidLeft)}
            </Stat>
            <Stat label="Weighted buy">{avg(a.spent, a.filled)}</Stat>
            <Stat label="Weighted sell">{avg(a.proceeds, a.closed)}</Stat>
            <Stat label="Worst buy / sell">
              {md(a.worstEntry)} / {md(a.worstExit)}
            </Stat>
            <Stat label="Principal + fee budget">
              {md(budget(p).principal)} + {md(budget(p).allowance)}
            </Stat>
          </div>
          <div className="inline">
            {[...new Set([1, Math.ceil(n / 2), n])].map((i) => (
              <button key={i} onClick={() => inspect(i)}>
                Rank {i} · {r.ranks[i - 1].outcome}
              </button>
            ))}
          </div>
        </section>
        <section className="panel stack receipt-meta" data-scene-step="">
          <h2>Receipt fingerprint</h2>
          <p>Replay the same signal with the same follower count to check this digest.</p>
          <small>
            {s.id} · {s.model} · {s.adapter} · {s.market.asset}/{s.market.quote} ·{' '}
            {s.market.network}
            <br />
            Digest {base.digest}
            <br />
            Source revision {base.revision ?? 'unavailable for this build'}
          </small>
        </section>
      </Explorer>
      <details className="panel">
        <summary>
          Policy, timestamps and raw levels <ChevronDown />
        </summary>
        <p>
          {s.issuer} committed {date(s.committedAt)} · {p.lot} {p.lot === '1' ? 'atom' : 'atoms'}{' '}
          per person · cap {md(BigInt(p.cap))} per atom · {p.feeBps} bps each side · {p.window}s
          windows · max age {p.maxAge}s
        </p>
        <p>
          Prices use 10<sup>−{s.market.priceDecimals}</sup> {s.market.quote} per size atom. Sizes
          use 10
          <sup>−{s.market.sizeDecimals}</sup> {s.market.asset}. Weighted averages truncate to two
          additional decimal places for display only.
        </p>
        <div className="columns">
          {(['entry', 'exit'] as const).map((phase) => {
            const book = s[phase]
            return (
              <div key={phase} className="stack">
                <h3>
                  {phase === 'entry' ? 'Entry' : 'Exit'} · {book.source}
                </h3>
                <small>
                  Window opens {date(phase === 'entry' ? p.entryAt : p.exitAt)}
                  <br />
                  Source {date(book.timestamp)} · lag {book.observedAt - book.timestamp}s ·{' '}
                  {book.kind}
                </small>
                {(['asks', 'bids'] as const).map((side) => (
                  <div key={side}>
                    <b>
                      {side} ·{' '}
                      {(side === 'asks' ? book.asksComplete : book.bidsComplete)
                        ? 'complete'
                        : book.truncation}
                    </b>
                    {book[side].map((l) => (
                      <div key={l.price} className="spread">
                        <span>{md(BigInt(l.price))}</span>{' '}
                        <span>
                          {l.size} {l.size === '1' ? 'unit' : 'units'}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      </details>
      <Rehearsal />

      {rank > 0 && <Inspect r={r} n={n} initial={rank} close={() => inspect(0)} />}
    </>
  )
}
