import { useMemo, useState } from 'react'
import {
  prepare,
  syntheticShock,
  syntheticHistory,
  fetchObservedShock,
} from '../../../packages/sponsor/index.ts'
import type { Replay } from '../../../packages/engine/index.ts'
import { Modal, money, num, Stat, download } from './shared.tsx'

export function Stress({ a, b, n, close }: { a: Replay; b: Replay; n: number; close: () => void }) {
  const [bot, setBot] = useState(a)
  const [shock, setShock] = useState(() => syntheticShock(10))
  const [busy, setBusy] = useState(false)
  const verdict = useMemo(() => prepare(bot.signal, shock), [bot, shock])(n)
  const synthetic = shock.status === 'synthetic'
  const history = synthetic ? syntheticHistory(shock.bps === 10 ? 10 : 60) : []
  return (
    <Modal title="CoinGecko stress test" onClose={close}>
      <div className="inline strategy-switch">
        {[a, b].map((r) => (
          <button
            className={r.signal.name}
            key={r.signal.id}
            aria-pressed={bot === r}
            onClick={() => setBot(r)}
          >
            {r.signal.name}
          </button>
        ))}
        <small>
          {num(n)} follower{n > 1 ? 's' : ''} · Synthetic replay
        </small>
      </div>
      <p>
        Would this strategy still earn the organizer’s badge if exit prices fell? Only the bids
        change. Your original receipt stays intact.
      </p>
      <div className="inline">
        {([10, 60] as const).map((bps) => (
          <button
            key={bps}
            disabled={busy}
            aria-pressed={synthetic && shock.bps === bps}
            onClick={() => setShock(syntheticShock(bps))}
          >
            {bps} bps
          </button>
        ))}
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              setShock(await fetchObservedShock())
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Checking relay…' : 'Check local relay'}
        </button>
      </div>
      <div className="subpanel stack" role="status">
        <div className="spread">
          <h3 className={verdict.pass ? 'pos' : 'warn'}>
            {verdict.stressed === null
              ? 'Stress unavailable'
              : verdict.pass
                ? 'Badge passes'
                : 'Badge fails'}
          </h3>
          <b>{shock.bps === null ? '—' : shock.bps + ' bps'}</b>
        </div>
        <div className="stats">
          <Stat label="Base net">{money(verdict.baseline, true)}</Stat>
          <Stat label="Stressed net">{money(verdict.stressed, true)}</Stat>
          <Stat label="Best exit bid">{money(verdict.firstBid)}</Stat>
          <Stat label="Passing prefix">
            {verdict.stressed === null ? '—' : num(verdict.prefix)}
          </Stat>
        </div>
        <p>{verdict.reasons.join(' ')}</p>
      </div>
      <small>
        Example policy requires 80% closed, positive stressed net and no open or unknown ranks.
        Prefix counts consecutive passing sizes from one, through 10,000.
      </small>
      <div>
        <b>
          {verdict.basis}
          {!synthetic && ' · ' + shock.status}
        </b>
        <p>
          {shock.source}
          {!synthetic && ' · ' + shock.coverage}
        </p>
        <small>
          {shock.samples} samples · {shock.returns} adjacent returns
          <br />
          Cutoff {shock.cutoff}
        </small>
      </div>
      <details>
        <summary>How the shock is calculated</summary>
        <p>
          The 95th percentile of absolute hourly price changes, rounded up to basis points. One
          basis point is 0.01%. Each adjusted bid rounds down to a whole tick. This scenario makes
          no prediction.
        </p>
        {shock.details.map((d, i) => (
          <p key={i}>{d}</p>
        ))}
        {synthetic && (
          <>
            <p>These alternating hourly prices are synthetic. No API call was made.</p>
            <button
              onClick={() => download('calibration-' + shock.bps + '.json', { shock, history })}
            >
              Download hourly inputs
            </button>
          </>
        )}
      </details>
      {!synthetic && (
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
          Powered by CoinGecko API
        </a>
      )}
    </Modal>
  )
}
