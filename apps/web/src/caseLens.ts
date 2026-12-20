type Point = [number, number]
type LensOptions = {
  still: boolean
  stacked: boolean
  active: () => boolean
  focus: Point
  inspect: (x: number) => void
}

const radians = Math.PI / 180
const scale = 1
const perspective = 1780
const cosZ = Math.cos(-5.5 * radians)
const sinZ = Math.sin(-5.5 * radians)
const lensDepth = 25

// Match the book's CSS transform, applied right to left about the page centre.
function projection(tiltX: number, tiltY: number) {
  const rx = (14 + tiltX) * radians
  const ry = (14 + tiltY) * radians
  const cosX = Math.cos(rx),
    sinX = Math.sin(rx)
  const cosY = Math.cos(ry),
    sinY = Math.sin(ry)
  return (u: number, v: number, z: number): Point => {
    const x = (u - 450) * scale
    const y = (v - 302.5) * scale
    const x1 = x * cosY + z * scale * sinY
    const z1 = z * scale * cosY - x * sinY
    const y1 = y * cosX - z1 * sinX
    const depth = y * sinX + z1 * cosX
    const k = perspective / (perspective - depth)
    return [510 + (x1 * cosZ - y1 * sinZ) * k, 350 + (x1 * sinZ + y1 * cosZ) * k]
  }
}

// Invert the perspective at a fixed height, estimating both Jacobian columns
// with a one-pixel step. A projection is shared by all iterations of a solve.
function unproject(project: ReturnType<typeof projection>, x: number, y: number, z: number): Point {
  let u = 450,
    v = 302.5
  for (let i = 0; i < 12; i++) {
    const [px, py] = project(u, v, z)
    const dx = x - px,
      dy = y - py
    if (Math.abs(dx) + Math.abs(dy) < 1e-7) break
    const [ux, uy] = project(u + 1, v, z)
    const [vx, vy] = project(u, v + 1, z)
    const a = ux - px,
      b = vx - px,
      c = uy - py,
      d = vy - py
    const det = a * d - b * c
    u += (d * dx - b * dy) / det
    v += (a * dy - c * dx) / det
  }
  return [u, v]
}

const neutral = projection(0, 0)

function spring(initial: number, stiffness: number, damping: number) {
  return {
    value: initial,
    target: initial,
    velocity: 0,
    step(dt: number) {
      // Integrate elapsed time in stable steps even if an expensive render
      // delayed this frame. Dropping that time makes the return feel sluggish.
      const steps = Math.max(1, Math.ceil(dt * 60))
      const step = dt / steps
      for (let i = 0; i < steps; i++) {
        const force = (this.target - this.value) * stiffness - this.velocity * damping
        this.velocity += force * step
        this.value += this.velocity * step
      }
      if (Math.abs(this.target - this.value) < 0.0001 && Math.abs(this.velocity) < 0.001) {
        this.value = this.target
        this.velocity = 0
      }
    },
  }
}

