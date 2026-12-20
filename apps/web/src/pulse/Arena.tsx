import { useLayoutEffect, useRef, type RefObject } from 'react'

type Props = {
  flash: number[]
  harbor: number[]
  count: number
  phase: RefObject<number>
  active: boolean
  still: boolean
}

type Point = { x: number; y: number }
type Ink = CanvasRenderingContext2D
const tau = Math.PI * 2
const metals = [
  { edge: '#9a5632', body: '#f3ba8b', light: '#fff0d7' },
  { edge: '#46779b', body: '#a5d4f2', light: '#e9f9ff' },
]
type Metal = (typeof metals)[number]

function stroke(ctx: Ink, path: Path2D, color: string | CanvasGradient, width: number) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke(path)
}

function light(ctx: Ink, x: number, y: number, size: number, tint: string, alpha: string) {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, size)
  halo.addColorStop(0, tint + alpha)
  halo.addColorStop(1, tint + '00')
  ctx.fillStyle = halo
  ctx.fillRect(x - size, y - size, 2 * size, 2 * size)
}

function tube(ctx: Ink, path: Path2D, tint: Metal, size: number) {
  ctx.save()
  ctx.lineJoin = ctx.lineCap = 'round'
  stroke(ctx, path, tint.body + '15', size * 5)
  stroke(ctx, path, tint.body + '30', size * 2.4)
  stroke(ctx, path, tint.edge, size * 1.24)
  ctx.translate(0, -size * 0.12)
  stroke(ctx, path, tint.body, size)
  ctx.translate(0, -size * 0.22)
  stroke(ctx, path, tint.light, size * 0.29)
  ctx.restore()
}

function bead(ctx: Ink, point: Point, tint: Metal, radius: number) {
  const { x, y } = point
  const metal = ctx.createRadialGradient(x - radius * 0.32, y - radius * 0.41, 0, x, y, radius)
  metal.addColorStop(0, '#ffffff')
  metal.addColorStop(0.29, tint.light)
  metal.addColorStop(0.64, tint.body)
  metal.addColorStop(0.91, tint.edge)
  metal.addColorStop(1, tint.body)
  ctx.fillStyle = metal
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, tau)
  ctx.fill()
}

// The two series occupy exactly the same vertical plane. Only the floor grid
// uses depth, so a lead change is visible at its actual intersection.
function field(w: number, h: number) {
  const size = Math.max(2, Math.min(4.2, w / 125, h / 78))
  function project(rank: number, net: number, depth = 0): Point {
    const x = (rank - 10) / 10
    const k = 1 / (1 + 0.054 * x - 0.082 * depth)
    return {
      x: w * (0.52 + (0.422 * x + 0.037 * depth) * k),
      y: h * (0.47 + (0.013 - net * 0.063 + depth * 0.056) * k),
    }
  }
  const floor = (rank: number, depth = 0) => project(rank, -5.6, depth)
  function backdrop(ctx: Ink) {
    light(ctx, 0.33 * w, 0.47 * h, h * 0.76, metals[0].body, '0d')
    light(ctx, 0.77 * w, 0.44 * h, h * 0.84, metals[1].body, '11')
    // Woven filaments are decorative and independent of the hidden samples.
    for (const [i, tint] of metals.entries()) {
      const bundle = new Path2D()
      for (let thread = -6; thread <= 6; thread++) {
        for (let j = 0; j <= 96; j++) {
          const t = j / 96
          const a = t * tau + i * 2.7
          const y =
            h *
            (0.5 +
              Math.sin(a) * 0.148 +
              Math.cos(2 * a + t) * 0.065 +
              thread * 0.016 * Math.sin(1.5 * a))
          if (!j) bundle.moveTo(0, y)
          else bundle.lineTo(w * t, y)
        }
      }
      const fade = ctx.createLinearGradient(0, 0, w, 0)
      fade.addColorStop(0, tint.body + '00')
      fade.addColorStop(0.22, tint.body + '27')
      fade.addColorStop(0.56, tint.body + '11')
      fade.addColorStop(0.86, tint.body + '26')
      fade.addColorStop(1, tint.body + '00')
      stroke(ctx, bundle, fade, 0.62)
    }
    const grid = new Path2D()
    function line(p: Point, q: Point) {
      grid.moveTo(p.x, p.y)
      grid.lineTo(q.x, q.y)
    }
    for (let i = 0; i <= 20; i++) line(floor(i, -1), floor(i, 1))
    for (let j = -5; j <= 5; j++) line(floor(0, j / 5), floor(20, j / 5))
    const steel = ctx.createLinearGradient(0, h * 0.66, 0, h * 0.97)
    steel.addColorStop(0, '#bacde400')
    steel.addColorStop(0.52, '#bacde451')
    steel.addColorStop(1, '#bacde408')
    stroke(ctx, grid, steel, 0.8)
    const axis = new Path2D()
    const origin = project(0, 0)
    const end = project(20, 0)
    axis.moveTo(origin.x, origin.y)
    axis.lineTo(end.x, end.y)
    ctx.setLineDash([3, 5])
    stroke(ctx, axis, '#ede8dc52', 0.8)
    ctx.setLineDash([])
  }
  const pin = (ctx: Ink, point: Point, base: Point, tint: Metal) => {
    const beam = new Path2D()
    beam.moveTo(point.x, point.y)
    beam.lineTo(base.x, base.y)
    stroke(ctx, beam, tint.body + '42', size * 0.24)
    ctx.fillStyle = tint.body + '91'
    ctx.beginPath()
    ctx.ellipse(base.x, base.y, size * 0.8, size * 0.32, 0, 0, tau)
    ctx.fill()
  }
  return { project, floor, backdrop, pin, size }
}

