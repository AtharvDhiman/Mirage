import { useState, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Pause, Play, ScanSearch } from 'lucide-react'
import type { Scenario } from '../../../packages/engine'
import { useCaseInput } from './caseInput'
import { caseAura } from './caseAura'
import { JournalBook } from './JournalBook'
import './casebook.css'

const cases = [
  {
    scenario: 'crossing',
    n: 1,
    title: 'Ranking reversal',
    text: 'Flash earns more for the first follower. By the twelfth, Harbor leads the group. What changed as the cheapest offers ran out?',
  },
  {
    scenario: 'capacity',
    n: 100,
    title: 'Entry limit',
    text: 'A hundred followers try to buy. Only twenty can enter at or below $101. See where the next order hits the price cap.',
  },
  {
    scenario: 'thin',
    n: 20,
    title: 'Thin exit',
    text: 'All twenty followers buy. An hour later, only fifteen can sell. What happens to the five positions left open?',
  },
] as const

export const caseHash = (i: number) => '#/casebook/0' + (i + 7)
export const caseAtHash = () =>
  !location.hash
    ? 0
    : /^#\/casebook\/0[789]$/.test(location.hash)
      ? Number(location.hash.slice(-1)) - 7
      : null
export const caseOf = (scenario: Scenario) =>
  Math.max(
    0,
    cases.findIndex((c) => c.scenario === scenario),
  )

const compact = '(max-aspect-ratio: 11/10), (max-width: 820px), (max-height: 500px)'
const reduce = '(prefers-reduced-motion: reduce)'
const liftMs = 560
const turnMs = 580
let viewed = false

type Props = {
  initial: number
  onOpen: (scenario: Scenario, n: number) => void
}

export function Casebook({ initial, onOpen }: Props) {
  const [stacked, stack] = useState(() => matchMedia(compact).matches)
  const [reduced, reduceMotion] = useState(() => matchMedia(reduce).matches)
  const [paused, pause] = useState(false)
  const still = paused || reduced
  const [ready, setReady] = useState(() => still || viewed)
  const [index, select] = useState(initial)
  const [turn, change] = useState<number | null>(null)
  const stageBox = useRef<HTMLDivElement>(null)
  const halo = useRef<HTMLCanvasElement>(null)
  const aura = useRef<ReturnType<typeof caseAura>>(undefined)
  const [scale, setScale] = useState(1)

  useLayoutEffect(() => {
    const size = matchMedia(compact)
    const motion = matchMedia(reduce)
    const update = () => {
      stack(size.matches)
      reduceMotion(motion.matches)
    }
    motion.addEventListener('change', update)
    size.addEventListener('change', update)
    window.scrollTo(0, 0)
    return () => {
      size.removeEventListener('change', update)
      motion.removeEventListener('change', update)
    }
  }, [])
  useLayoutEffect(() => {
    const box = stageBox.current!
    const fit = () => setScale(box.getBoundingClientRect().width / 1020)
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    aura.current = caseAura(halo.current!)
    return () => aura.current?.dispose()
  }, [])
  useLayoutEffect(() => {
    aura.current?.update(index, still)
  }, [index, still])
  useLayoutEffect(() => {
    viewed = true
    if (ready) return
    if (still) return setReady(true)
    const timer = window.setTimeout(() => setReady(true), liftMs)
    return () => clearTimeout(timer)
  }, [ready, still])
  useLayoutEffect(() => {
    if (turn === null) return
    if (still) return change(null)
    const timer = window.setTimeout(() => change(null), turnMs)
    return () => clearTimeout(timer)
  }, [turn, still])

  function onTurn(next: number) {
    if (!still) change(index)
    select(next)
    history.replaceState(null, '', caseHash(next))
  }
  const step = useCaseInput({ index, stacked, still, locked: !ready || turn !== null, onTurn })
  const record = cases[index]
  return (
    <main
      className={
        'case-room ' +
        (ready ? 'is-ready' : 'is-opening') +
        (still ? ' is-still' : '') +
        (stacked ? ' is-stacked' : '')
      }
    >
      <div className="case-frame">
        <div className="case-mast">
          <a className="case-brand" href="#/mirage" aria-label="Mirage home">
            <img src="./mirage.svg" width="39" height="36" alt="" />
            MIRAGE
          </a>
          <h1 className="case-title" aria-label="Mirage casebook">
            Signal casebook
          </h1>
          <div className="case-tools">
            <span>Synthetic replay</span>
            {!reduced && (
              <button
                className="room-toggle"
                title={paused ? 'Resume motion' : 'Pause motion'}
                aria-label={paused ? 'Resume motion' : 'Pause motion'}
                onClick={() => pause(!paused)}
              >
                {paused ? <Play /> : <Pause />}
              </button>
            )}
          </div>
        </div>
        <div className="case-copy" aria-live="polite" aria-atomic="true">
          <div key={index}>
            <span className="case-id">Case 0{index + 7}</span>
            <h2>{record.title}</h2>
            <p>{record.text}</p>
          </div>
        </div>
        <div
          className="stage-box"
          ref={stageBox}
          style={
            {
              '--book-scale': scale,
              '--lift-time': liftMs + 'ms',
              '--turn-time': turnMs + 'ms',
            } as CSSProperties
          }
        >
          <canvas ref={halo} className="case-aura" aria-hidden="true" />
          <JournalBook {...{ index, turn, stacked, still, ready }} />
        </div>
        <div className="case-launch">
          <button
            className="play-replay"
            aria-label="Open replay"
            onClick={() => onOpen(record.scenario, record.n)}
          >
            Open replay <ArrowRight aria-hidden="true" />
          </button>
        </div>
        <nav className="case-controls" aria-label="Casebook controls">
          <button
            className="case-tab"
            disabled={index === 0}
            onClick={() => step(-1)}
            aria-label="Previous case"
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <div className="case-numbers">
            {cases.map((item, i) => (
              <a
                key={item.scenario}
                href={caseHash(i)}
                aria-current={i === index ? 'page' : undefined}
                aria-label={'Case 0' + (i + 7) + ' · ' + item.title}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                  event.preventDefault()
                  if (i !== index) onTurn(i)
                }}
              >
                0{i + 7}
              </a>
            ))}
          </div>
          <button
            className="case-tab"
            disabled={index === 2}
            onClick={() => step(1)}
            aria-label="Next case"
          >
            <ArrowRight aria-hidden="true" />
          </button>
        </nav>
        <div className="case-hint">
          {still ? (
            'Synthetic replay · HYPE / USD'
          ) : (
            <>
              <ScanSearch aria-hidden="true" />
              {stacked
                ? 'Drag lens · Swipe outside to turn'
                : 'Move the lens to inspect follower counts'}
            </>
          )}
        </div>
      </div>
    </main>
  )
}
