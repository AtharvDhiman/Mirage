import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, MoveHorizontal } from 'lucide-react'
import type { Chapter } from './types'
import { useChapterScroll } from './useChapterScroll'
import './explore.css'

export const SceneMotion = createContext(false)
const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v))
const digits = (n: number) => String(n).padStart(2, '0')

// Keep the two metal threads visible along the wings, behind the model.
function threads(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, turn: number) {
  for (const side of [-1, 1]) {
    ctx.save()
    if (side > 0) {
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
    }
    const light = ctx.createLinearGradient(0, 0, w * 0.46, 0)
    const tint = side > 0 ? '#b5dafe' : '#f0bd94'
    light.addColorStop(0, tint + '00')
    light.addColorStop(0.36, tint + '63')
    light.addColorStop(1, tint + '00')
    ctx.strokeStyle = light
    for(const wide of [true,false]){
      ctx.lineWidth=wide?1:.48
      ctx.beginPath()
    for (let i = 0; i < 16; i++) {
      if((i%5===0)!==wide)continue
      const s = (i - 8) / 16
      const bend = side * Math.sin(p * 5.2 + turn * 0.4 + s + 0.65)
      ctx.moveTo(0, h * (0.47 + 0.23 * bend + s * 0.3))
      ctx.bezierCurveTo(
        w * 0.19,
        h * (0.57 - 0.56 * bend + s * 0.35),
        w * 0.28,
        h * (0.51 + 0.54 * bend - s * 0.5),
        w * 0.48,
        h * (0.53 - 0.12 * bend),
      )
    }
    ctx.stroke()
    }
    ctx.restore()
  }
}

