import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { X, Zap, Waves } from 'lucide-react'
import type {
  Aggregate,
  Outcome,
  Scenario,
  Strategy,
  Signal,
} from '../../../packages/engine/index.ts'
export const scenarios: Record<Scenario, string> = {
  crossing: 'Original comparison',
  capacity: 'Cap boundary',
  truncated: 'Truncated entry',
  thin: 'Thin exit',
  'unknown-exit': 'Truncated exit',
  flat: 'Flat results',
  steady: 'Stable leader',
  sweep: 'Multi-level fill',
  stale: 'Stale book',
  missing: 'Missed window',
}
export const names: Record<Outcome, string> = {
  win: 'Gain',
  loss: 'Loss',
  flat: 'Flat',
  miss: 'Missed',
  open: 'Open',
  unknownEntry: 'Unknown entry',
  unknownExit: 'Unknown exit',
}
export const num = (x: number) => x.toLocaleString('en-US')
export function money(value: bigint | null, signed = false, decimals = 2, symbol = '$') {
  if (value === null) return '—'
  const sign = value < 0n ? '−' : signed && value > 0n ? '+' : ''
  const mag = value < 0n ? -value : value,
    power = 10n ** BigInt(decimals)
  return (
    sign +
    symbol +
    (mag / power).toLocaleString('en-US') +
    (decimals ? '.' + (mag % power).toString().padStart(decimals, '0') : '')
  )
}
export const cash = (s: Signal, x: bigint | null, signed = false) =>
  money(x, signed, s.market.priceDecimals, s.market.quote === 'USD' ? '$' : s.market.quote + ' ')
export const pct = (a: number, b: number) =>
  b ? ((100 * a) / b).toFixed(1).replace(/\.0$/, '') + '%' : '— (no closed orders)'
export const pending = (a: Aggregate) => a.open + a.unknownEntry + a.unknownExit
export const result = (a: Aggregate) =>
  !a.filled && !pending(a) ? 'No fills' : !a.closed ? '—' : money(a.net, true)
export const date = (s: number) =>
  new Date(s * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
export const safeError = (err: unknown) =>
  err instanceof Error && err.message.length < 170 && !/[{}<>"\\]/.test(err.message)
    ? err.message
    : 'Invalid or incompatible JSON. Check the file against the sample.'
export function download(filename: string, value: unknown, isText = false) {
  const url = URL.createObjectURL(
    new Blob([isText ? String(value) : JSON.stringify(value, null, 2)], {
      type: isText ? 'text/plain' : 'application/json',
    }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = 'mirage-' + filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function Upload({ title, onFile }: { title: string; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <button onClick={() => ref.current?.click()}>{title}</button>
      <input
        hidden
        type="file"
        aria-label={title + ' file'}
        accept=".json,application/json"
        ref={ref}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ''
        }}
      />
    </>
  )
}
export function Badge({ name }: { name: Strategy }) {
  return (
    <span className={'bot-icon ' + name}>
      {name === 'Flash' ? <Zap fill="currentColor" /> : <Waves />}
    </span>
  )
}

export function ViewTitle({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className="hero flow-hero">
      <div className="flow-copy">
        <h1>{title}</h1>
        <p>{description}</p>
        {children}
      </div>
    </div>
  )
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const trigger = document.activeElement
    const d = ref.current!
    d.showModal()
    return () => {
      d.close()
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      aria-labelledby="dialog-title"
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="stack">
        <div className="spread">
          <h2 id="dialog-title">{title}</h2>
          <button className="square" aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="stat">
      <small>{label}</small>
      <strong>{children}</strong>
    </div>
  )
}
export function Integer({
  value,
  max,
  onSet,
  label,
}: {
  value: number
  max: number
  onSet: (n: number) => void
  label: string
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  return (
    <input
      aria-label={label}
      type="number"
      min={1}
      max={max}
      value={draft}
      onChange={(e) => {
        const raw = e.target.value
        setDraft(raw)
        if (/^\d{1,5}$/.test(raw) && +raw >= 1 && +raw <= max) onSet(+raw)
      }}
      onBlur={() => setDraft(String(value))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
    />
  )
}
