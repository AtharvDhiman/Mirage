import { type CSSProperties } from 'react'
import { Check } from 'lucide-react'
import { atoms, replay, type Aggregate, type Signal } from '../../../packages/engine/index.ts'
import { cash, num } from './shared.tsx'
import './instruments.css'

// All measurements are computed once per render. Perspective, lighting,
// viewport travel and hover remain on the CSS side, including in file mode.
const vars = (values: Record<string, number | string>) => values as CSSProperties

function preview(signal: Signal, price: string, lot: string) {
  try {
    const cap = atoms(price, signal.market.priceDecimals).toString()
    const size = atoms(lot, 0).toString()
    if (signal.market.source !== 'import' && (+size > 9999 || +cap > 999999)) return null
    const policy = { ...signal.policy, lot: size, cap }
    // One prefix is sufficient. The matcher computes capacity over the
    // complete visible book even for a one-person replay.
    return { cap: BigInt(cap), capacity: replay({ ...signal, policy }, 1).capacity }
  } catch {
    // This includes incomplete numeric edits and unscorable snapshots.
    return null
  }
}

export function EntryLevels({ signal, cap, lot }: { signal: Signal; cap: string; lot: string }) {
  const trial = preview(signal, cap, lot)
  const asks = signal.entry.asks.slice(0, 3)
  if (!asks.length) return null
  return (
    <div
      className="book-preview"
      style={vars({ '--metal': signal.name === 'Flash' ? 'var(--flash)' : 'var(--harbor)' })}
    >
      <div>
        <small>Entry capacity</small>
        <div className="book-count">
          {trial && !signal.entry.asksComplete && '≥ '}
          {trial ? num(trial.capacity) : '—'}{' '}
          <small>{trial && (trial.capacity === 1 ? 'order' : 'orders')}</small>
        </div>
      </div>
      <div className="instrument instrument-stage depth-book" aria-hidden="true">
        <div className="instrument-world">
          {asks.map(({ price }, i) => (
            <span
              className={'glass-sheet' + (trial && BigInt(price) <= trial.cap ? ' eligible' : '')}
              style={vars({ '--deck': i - (asks.length - 1) / 2 })}
              key={price}
            />
          ))}
        </div>
      </div>
      <div className="best-asks">
        <small>{signal.entry.asks.length > asks.length ? 'First 3 asks' : 'Entry asks'}</small>
        {asks.map(({ price, size }) => (
          <div key={price} className={trial && BigInt(price) <= trial.cap ? 'eligible' : ''}>
            <span>{cash(signal, BigInt(price))}</span>
            <span>× {BigInt(size).toLocaleString('en-US')}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function CaptureClock({ signal, phase }: { signal: Signal; phase: 'entry' | 'exit' }) {
  const book = signal[phase]
  const lag = book.observedAt - book.timestamp
  const valid = book.status !== 'missing'
  return (
    <div className="capture-lag">
      <div className="instrument instrument-stage clock-face" aria-hidden="true">
        <div className="instrument-world">
          {valid && <span style={vars({ '--delay-angle': (lag % 60) * 6 + 'deg' })} />}
        </div>
      </div>
      <small>{valid ? lag + 's lag' : '—'}</small>
    </div>
  )
}

// The receipt's 32 bytes form a visual fingerprint. The full digest and
// replay status below it are the authoritative values.
export function ReceiptGlyph({ digest }: { digest: string }) {
  const bytes = digest.replace(/^0x/, '').match(/../g) ?? []
  return (
    <div className="receipt-digest" aria-hidden="true">
      <small>Digest</small>
      <div className="instrument instrument-stage receipt-glyph">
        <div className="instrument-world">
          <div className="receipt-bars">
            {bytes.map((byte, i) => (
              <span
                className="ingot"
                key={i}
                style={vars({ '--value': parseInt(byte, 16) / 255, '--index': i })}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function OrderMix({ total }: { total: Aggregate }) {
  const groups = [
    ['Gains', total.win, 'var(--gain)'],
    ['Losses', total.loss, 'var(--loss)'],
    ['Flat', total.flat, 'var(--harbor)'],
    ['Missed', total.miss, 'var(--miss)'],
    ['Open', total.open, 'var(--flash)'],
    ['Unknown entry', total.unknownEntry, 'var(--gold)'],
    ['Unknown exit', total.unknownExit, 'var(--gold)'],
  ] as const
  return (
    <div className="order-mix" role="list" aria-label="Follower outcomes">
      {groups
        .filter(([, value]) => value > 0)
        .map(([label, value, color]) => (
          <div className="mix-row" role="listitem" key={label} style={vars({ '--metal': color })}>
            <span>{label}</span>
            <div className="instrument instrument-stage" aria-hidden="true">
              <div className="instrument-world">
                <span className="ingot" style={{ width: (100 * value) / total.n + '%' }} />
              </div>
            </div>
            <span>{num(value)}</span>
          </div>
        ))}
    </div>
  )
}

export function Volume({ count, scale }: { count: number | null; scale: number }) {
  return (
    <span className="instrument instrument-stage close-volume" aria-hidden="true">
      <span className="instrument-world">
        {count !== null && count > 0 && (
          <span className="ingot" style={{ width: (100 * count) / scale + '%' }} />
        )}
      </span>
    </span>
  )
}

export function MethodModel({ step }: { step: 'commit' | 'decide' | 'replay' }) {
  return (
    <div className={'instrument instrument-stage process-model ' + step} aria-hidden="true">
      <div className="instrument-world">
        {[-1, 0, 1].map((layer) => (
          <span className="glass-sheet" style={vars({ '--deck': layer })} key={layer}>
            {layer === 1 && step === 'replay' && <Check />}
          </span>
        ))}
      </div>
    </div>
  )
}
