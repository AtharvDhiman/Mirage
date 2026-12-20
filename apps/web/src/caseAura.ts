// The book uses a 1,020 × 700 stage. The canvas extends a quarter-stage
// beyond each edge, leaving room for the filaments to sweep out of view.
const width = 1530
const height = 1050
const tau = 2 * Math.PI
const silver = '#dbe8fa'
const peach = '#f0c6a2'

// The elliptical section stays fixed as the filaments turn. Reuse the same
// strand coordinates at every camera angle and retain all samples.
function section(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const fraction = (2 * i) / (count - 1) - 1
    const offset = Math.sin(fraction * 1.42)
    const depth = Math.sqrt(Math.max(0, 1 - offset * offset)) * 0.27 * (i % 2 ? 1 : -1)
    return { offset, depth }
  })
}
const fullBands = [section(9), section(17)]
const smallBands = [section(6), section(11)]

export function caseAura(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  if (!context) return
  const ctx = context
  const events = new AbortController()
  const passive = { passive: true, signal: events.signal }
  let frame = 0
  let previous = 0
  let time = 0
  let target = -1
  let current = 0
  let turn = 0
  let velocity = 0
  let held = true
  let visible = true
  let compact = false
  let constrained = false
  let slowFrames = 0
  let pitch = 0
  let yaw = 0
  let mouseX = 0
  let mouseY = 0
  let dpr = 0

  function palette(tint: string, bright: string) {
    const gradient = ctx.createLinearGradient(-550, -330, 510, 290)
    gradient.addColorStop(0, tint + '55')
    gradient.addColorStop(0.21, bright)
    gradient.addColorStop(0.38, tint + '55')
    gradient.addColorStop(0.53, tint + '90')
    gradient.addColorStop(0.71, bright)
    gradient.addColorStop(0.88, tint + '55')
    gradient.addColorStop(1, tint + 'cc')
    return { gradient, tint, bright }
  }
  const gold = palette(peach, '#ffdfbe')
  const blue = palette(silver, '#f1f5ff')

  // Sample the space curve once per band. Each filament follows a different
  // position across its rotating elliptical section before projection.
  const points = 192
  const rows = Array.from({ length: points }, (_, i) => {
    const angle = (tau * i) / points
    return {
      angle,
      c: Math.cos(angle),
      s: Math.sin(angle),
      x: 0,
      y: 0,
      z: 0,
      spread: 0,
      roll: 0,
      light: 0,
    }
  })
  function strand(warm: boolean, pulse: number) {
    const { gradient, tint, bright } = warm ? gold : blue
    const band = (compact ? smallBands : fullBands)[warm ? 0 : 1]
    const strands = band.length
    const phase = time * 0.34 + current * 0.92 + (warm ? 2.8 : 0)
    const roll = -0.104 + yaw * 0.025 + Math.sin(phase * 0.52) * 0.041 + pulse * 0.085
    const cr = Math.cos(roll),
      sr = Math.sin(roll)
    const stride = compact ? 2 : 1
    const strength = Math.abs(pulse)
    const contour = warm ? -1 : 1
    const range = compact ? 1.18 : 1
    const baseX = (warm ? 508 : 532) + strength * 22
    const baseY = (warm ? 336 : 354) + strength * 17
    for (let n = 0; n < points; n += stride) {
      const r = rows[n]
      const a = r.angle
      const bend = 39 * Math.sin(3 * a + phase * 0.63) + 18 * Math.cos(2 * a - phase)
      const twist = 2 * a + Math.sin(3 * a - phase * 0.54) * 0.54 + phase
      const fold = Math.cos(twist)
      r.spread = (warm ? 24 : 46) * (0.78 + 0.22 * Math.cos(3 * a + phase)) * (1 + 0.31 * strength)
      r.roll = fold
      r.x = (baseX + bend) * r.c
      r.y = (baseY + bend * 0.75) * r.s + 28 * Math.cos(2 * a + phase * 0.57)
      r.z =
        62 * contour * Math.sin(2 * a + phase * 0.59) +
        62 * r.s +
        yaw * r.x * 0.055 -
        pitch * r.y * 0.06
      r.light = Math.sin(twist)
    }
    ctx.strokeStyle = gradient
    for (let i = 0; i < strands; i++) {
      const { offset, depth } = band[i]
      ctx.beginPath()
      for (let n = 0; n < points; n += stride) {
        const r = rows[n]
        const radial = r.spread * (offset * r.roll - depth * r.light)
        const z = r.z + r.spread * (offset * r.light + depth * r.roll)
        const k = 1780 / (1780 - z)
        const x = r.x + r.c * radial
        const y = r.y + r.s * radial
        ctx.lineTo((x * cr - y * sr) * k, (y * cr + x * sr) * k)
      }
      ctx.closePath()
      const edge = i === 0 || i === strands - 1
      ctx.globalAlpha = (edge ? 0.57 : 0.29) * (warm ? 0.84 : 1) * (1 + strength * 0.31)
      ctx.lineWidth = (edge ? 1.12 : 0.83) * range
      ctx.stroke()
      if (i === Math.floor(strands / 2)) {
        ctx.lineWidth = 13
        ctx.globalAlpha = 0.042
        ctx.stroke()
        ctx.lineWidth = 5
        ctx.globalAlpha = 0.065
        ctx.stroke()
      }
    }
    // Highlights travel along the exact same centerline as the filaments.
    // Interpolating adjacent samples keeps slow movement smooth on phones.
    const markers = warm ? 5 : 8
    for (let i = 0; i < markers; i++) {
      const s = i / markers + current * 0.094 + (warm ? 0.986 - time * 0.025 : 0.91 + time * 0.021)
      const at = (s - Math.floor(s)) * points
      const start = Math.floor(at / stride) * stride
      const r = rows[start],
        next = rows[(start + stride) % points]
      const t = (at - start) / stride
      const x = r.x + (next.x - r.x) * t
      const y = r.y + (next.y - r.y) * t
      const z = r.z + (next.z - r.z) * t
      const k = 1780 / (1780 - z)
      const px = (x * cr - y * sr) * k,
        py = (y * cr + x * sr) * k
      const radius = (i % 3 === 0 ? 2.6 : 1.7) * k * range
      const alpha = 0.7 + 0.22 * Math.cos(time + i)
      const glow = ctx.createRadialGradient(px, py, 0, px, py, radius * 11)
      glow.addColorStop(0, bright)
      glow.addColorStop(0.15, tint + '75')
      glow.addColorStop(0.45, tint + '1f')
      glow.addColorStop(1, tint + '00')
      ctx.fillStyle = glow
      ctx.globalAlpha = alpha * 0.78
      ctx.fillRect(px - radius * 11, py - radius * 11, radius * 22, radius * 22)
      ctx.fillStyle = bright
      ctx.globalAlpha = alpha
      ctx.beginPath()
      ctx.arc(px, py, radius, 0, tau)
      ctx.fill()
    }
  }

  function draw() {
    ctx.clearRect(-width / 2, -height / 2, width, height)
    ctx.globalCompositeOperation = 'lighter'
    strand(true, turn)
    strand(false, turn)
  }
  function stop() {
    cancelAnimationFrame(frame)
    frame = previous = 0
    slowFrames = 0
  }
  function request() {
    if (!frame && !held && visible && !document.hidden) frame = requestAnimationFrame(tick)
  }
  function tick(now: number) {
    frame = 0
    if (!previous || now - previous >= 31) {
      slowFrames = previous && now - previous > 52 ? slowFrames + 1 : 0
      const dt = previous ? Math.min(0.065, (now - previous) / 1000) : 0
      previous = now
      time += dt * (1 + Math.abs(turn) * 2.8)
      const damping = 1 - Math.exp(-dt * 3.7)
      pitch += (mouseY - pitch) * damping
      yaw += (mouseX - yaw) * damping
      current += (target - current) * damping
      // A critically damped spring makes the threads rise, then settle as
      // each plate lands. Integrate analytically for variable frame rates.
      const rate = 6
      const decay = Math.exp(-rate * dt)
      const step = (velocity + rate * turn) * dt
      turn = (turn + step) * decay
      velocity = (velocity - rate * step) * decay
      // Never downsample the phone artwork during a gesture or page turn.
      if (!constrained && slowFrames === 5 && !canvas.closest('.is-stacked')) {
        constrained = true
        resize()
      } else draw()
    }
    request()
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (constrained && canvas.closest('.is-stacked')) constrained = false
    compact = constrained || w < 1000
    const pixelBudget = constrained ? 420000 : 900000
    dpr = devicePixelRatio
    const scale = Math.min(dpr, 1.5, Math.sqrt(pixelBudget / (w * h)))
    if (canvas.width === Math.round(w * scale) && canvas.height === Math.round(h * scale)) return
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    ctx.setTransform(
      canvas.width / width,
      0,
      0,
      canvas.height / height,
      canvas.width / 2,
      canvas.height / 2,
    )
    if (target !== -1 && !document.hidden) draw()
  }
  function pointer(event: PointerEvent) {
    if (held || event.pointerType !== 'mouse') return
    mouseX = (event.clientX / innerWidth) * 2 - 1
    mouseY = (event.clientY / innerHeight) * 2 - 1
  }
  window.addEventListener('pointermove', pointer, passive)
  // Browser chrome can change viewport height continuously during touch
  // scroll. The observer handles actual canvas size changes after layout.
  window.addEventListener(
    'resize',
    () => {
      if (dpr !== devicePixelRatio) resize()
    },
    passive,
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stop()
      else if (held) draw()
      else request()
    },
    passive,
  )
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) request()
    else stop()
  })
  observer.observe(canvas)
  const sizing = new ResizeObserver(resize)
  sizing.observe(canvas)
  resize()
  return {
    update(index: number, paused: boolean) {
      if (target === -1 || (paused && index !== target)) {
        current = index
        turn = velocity = 0
      } else if (index !== target) velocity = Math.sign(index - target) * 14
      target = index
      held = paused
      if (held) stop()
      if (held && !document.hidden) draw()
      request()
    },
    dispose() {
      events.abort()
      sizing.disconnect()
      observer.disconnect()
      stop()
    },
  }
}
