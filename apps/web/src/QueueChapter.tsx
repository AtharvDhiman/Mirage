import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, MoveDown } from 'lucide-react'
import { type Replay } from '../../../packages/engine'
import { useChapterScroll } from './explore/useChapterScroll'
import { queueField } from './queueField'
import { result, pending } from './shared'
import './queue.css'

type Props = {
  a: Replay
  b: Replay
  onChoose: (count: number) => void
  running: boolean
  crossover?: number
  children: ReactNode
}

function Summary({ replay, count }: { replay: Replay; count: number }) {
  const group = replay.at(count)
  return (
    <div className={'queue-stat ' + replay.signal.name}>
      <span>{replay.signal.name}</span>
      <strong>
        {group.filled} <small>filled</small>
      </strong>
      <div>
        {(!group.unknownEntry || group.miss > 0) && group.miss + ' missed'}
        {group.miss > 0 && group.unknownEntry > 0 && ' · '}
        {group.unknownEntry > 0 && group.unknownEntry + ' unknown'}
      </div>
      <div>{pending(group) ? 'Unresolved' : result(group)}</div>
    </div>
  )
}

// The graph drives the first rank. The two strategy cards mark the
// crossover and final rank. Only the explicit action changes the selection.
export function QueueChapter({ a, b, onChoose, running, crossover, children }: Props) {
  const root = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLCanvasElement>(null)
  const [count, setCount] = useState(running ? 1 : 100)
  const focus = crossover && crossover > 1 && crossover < 100 ? crossover : 50
  const stops = useMemo(() => [0, (focus - 1) / 99, 1], [focus])
  const redraw = useRef<(p: number) => void>(() => {})
  const paint = useCallback((p: number) => {
    setCount(1 + Math.round(99 * p))
    redraw.current(p)
  }, [])
  useLayoutEffect(() => {
    const canvas = surface.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const draw = queueField(ctx, a, b)
    let phase = running ? 0 : 1,
      turn = 0,
      aim = 0,
      frame = 0,
      last = 0
    let w = 0,
      h = 0
    function render() {
      if (w && h && !document.hidden) draw(w, h, 1 + Math.round(phase * 99), phase, turn)
    }
    redraw.current = (p) => {
      phase = p
      if (!frame) render()
    }
    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (!w || !h) return
      const scale = Math.min(devicePixelRatio, 1.65, Math.sqrt(325000 / (w * h)))
      const width = Math.round(w * scale),
        height = Math.round(h * scale)
      if (width !== canvas.width || height !== canvas.height) {
        canvas.width = width
        canvas.height = height
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      render()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    // Only pointer motion needs a local frame. The chapter hook eases scroll.
    function rotate(now: number) {
      frame = 0
      turn += (aim - turn) * (1 - Math.exp(-Math.min(42, now - last) / 68))
      last = now
      if (Math.abs(turn - aim) < 0.002) turn = aim
      render()
      if (turn !== aim) frame = requestAnimationFrame(rotate)
    }
    function move(e: PointerEvent) {
      if (!e.isPrimary || !w) return
      // Native vertical swipes also dispatch pointermove before pointercancel.
      if (e.pointerType==='touch' && e.type==='pointermove' && Math.abs(e.movementY)>=Math.abs(e.movementX))return
      aim = e.type === 'pointermove' ? Math.min(1, Math.max(-1, (2 * e.offsetX) / w - 1)) : 0
      if (!frame && aim!==turn) frame = requestAnimationFrame(rotate)
    }
    const events = new AbortController()
    if (running) {
      for (const kind of ['pointermove', 'pointerleave', 'pointercancel'] as const)
        canvas.addEventListener(kind, move, { signal: events.signal, passive: true })
    }
    return () => {
      events.abort()
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [a, b, running])
  const jump = useChapterScroll({ root, stage, running, stops, paint, initial: running ? 0 : 1 })
  return (
    <section className="queue-chapter scene-story" ref={root} aria-labelledby="queue-title">
      <div ref={stage} className="queue-stage scene-stage">
        <div className="queue-intro">
          <div className="queue-kicker">Queue preview · First 100</div>
          <h2 id="queue-title" tabIndex={-1}>
            Who gets filled?
          </h2>
          <p>One tile per follower. Raised tiles show fills.</p>
        </div>
        <div className="queue-summary">
          <Summary replay={a} count={count} />
          <div className="queue-position">
            <strong>{count}</strong>
            <span>{count === 1 ? 'Follower' : 'Followers'}</span>
          </div>
          <Summary replay={b} count={count} />
        </div>
        <canvas ref={surface} aria-hidden="true" />
        <div className="queue-scrub">
          <div className="queue-rule" aria-hidden="true">
            <i style={{ transform: 'scaleX(' + (count - 1) / 99 + ')' }} />
          </div>
          <div className="queue-steps">
            {[1, focus, 100].map((n, i) => (
              <button
                key={n}
                className="link"
                aria-pressed={n === count}
                onClick={() => jump(stops[i])}
              >
                {i === 0
                  ? 'First order'
                  : i === 1
                    ? (crossover === focus ? 'Lead change · ' : 'Halfway · ') + focus
                    : 'All 100'}
              </button>
            ))}
          </div>
        </div>
        <div className="queue-action">
          {running && (
            <span className="queue-cue">
              <MoveDown style={{ transform: count === 100 ? 'rotate(180deg)' : undefined }} />{' '}
              {count === 100 ? 'Scroll back' : 'Scroll to replay'}
            </span>
          )}
          <button
            onClick={() => {
              onChoose(count)
              const input = document.getElementById('crowd')
              input?.focus({ preventScroll: true })
              document
                .querySelector('.controls')
                ?.scrollIntoView({ block: 'start', behavior: running ? 'smooth' : 'instant' })
            }}
          >
            Use {count} in comparison <ArrowUpRight />
          </button>
        </div>
      </div>
      <div className="workspace scene-copy">{children}</div>
    </section>
  )
}