export function attachLens(
  stage: HTMLElement,
  book: HTMLElement,
  lens: HTMLElement,
  options: LensOptions,
): () => void {
  const [restU, restV] = unproject(neutral, ...neutral(...options.focus, 0), lensDepth)
  const ink = lens.querySelector<HTMLElement>('.lens-ink')!
  const rx = spring(0, 78, 16),
    ry = spring(0, 78, 16)
  const u = spring(restU, 260, 29),
    v = spring(restV, 260, 29)
  const angle = spring(-23, 80, 16)
  const springs = [rx, ry, u, v, angle]
  const events = new AbortController()
  let pointer: { x: number; y: number; aim: boolean; touch: boolean } | undefined
  let touchId: number | undefined
  let touchBounds: DOMRect | undefined
  let frame = 0,
    last = 0,
    retry = 0
  let aiming = false,
    returnAt = 0

  function paint() {
    const project = rx.value || ry.value ? projection(rx.value, ry.value) : neutral
    const [x, y] = unproject(project, ...project(u.value, v.value, lensDepth), 0)
    if (!options.stacked) {
      book.style.setProperty('--rx', rx.value + 'deg')
      book.style.setProperty('--ry', ry.value + 'deg')
    }
    lens.style.setProperty('--u', String(u.value))
    lens.style.setProperty('--v', String(v.value))
    lens.style.setProperty('--r', angle.value + 'deg')
    // Keep the enlarged plate centered under the lens without moving layout.
    ink.style.transform = 'scale(1.44) translate3d(' + -x + 'px,' + -y + 'px,0)'
    options.inspect(x)
  }

  function aim(now: number) {
    if (pointer?.aim) {
      // Measure the unrotated stage, including any desktop or stacked scale.
      const rect = touchBounds ?? stage.getBoundingClientRect()
      if (pointer.touch && options.stacked) touchBounds = rect
      if (rect.width && rect.height) {
        const x = ((pointer.x - rect.left) * 1020) / rect.width
        const y = ((pointer.y - rect.top) * 700) / rect.height
        const project = rx.value || ry.value ? projection(rx.value, ry.value) : neutral
        const [a, b] = unproject(project, x, y, lensDepth)
        if (a >= 8 && a <= 892 && b >= 8 && b <= 597) {
          u.target = a
          v.target = b
          angle.target = -23 + (a - 450) / 45
          aiming = true
          returnAt = 0
          return
        }
      }
    }
    if (aiming) {
      aiming = false
      returnAt = now + 700
    }
    if (returnAt && now >= returnAt) {
      returnAt = 0
      u.target = restU
      v.target = restV
      angle.target = -23
    }
  }

  function wake() {
    if (!frame && !retry && !document.hidden) frame = requestAnimationFrame(tick)
  }

  function tick(now: number) {
    frame = 0
    if (!options.active()) {
      // A pointer may already be over the pages when the intro finishes.
      last = 0
      retry = window.setTimeout(() => {
        retry = 0
        wake()
      }, 100)
      return
    }
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 1 / 60
    const tilt = pointer && !pointer.touch && !options.stacked ? pointer : undefined
    rx.target = tilt ? -(tilt.y / window.innerHeight - 0.5) * 9 : 0
    ry.target = tilt ? (tilt.x / window.innerWidth - 0.5) * 11 : 0
    rx.step(dt)
    ry.step(dt)
    const due = returnAt
    aim(now)
    // Only the portion of a delayed frame after the hold belongs to the return.
    const lensTime = due && now >= due && !aiming ? Math.min(dt, (now - due) / 1000) : dt
    u.step(lensTime)
    v.step(lensTime)
    angle.step(lensTime)
    paint()
    // Once settled, only new input or a layout change needs another frame.
    const moving = springs.some((s) => s.value !== s.target || s.velocity !== 0)
    last = moving || returnAt ? now : 0
    if (moving || (returnAt && !options.stacked)) wake()
    else if (returnAt) {
      // The glass holds still for 700 ms. Sleep until the return is due,
      // unless the user picks it up again in the meantime.
      retry = window.setTimeout(
        () => {
          retry = 0
          wake()
        },
        Math.max(0, returnAt - now),
      )
    }
  }

  function move(event: PointerEvent) {
    const touch = event.pointerType === 'touch'
    const target = event.target
    const overPages =
      target instanceof Element &&
      stage.contains(target) &&
      !target.closest('button, a, input, select, textarea, [role="button"]')
    if (touch) {
      if (event.type === 'pointerdown' && overPages && touchId === undefined)
        touchId = event.pointerId
      if (touchId !== event.pointerId) return
    } else if (touchId !== undefined) return
    if (retry && returnAt && overPages) {
      clearTimeout(retry)
      retry = 0
      last = 0
    }
    pointer = { x: event.clientX, y: event.clientY, aim: overPages, touch }
    // A short tap can begin and end between two animation frames.
    if (touch && event.type === 'pointerdown' && options.active()) aim(performance.now())
    wake()
  }

  function leave() {
    if (!pointer) return
    pointer = undefined
    touchBounds = undefined
    touchId = undefined
    wake()
  }

  function end(event: PointerEvent) {
    if (event.pointerId === touchId || (touchId === undefined && event.type === 'pointercancel'))
      leave()
  }

  function visibility() {
    if (document.hidden) {
      cancelAnimationFrame(frame)
      window.clearTimeout(retry)
      frame = last = retry = 0
    }
    leave()
    if (!document.hidden) wake()
  }

  function reposition() {
    touchBounds = undefined
    if (pointer?.aim || (pointer && !options.stacked)) wake()
  }

  paint()
  if (!options.still) {
    const passive = { signal: events.signal, passive: true }
    window.addEventListener('pointermove', move, passive)
    window.addEventListener('pointerdown', move, passive)
    window.addEventListener('pointerup', end, passive)
    window.addEventListener('pointercancel', end, passive)
    window.addEventListener(
      'pointerout',
      (event) => {
        if (!event.relatedTarget && touchId === undefined) leave()
      },
      passive,
    )
    window.addEventListener('blur', leave, passive)
    window.addEventListener('resize', reposition, passive)
    window.addEventListener('scroll', reposition, passive)
    document.addEventListener('visibilitychange', visibility, passive)
  }
  return () => {
    events.abort()
    cancelAnimationFrame(frame)
    window.clearTimeout(retry)
    for (const key of ['--rx', '--ry']) book.style.removeProperty(key)
    for (const key of ['--u', '--v', '--r']) lens.style.removeProperty(key)
    ink.style.removeProperty('transform')
  }
}
