import { useLayoutEffect, useRef } from 'react'
import { canvasFlow } from './flow'
import { routes, type Page } from './state'

const clamp = (t: number) => Math.max(0, Math.min(t, 1))
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3

// Use layout coordinates. Measuring a rotating face with getBoundingClientRect
// would feed its own perspective displacement into the next scroll sample.
function position(node: HTMLElement) {
  let top = 0
  for (let el: HTMLElement | null = node; el; el = el.offsetParent as HTMLElement | null)
    top += el.offsetTop
  return top
}

export function useDepth(page: Page | null, running: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ref.current || !page) return
    const root = ref.current
    const field = root.querySelector<HTMLCanvasElement>('.depth-field')!
    const meter = root.querySelector<HTMLElement>('.scroll-line')!
    const coarse = matchMedia('(pointer: coarse)')
    const context = field.getContext('2d')
    const flow = context && canvasFlow(context, 'background')
    const main = root.querySelector('main')!
    const abort = new AbortController()
    const listen = { passive: true, signal: abort.signal }
    const weights = routes.map((name) => Number(name === page))
    const panels = new Map<
      HTMLElement,
      { top: number; height: number; progress: number; details: HTMLElement[] }
    >()
    let frame = 0,
      shown = -1,
      width = 0,
      height = 0,
      limit = 0
    let hovered: HTMLElement | null = null
    let x = 0.5,
      y = 0.5,
      dirty = true
    const wake = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(update)
    }
    // Keep scrolling on the browser compositor for wheel, touch and trackpad.
    // Only the 3D models interpolate their state, after native scrolling.
    const layout = () => {
      dirty = true
      wake()
    }
    const resize = new ResizeObserver(layout)
    resize.observe(root)
    function collect() {
      for (const panel of panels.keys()) {
        if (!main.contains(panel)) {
          resize.unobserve(panel)
          panels.delete(panel)
        }
      }
      for (const node of main.querySelectorAll<HTMLElement>('.panel, .history > div')) {
        if (panels.has(node) || node.closest('dialog')) continue
        panels.set(node, { top: 0, height: 0, progress: -1, details: [] })
        resize.observe(node)
      }
      layout()
    }
    // React can replace a panel in place on a scenario change or file import.
    const observer = new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node instanceof HTMLElement &&
              (node.matches('.panel, .history > div,.profit-chart,.instrument') ||
                node.querySelector('.panel,.instrument,.profit-chart,.fill-dial') ||
                (record.target instanceof Element && record.target.matches('.history'))),
          ),
        )
      )
        collect()
    })
    observer.observe(main, { childList: true, subtree: true })
    function measure() {
      width = document.documentElement.clientWidth
      height = innerHeight
      limit = Math.max(0, root.offsetHeight - height)
      for (const [node, p] of panels) {
        p.top = position(node)
        p.height = node.offsetHeight
        p.progress = -1
        p.details = Array.from(
          node.querySelectorAll<HTMLElement>('.profit-chart,.fill-dial,.instrument'),
        ).filter((el) => el.closest('.panel,.history > div') === node)
      }
      // Rasterize the background threads once for this view. Move the cached
      // layer on scroll instead of rebuilding a screen-sized path every frame.
      const scale = Math.min(1, 1100 / width, 840 / height)
      const w = Math.round(width * scale),
        h = Math.round(height * scale)
      // The address bar moves during scroll. Reuse the same illustration while
      // it slides, and still resize on orientation, keyboard and window changes.
      const toolbar = coarse.matches && field.width===w && Math.abs(field.height - h) < 128
      if (flow && context && (shown<0 || (!toolbar && (field.width!==w || field.height!==h)))) {
        field.width = w
        field.height = h
        context.setTransform(scale, 0, 0, scale, 0, 0)
        context.save()
        context.translate(0, height * 0.19)
        flow(width, height * 0.87, 1.2, 0, 0.7, 0, 0.65, weights)
        context.restore()
      }
      shown = -1
      dirty = false
    }
    function update() {
      frame = 0
      if (document.hidden) return
      if (dirty) measure()
      const yPos = Math.max(0, Math.min(limit, scrollY))
      if (hovered) {
        hovered.style.setProperty('--light-x', x * 100 + '%')
        hovered.style.setProperty('--light-y', y * 100 + '%')
        hovered.style.setProperty('--lean-x', (y - 0.5) * -3.2 + 'deg')
        hovered.style.setProperty('--lean-y', (x - 0.5) * 2.2 + 'deg')
        hovered = null
      }
      if (shown === yPos) return
      shown = yPos
      const progress = limit ? shown / limit : 0
      meter.style.transform = 'scaleX(' + progress + ')'
      for (const [node, p] of panels) {
        const entry = height + shown - p.top
        const travel = clamp(entry / (height + p.height))
        if (p.progress === travel) continue
        p.progress = travel
        const visible = travel > 0 && travel < 1
        node.toggleAttribute('data-in-view', visible)
        if (!running) {
          node.style.removeProperty('--unfold')
          node.style.removeProperty('--exit')
          for (const detail of p.details) {
            detail.style.removeProperty('--travel')
            detail.style.removeProperty('--reveal')
          }
          continue
        }
        const reveal = ease(entry / Math.min(300, height * 0.4, p.height + 130))
        const exit = p.height ? clamp((shown - p.top) / p.height) : 0
        if (node.classList.contains('panel')) {
          node.style.setProperty('--unfold', (1 - reveal).toFixed(3))
          node.style.setProperty('--exit', (exit * exit).toFixed(3))
        }
        // Never cascade scroll values through whole forms or all 200 rank buttons.
        for (const detail of p.details) {
          detail.style.setProperty('--travel', travel.toFixed(3))
          detail.style.setProperty('--reveal', reveal.toFixed(3))
        }
      }
      const end = running && page !== 'Compare' ? ease((shown - limit + 320) / 320) : 0
      const phase = running ? progress : 0
      field.style.transform =
        'translate3d(0,' +
        (end * 17 - phase * 10) +
        '%,0) scale(1.08,' +
        (1.02 - end * 0.4) +
        ') rotate(' +
        (phase * 6 - 3) +
        'deg)'
    }
    function point(e: PointerEvent) {
      if (e.pointerType === 'touch' || e.buttons || !(e.target instanceof Element)) return
      const panel = e.target.closest<HTMLElement>('.panel')
      if (!panel || !panels.has(panel)) return
      const rect = panel.getBoundingClientRect()
      hovered = panel
      x = clamp((e.clientX - rect.left) / rect.width)
      y = clamp((e.clientY - rect.top) / rect.height)
      wake()
    }
    if (running) main.addEventListener('pointermove', point, listen)
    window.addEventListener('scroll', wake, listen)
    window.addEventListener('resize', layout, listen)
    document.addEventListener('visibilitychange', wake, listen)
    collect()
    return () => {
      abort.abort()
      resize.disconnect()
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [page, running])
  return ref
}