function orbit(ctx: Ink, point: Point, tint: Metal, r: number, phase: number, direction: number) {
  const { x, y } = point
  light(ctx, x, y, r * (4.4 - phase), tint.body, '66')
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.35 * direction)
  const ring = new Path2D()
  ring.ellipse(0, 0, r * 2.4, r * 0.89, 0, 0, tau)
  stroke(ctx, ring, tint.light + '82', 0.85)
  const wave = new Path2D()
  wave.arc(0, 0, r * (1.2 + 2 * phase), 0, tau)
  ctx.globalAlpha = (1 - phase) ** 2
  stroke(ctx, wave, tint.body, 1.1)
  ctx.globalAlpha = 1
  const a = tau * phase * direction + 0.35
  const star = { x: Math.cos(a) * r * 2.4, y: Math.sin(a) * r * 0.89 }
  light(ctx, star.x, star.y, r * 0.94, tint.light, 'b0')
  bead(ctx, star, tint, r * 0.22)
  ctx.restore()
  bead(ctx, point, tint, r)
}

// Cache the finished segments once per beat. During a pulse only the strip
// under the two moving beads and their newest segments needs repainting.
function compose(
  canvas: HTMLCanvasElement,
  layer: HTMLCanvasElement,
  props: Props,
  w: number,
  h: number,
) {
  const ctx = canvas.getContext('2d')!
  const back = layer.getContext('2d')!
  if (!w || !h) return
  const scale = Math.min(devicePixelRatio || 1, 3, Math.sqrt(2650000 / (w * h)))
  const width = Math.round(w * scale)
  const height = Math.round(h * scale)
  if (
    layer.width !== width ||
    layer.height !== height ||
    canvas.width !== width ||
    canvas.height !== height
  ) {
    canvas.width = layer.width = width
    canvas.height = layer.height = height
  }
  const { project, floor, backdrop, pin, size } = field(w, h)
  const count = Math.min(20, props.count)
  const start = Math.max(0, count - 1)
  const tracks = [props.flash, props.harbor].map((values, i) => ({
    tint: metals[i],
    points: Array.from({ length: count + 1 }, (_, rank) => project(rank, values[rank])),
  }))
  back.setTransform(width / w, 0, 0, height / h, 0, 0)
  back.clearRect(0, 0, w, h)
  backdrop(back)
  for (const { points, tint } of tracks) {
    for (let i = 0; i <= start; i++) pin(back, points[i], floor(i), tint)
  }
  for (const { points, tint } of tracks) {
    const path = new Path2D()
    path.moveTo(points[0].x, points[0].y)
    for (let i = 1; i <= start; i++) path.lineTo(points[i].x, points[i].y)
    tube(back, path, tint, size)
    for (let i = 0; i <= start; i++) bead(back, points[i], tint, size * 0.85)
  }
  const pad = size * 13
  const left = Math.max(0, Math.floor(((floor(start).x - pad) * width) / w))
  const right = Math.min(width, Math.ceil(((floor(count).x + pad) * width) / w))
  let last = -1
  return (phase: number) => {
    if (last === phase) return
    const x = last < 0 ? 0 : left
    const span = last < 0 ? width : right - left
    last = phase
    ctx.resetTransform()
    ctx.clearRect(x, 0, span, height)
    ctx.drawImage(layer, x, 0, span, height, x, 0, span, height)
    ctx.setTransform(width / w, 0, 0, height / h, 0, 0)
    const advance = 1 - (1 - Math.min(1, phase * 2.6)) ** 3
    const ends = tracks.map(({ points, tint }) => {
      const from = points[start]
      const to = points[count]
      const end = { x: from.x + (to.x - from.x) * advance, y: from.y + (to.y - from.y) * advance }
      pin(ctx, end, { x: end.x, y: floor(start + advance).y }, tint)
      const path = new Path2D()
      path.moveTo(from.x, from.y)
      path.lineTo(end.x, end.y)
      tube(ctx, path, tint, size)
      return end
    })
    const radius = Math.min(
      size * 2.75,
      Math.max(size * 1.24, Math.abs(ends[1].y - ends[0].y) * 0.43),
    )
    for (let i = 0; i < 2; i++) orbit(ctx, ends[i], metals[i], radius, phase, i ? -1 : 1)
  }
}

