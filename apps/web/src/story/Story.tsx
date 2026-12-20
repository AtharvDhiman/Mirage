import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { gsap } from 'gsap'
import { Vector2 } from 'three'
import { Overlay, type OverlayHandle } from './Overlay'
import { storyScroll } from './scroll'
import { createWorld, type State, type Visual } from './renderer'
import { canvasStory } from './canvasStory'
import './story.css'

const expo = gsap.parseEase('expo.out')
const clamp = (n: number) => Math.min(1, Math.max(0, n))
function magnify(t: number, s: State, diameter: number) {
  const corner = Math.hypot(
    Math.max(s.origin.x, 1 - s.origin.x),
    Math.max(s.origin.y, 1 - s.origin.y),
  )
  const radius = ((diameter * 0.5) / s.height + 0.045) / (corner * Math.max(1, s.width / s.height))
  const stop = Math.min(s.width > s.height ? 0.39 : (s.width / s.height) * 0.435, radius)
  if (t < 0.33) return stop * Math.sin(((t / 0.33) * Math.PI) / 2)
  if (t < 0.5) return stop
  return 1 - (1 - stop) * Math.cos((t - 0.5) * Math.PI)
}

function run(
  root: HTMLElement,
  stage: HTMLDivElement,
  overlay: OverlayHandle,
  still: boolean,
  returning: boolean,
) {
  function newCanvas() {
    const el = document.createElement('canvas')
    el.className = 'ms-stage'
    el.setAttribute(
      'aria-label',
      'Mirage replay of two trading signals and the orders that follow them',
    )
    stage.replaceChildren(el)
    return el
  }
  const canvas = newCanvas()
  let recovery: number | undefined
  const scroll = storyScroll(root, still)
  const session = new AbortController()
  const listen = { passive: true, signal: session.signal }
  const coarse = matchMedia('(pointer: coarse)')
  let visual: Visual | undefined
  let readyAt = Infinity,
    previous = performance.now(),
    previousBook = 0,
    lastFrame = -Infinity
  let drag = 0,
    down = -1,
    draggingTouch = false,
    mouseX = 0,
    mouseY = 0,
    seen = false,
    dirty = true,
    checkSize = false,
    pixelRatio = 0,
    lensSize = 0,
    contextLost = false
  const aim = new Vector2(),
    last = [-1, -1, -1, -1]
  const state: State = {
    width: innerWidth,
    height: innerHeight,
    time: 0,
    dt: 0,
    stops: scroll.stops,
    paths: scroll.paths,
    index: 0,
    progress: 0,
    introZ: 3,
    parallax: !coarse.matches && !still,
    bookAngle: 0,
    pointer: new Vector2(),
    lag: new Vector2(),
    origin: new Vector2(0.25, 0.22),
  }
  const meter = { value: 0 }
  const fill = gsap.to(meter, {
    value: 1,
    duration: still || returning ? 0 : 0.24,
    ease: 'power2.out',
    onUpdate: () => overlay.setLoad(meter.value),
  })
  function reshape(force = true) {
    // The stage and chapter distances use 100vh. The mobile toolbar can
    // change innerHeight many times without changing that layout at all.
    checkSize = false
    const surface = stage.firstElementChild as HTMLCanvasElement
    const width = surface.clientWidth || innerWidth
    const height = surface.clientHeight || innerHeight
    state.parallax = !coarse.matches && !still
    if (
      !force &&
      width === state.width &&
      height === state.height &&
      pixelRatio === devicePixelRatio
    )
      return
    state.width = width
    state.height = height
    pixelRatio = devicePixelRatio
    lensSize = root.querySelector<HTMLElement>('.ms-lens')?.offsetWidth ?? 360
    visual?.resize(state.width, state.height)
    scroll.resize(height)
    dirty = true
  }
  function fallback() {
    // A canvas that acquired WebGL cannot switch to a 2D context. Keep the current
    // timeline, camera, sound and focus when exchanging only the drawing surface.
    const surface = newCanvas()
    visual?.dispose()
    visual = canvasStory(surface)
    surface.dataset.renderer = 'canvas'
    contextLost = false
    reshape()
  }
  function install() {
    if (session.signal.aborted) return
    try {
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        failIfMajorPerformanceCaveat: !still,
        powerPreference: 'high-performance',
      })
      if (gl) visual = createWorld(canvas, gl, still)
      if (visual) {
        canvas.dataset.renderer = 'webgl2'
        reshape()
      } else fallback()
    } catch {
      fallback()
    }
    readyAt = performance.now()
  }
  void document.fonts.load('500 16px "Exo 2"').then(install, install)
  function reset() {
    seen = false
    aim.set(0, 0)
    down = -1
  }
  function move(e: PointerEvent) {
    if (scroll.menuOpen) return
    const { clientX: x, clientY: y } = e
    if (e.pointerType === 'touch') {
      if (!e.isPrimary || down !== e.pointerId) return
      // Native vertical swipes emit pointermove before pointercancel. Only a
      // deliberate sideways drag should start the fluid passes and spin the book.
      if (!draggingTouch) {
        if (Math.abs(x - mouseX) <= Math.max(4, Math.abs(y - mouseY))) return
        draggingTouch = true
      }
    }
    const u = x / state.width,
      v = 1 - y / state.height
    if (e.pointerType !== 'touch') aim.set(2 * u - 1, 2 * v - 1)
    if (seen) {
      if (!still) visual?.splat(u, v, (x - mouseX) / state.width, (mouseY - y) / state.height)
      if (down === e.pointerId && root.dataset.view === '2') {
        if (still) {
          state.bookAngle += (x - mouseX) * 0.005
          dirty = true
        } else drag += (x - mouseX) * 0.00056
      }
    }
    seen = true
    mouseX = x
    mouseY = y
  }
  window.addEventListener(
    'resize',
    () => {
      checkSize = true
    },
    listen,
  )
  window.addEventListener('pointermove', move, listen)
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.isPrimary) return
      down = e.pointerId
      draggingTouch = false
      mouseX = e.clientX
      mouseY = e.clientY
      seen = true
    },
    listen,
  )
  window.addEventListener(
    'pointerup',
    () => {
      down = -1
    },
    listen,
  )
  window.addEventListener('pointercancel', reset, listen)
  window.addEventListener(
    'pointerout',
    (e) => {
      if (!e.relatedTarget) reset()
    },
    listen,
  )
  window.addEventListener('blur', reset, listen)
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault()
      if (!canvas.isConnected) return
      contextLost = true
      window.clearTimeout(recovery)
      recovery = window.setTimeout(fallback, 2500)
    },
    { signal: session.signal },
  )
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      if (!canvas.isConnected) return
      window.clearTimeout(recovery)
      contextLost = false
      reshape()
    },
    listen,
  )
  function tick() {
    const now = performance.now()
    if (!visual || document.hidden || contextLost) return
    if (checkSize) reshape(false)
    const intro = still || returning ? 6 : Math.min(5, (now - readyAt) * 0.0026 - 0.2)
    const { index, mix, lens } = scroll.advance(now, intro)
    if (scroll.menuOpen && !dirty) return
    overlay.frame(state, lens, intro)
    state.index = index
    state.progress = index === 2 ? magnify(mix, state, lensSize) : mix
    // The outgoing scene still contributes corners during the soft circle wipe.
    // Give pointer input to the order book once it covers the center of the screen.
    const label = String(index + (state.progress >= 0.5 ? 2 : 1))
    if (root.dataset.view !== label) root.dataset.view = label
    if (!dirty) {
      const moving = last.some((p, i) => p !== state.paths[i])
      if ((still && !moving) || intro < -0.06) return
      // During a 90/120 Hz swipe draw the camera on the same frame as its text.
      if (now - lastFrame < 12 && !(coarse.matches && (moving || down !== -1))) return
    }
    state.paths.forEach((p, i) => {
      last[i] = p
    })
    lastFrame = now
    state.dt = still ? 0 : Math.min(0.1, (now - previous) / 1000)
    previous = now
    state.time = still ? 0 : (now - readyAt) / 1000
    state.introZ = 3 * (1 - expo(clamp(intro / 3)))
    if (state.parallax) {
      state.pointer.lerp(aim, Math.min(1, (0.032 * state.dt) / 0.016))
      state.lag.lerp(aim, Math.min(1, (0.025 * state.dt) / 0.016))
    }
    const delta = Math.abs(state.paths[1] - previousBook)
    previousBook = state.paths[1]
    const damping = 0.92 ** (state.dt * 60)
    state.bookAngle +=
      (0.0001 * 2 * Math.PI * Math.min(1 + delta * 3000, 13.043) * state.dt) / 0.016 +
      (drag * (1 - damping)) / 0.08
    drag *= damping
    visual.render(state)
    dirty = false
  }
  gsap.ticker.add(tick)
  return {
    scroll,
    dispose() {
      session.abort()
      window.clearTimeout(recovery)
      stage.replaceChildren()
      gsap.ticker.remove(tick)
      fill.kill()
      scroll.dispose()
      visual?.dispose()
      delete root.dataset.ready
    },
  }
}

export function Story({ returning = false }: { returning?: boolean }) {
  const main = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const overlay = useRef<OverlayHandle>(null)
  const runtime = useRef<ReturnType<typeof run> | null>(null)
  const [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useLayoutEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const preference = () => setStill(motion.matches)
    motion.addEventListener('change', preference)
    const instance = run(main.current!, stage.current!, overlay.current!, still, returning)
    runtime.current = instance
    return () => {
      motion.removeEventListener('change', preference)
      instance.dispose()
      runtime.current = null
    }
  }, [still, returning])
  return (
    <main className="mirage-story" ref={main}>
      <div ref={stage} />
      <div className="ms-shade" />
      <Overlay
        ref={overlay}
        onNavigate={(i) => runtime.current?.scroll.navigate(i)}
        onMenu={(open) => runtime.current?.scroll.onMenu(open)}
        still={still}
      />
      {[300, 700, 600, 1000].map((height, i) => (
        <section
          className="ms-distance"
          key={i}
          id={['signal', 'depth', 'crossover', 'orders'][i]}
          aria-hidden="true"
          style={{ '--length': height } as CSSProperties}
        />
      ))}
    </main>
  )
}