type Props = {
  chapter: Chapter
  action: string
  onAction: (step: number) => void
  children: ReactNode
}
export function Explorer({ chapter, action, onAction, children }: Props) {
  const { title, intro, stops, draw } = chapter
  const running = useContext(SceneMotion)
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLElement>(null)
  const surface = useRef<HTMLCanvasElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const [index, select] = useState(0)
  const last = stops.length - 1
  const active = Math.min(index, last)
  const stop = stops[active]
  const progress = useRef(0)
  const redraw = useRef<() => void>(() => {})
  const jump = useChapterScroll({
    root,
    stage,
    running,
    stops: stops.map((_, i) => i / Math.max(1, last)),
    paint(value) {
      progress.current = value
      rail.current!.style.setProperty('--progress', String(value))
      select(Math.round(last * value))
      redraw.current()
    },
  })

  useLayoutEffect(() => {
    const canvas = surface.current!
    const ctx = canvas.getContext('2d')
    const abort = new AbortController()
    const listen = { signal: abort.signal, passive: true }
    rail.current!.style.setProperty('--steps', String(stops.length))
    let w = 0,
      h = 0,
      frame = 0,
      previous = 0,
      yaw = 0,
      pitch = 0,
      aim = 0,
      lift = 0
    let drag: { id: number; x: number; y: number; turn: number; tilt: number } | null = null
    function render() {
      if (!ctx || !w || !h || document.hidden) return
      ctx.clearRect(0, 0, w, h)
      threads(ctx, w, h, progress.current, yaw)
      ctx.save()
      draw(ctx, w, h, progress.current, yaw, pitch)
      ctx.restore()
    }
    redraw.current = () => {
      if (!frame) render()
    }
    function wake() {
      if (!frame && (yaw!==aim || pitch!==lift)) frame = requestAnimationFrame(rotate)
    }
    function rotate(time: number) {
      frame = 0
      const ease = 1 - Math.exp(-Math.min(50, time - previous) / (drag ? 38 : 90))
      previous = time
      const approach = (a: number, b: number) => (Math.abs(a - b) < 0.002 ? b : a + (b - a) * ease)
      yaw = approach(yaw, aim)
      pitch = approach(pitch, lift)
      render()
      if (yaw !== aim || pitch !== lift) wake()
    }
    const resize = new ResizeObserver(() => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (!w || !h) return
      const scale = Math.min(devicePixelRatio, 1.7, Math.sqrt(440000 / (w * h)))
      const width=Math.round(w*scale),height=Math.round(h*scale)
      if(canvas.width!==width || canvas.height!==height){canvas.width=width;canvas.height=height}
      ctx?.setTransform(scale, 0, 0, scale, 0, 0)
      render()
    })
    resize.observe(canvas)
    if (running) {
      canvas.addEventListener(
        'pointerdown',
        (e) => {
          if (!e.isPrimary || e.button !== 0) return
          canvas.setPointerCapture(e.pointerId)
          drag = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: yaw, tilt: pitch }
        },
        listen,
      )
      canvas.addEventListener(
        'pointermove',
        (e) => {
          if (!e.isPrimary) return
          if (drag) {
            if(e.pointerType==='touch' && Math.abs(e.clientY-drag.y)>Math.abs(e.clientX-drag.x))return
            aim = clamp(drag.turn + (e.clientX - drag.x) / Math.min(360, w * 0.46), -1, 1)
            lift = clamp(drag.tilt + (e.clientY - drag.y) / (h * 0.5), -1, 1)
          } else if (e.pointerType === 'mouse') {
            aim = (e.offsetX / w - 0.5) * 0.86
            lift = (e.offsetY / h - 0.5) * 0.74
          }
          wake()
        },
        listen,
      )
      const reset = () => {
        aim = lift = 0
        wake()
      }
      canvas.addEventListener(
        'lostpointercapture',
        (e) => {
          if (drag?.id === e.pointerId) {
            drag = null
            reset()
          }
        },
        listen,
      )
      canvas.addEventListener(
        'pointerleave',
        () => {
          if (!drag) reset()
        },
        listen,
      )
    }
    return () => {
      abort.abort()
      resize.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [draw, running, stops.length])
  return (
    <div id="explorer" className="scene-story explorer" ref={root}>
      <aside ref={stage} className="scene-stage explore-stage" aria-labelledby="explorer-title">
        <div className="explore-intro">
          <div className="explore-count">
            {stop.label.length === 2 ? 'Scenario' : stop.label}{' '}
            <span>
              {digits(active + 1)} / {digits(stops.length)}
            </span>
          </div>
          <h2 id="explorer-title" tabIndex={-1}>
            {title}
          </h2>
          <p>{intro}</p>
        </div>
        <canvas ref={surface} aria-hidden="true" />
        <div className="explore-readout" aria-live="polite" aria-atomic="true">
          <div className="explore-explanation" key={stop.label}>
            <h3>{stop.heading}</h3>
            <p>{stop.detail}</p>
          </div>
          <dl key={'values' + stop.label}>
            {stop.stats.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div
          role="group"
          aria-label="Scene checkpoints"
          className="explore-rail"
          ref={rail}
          data-size={stops.length > 3 ? 'many' : 'few'}
        >
          {stops.map(({ label, heading }, i) => (
            <button
              key={label}
              aria-label={stops.length > 3 ? label + ' · ' + heading : label}
              aria-pressed={active === i}
              onClick={() => jump(i / Math.max(1, last))}
              onKeyDown={(e) => {
                const destination = (
                  { Home: 0, End: last, ArrowRight: i + 1, ArrowLeft: i - 1 } as Record<
                    string,
                    number
                  >
                )[e.key]
                if (destination === undefined) return
                e.preventDefault()
                const to = clamp(destination, 0, last)
                rail.current!.querySelectorAll('button')[to].focus({ preventScroll: true })
                jump(to / Math.max(1, last))
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="explore-actions">
          <small>
            {running && (
              <>
                <MoveHorizontal /> Drag to turn
              </>
            )}
            <span className="manual-hint">Choose a step</span>
          </small>
          <button onClick={() => onAction(active)}>
            {action}
            <ArrowUpRight />
          </button>
        </div>
      </aside>
      <div className="scene-copy">{children}</div>
    </div>
  )
}