export function Arena(props: Props) {
  const surface = useRef<HTMLCanvasElement>(null)
  const update = useRef<(next: Props) => void>(() => {})
  useLayoutEffect(() => {
    const canvas = surface.current!
    const layer = document.createElement('canvas')
    if (!canvas.getContext('2d') || !layer.getContext('2d')) return
    let current: Props | undefined
    let paint: ReturnType<typeof compose>
    let frame = 0
    let visible = true
    let ratio = devicePixelRatio
    let width = canvas.clientWidth
    let height = canvas.clientHeight
    function draw() {
      frame = 0
      if (!visible || document.hidden || !current) return
      paint ??= compose(canvas, layer, current, width, height)
      const moving = current.active && !current.still
      paint?.(moving ? Math.max(0, Math.min(1, current.phase.current)) : 1)
      if (moving && paint) frame = requestAnimationFrame(draw)
    }
    function sync() {
      cancelAnimationFrame(frame)
      draw()
    }
    update.current = (next) => {
      if (!current || current.count !== next.count) paint = undefined
      else if (current.flash !== next.flash || current.harbor !== next.harbor) {
        // A score update may create new arrays without changing a revealed sample.
        for (let i = 0; i <= next.count; i++) {
          if (current.flash[i] !== next.flash[i] || current.harbor[i] !== next.harbor[i]) {
            paint = undefined
            break
          }
        }
      }
      current = next
      sync()
    }
    function resize() {
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (w === width && h === height && ratio === devicePixelRatio) return
      width = w
      height = h
      paint = undefined
      ratio = devicePixelRatio
      sync()
    }
    const checkRatio = () => {
      if (ratio !== devicePixelRatio) resize()
    }
    const observer = new ResizeObserver(resize)
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    observer.observe(canvas)
    view.observe(canvas)
    window.addEventListener('resize', checkRatio, { passive: true })
    document.addEventListener('visibilitychange', sync)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      view.disconnect()
      window.removeEventListener('resize', checkRatio)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  useLayoutEffect(
    () => update.current(props),
    [props.flash, props.harbor, props.count, props.phase, props.still, props.active],
  )
  return <canvas ref={surface} aria-hidden="true" />
}
