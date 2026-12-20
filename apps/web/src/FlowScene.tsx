import { useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { canvasFlow } from './flow'
import { ribbon } from './ribbon'
import { routes, type Page } from './state'
import type { leader } from '../../../packages/engine'

type FlowInput = { page: Page; count: number; lead: ReturnType<typeof leader>; playing: boolean }
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
let preference: 'paused' | 'running' | undefined
motion.addEventListener('change', () => {
  preference = undefined
})
const biasOf = ({ lead }: FlowInput) => (lead === 'a' ? 1 : lead === 'b' ? -1 : 0)
const crowdOf = ({ count }: FlowInput) => Math.min(1, Math.log10(count) / 4)
const shapeOf = (page: Page) => routes.map((name) => Number(name === page))

// Keep a single context alive while navigating the dashboard. Both renderers
// consume the same camera, blend and data at the same instant.
function mount(
  canvas: HTMLCanvasElement,
  initial: FlowInput,
  software: boolean,
  recover: () => void,
) {
  // Prefer the projected ribbons to software-emulated WebGL when the browser
  // reports a serious performance penalty.
  const gl = software
    ? null
    : canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
        failIfMajorPerformanceCaveat: true,
      })
  const gpu = gl ? ribbon(canvas, gl) : null
  const ctx = gl ? null : canvas.getContext('2d')
  const draw = ctx && canvasFlow(ctx)
  if (!gpu && !draw) return
  canvas.dataset.renderer = gpu ? 'webgl2' : 'canvas'
  let state = initial,
    width = 0,
    height = 0,
    ratio = 0,
    last = 0,
    time = 0,
    frame = 0,
    visible = true
  let x = 0,
    y = 0,
    aimX = 0,
    aimY = 0,
    bias = biasOf(state),
    crowd = crowdOf(state)
  let weights = shapeOf(state.page),
    from = weights,
    target = weights,
    since = -Infinity
  function render() {
    if (width && height) {
      gpu?.draw(time, bias, crowd, x, y, weights)
      draw?.(width, height, time, bias, crowd, x, y, weights)
    }
  }
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const ms = now - last
    // Give input and transitions every display frame. The canvas fallback
    // can idle at a lower cadence when only the slow current is moving.
    const moving =
      weights !== target ||
      Math.abs(aimX - x) +
        Math.abs(aimY - y) +
        Math.abs(biasOf(state) - bias) +
        Math.abs(crowdOf(state) - crowd) >
        0.01
    if (ms < (gpu || moving ? 14 : 31)) return
    last = now
    const dt = Math.min(0.08, ms / 1000),
      smooth = 1 - Math.exp(-dt * 7.5)
    time += dt
    x += (aimX - x) * smooth
    y += (aimY - y) * smooth
    bias += (biasOf(state) - bias) * smooth
    crowd += (crowdOf(state) - crowd) * smooth
    if (weights !== target) {
      const t = Math.min(1, Math.max(0, (now - since) / 480))
      const mix = t * t * (3 - 2 * t)
      weights = t === 1 ? target : from.map((w, i) => w + (target[i] - w) * mix)
    }
    render()
  }
  function sync() {
    if (visible && !document.hidden && state.playing) {
      if (!frame) {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
    } else {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }
  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    // Preserve the fine lines on small high-DPI displays, and bound the
    // cost of multisampling a larger header. Avoid reallocating on first RO.
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(340000 / (w * h)))
    if (w === width && h === height && dpr === ratio) return
    width = w
    height = h
    ratio = dpr
    if (ctx) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    gpu?.resize(width, height, ratio)
    render()
  }
  function pointer(e: PointerEvent) {
    if (!state.playing || e.pointerType === 'touch' || !width || !height) return
    aimX = (e.offsetX / width) * 2 - 1
    aimY = (e.offsetY / height) * 2 - 1
  }
  const reset = () => {
    aimX = aimY = 0
  }
  const observer = new ResizeObserver(resize)
  const view = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    sync()
  })
  resize()
  observer.observe(canvas)
  view.observe(canvas)
  document.addEventListener('visibilitychange', sync)
  canvas.addEventListener('pointermove', pointer)
  canvas.addEventListener('pointerleave', reset)
  canvas.addEventListener('webglcontextlost', recover)
  sync()
  return {
    update(next: FlowInput) {
      if (next.page !== state.page) {
        from = weights
        target = shapeOf(next.page)
        since = performance.now()
      }
      state = next
      if (!state.playing) {
        weights = target
        bias = biasOf(state)
        crowd = crowdOf(state)
        render()
      }
      sync()
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      view.disconnect()
      document.removeEventListener('visibilitychange', sync)
      canvas.removeEventListener('pointermove', pointer)
      canvas.removeEventListener('pointerleave', reset)
      canvas.removeEventListener('webglcontextlost', recover)
      gpu?.dispose()
    },
  }
}

export function useMotionPreference() {
  const [mode, setMode] = useState(() => preference ?? (motion.matches ? 'reduced' : 'running'))
  useLayoutEffect(() => {
    const change = () => setMode(motion.matches ? 'reduced' : 'running')
    motion.addEventListener('change', change)
    return () => motion.removeEventListener('change', change)
  }, [])
  return {
    mode,
    toggle() {
      preference = mode === 'running' ? 'paused' : 'running'
      setMode(preference)
    },
  }
}

export function FlowScene({
  page,
  count,
  lead,
  mode,
  toggle,
}: Omit<FlowInput, 'playing'> & ReturnType<typeof useMotionPreference>) {
  const [renderer, setRenderer] = useState<'auto' | 'software' | 'none'>('auto')
  const playing = mode === 'running'
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<ReturnType<typeof mount>>(undefined)
  const latest = useRef({ page, count, lead, playing })
  useLayoutEffect(() => {
    latest.current = { page, count, lead, playing }
    scene.current?.update(latest.current)
  }, [page, count, lead, playing])
  useLayoutEffect(() => {
    if (!canvas.current) return
    const recover = () => setRenderer(renderer === 'auto' ? 'software' : 'none')
    try {
      scene.current = mount(canvas.current, latest.current, renderer === 'software', recover)
      if (!scene.current) recover()
    } catch {
      recover()
    }
    return () => {
      scene.current?.dispose()
      scene.current = undefined
    }
  }, [renderer])
  if (renderer === 'none') return null
  const label = playing ? 'Pause motion' : 'Play motion'
  return (
    <div className="flow-scene">
      <canvas
        key={renderer}
        ref={canvas}
        data-mirage-scene=""
        data-page={page}
        data-motion={mode}
        data-leader={lead}
        data-count={count}
        aria-hidden="true"
      />
      <button className="motion-toggle" aria-label={label} title={label} onClick={toggle}>
        {playing ? <Pause /> : <Play />}
      </button>
    </div>
  )
}
