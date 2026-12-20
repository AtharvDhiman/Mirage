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
    const context = field.getContext('2d')
    const flow = context && canvasFlow(context)
    const main = root.querySelector('main')!
    const abort = new AbortController()
    const listen = { passive: true, signal: abort.signal }
    const weights = routes.map((name) => Number(name === page))
    const panels = new Map<HTMLElement, { top: number; height: number; progress: number }>()
    let frame = 0,
      last = 0,
      paintAt = -Infinity,
      shown = scrollY,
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
    // Match the intro's easing on mouse wheels. The page has native scrolling
    // on touch, with keyboard navigation, in dialogs and inside the data table.
    let wheel: { start: number; from: number; to: number; position: number } | null = null
    function interrupt() {
      wheel = null
    }
    function smoothWheel(event: WheelEvent) {
      const target = event.target
      if (
        !event.cancelable ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.shiftKey ||
        event.metaKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        (target instanceof Element &&
          target.closest('dialog,.table-scroll,select,textarea,[data-native-scroll]')) ||
        main.querySelector('dialog[open]')
      )
        return
      // Keep the platform's momentum for fine trackpad gestures. Only
      // interpolate discrete mouse steps, never touch or pinch zoom.
      if (!event.deltaMode && Math.abs(event.deltaY) < 40) {
        interrupt()
        return
      }
      const unit = event.deltaMode === 2 ? innerHeight : event.deltaMode === 1 ? 16 : 1
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight)
      const from = scrollY
      const to = Math.max(0, Math.min(maxScroll, (wheel?.to ?? from) + event.deltaY * unit))
      if (!wheel && from === to) return
      event.preventDefault()
      wheel = { start: performance.now(), from, to, position: from }
      wake()
    }
    if (running && matchMedia('(pointer: fine)').matches)
      root.addEventListener('wheel', smoothWheel, { passive: false, signal: abort.signal })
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
        panels.set(node, { top: 0, height: 0, progress: -1 })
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
              (node.matches('.panel, .history > div') ||
                node.querySelector('.panel') ||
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
      }
      const scale = Math.min(1.4, devicePixelRatio, 1650 / width, 1240 / height)
      field.width = Math.round(width * scale)
      field.height = Math.round(height * scale)
      context?.setTransform(scale, 0, 0, scale, 0, 0)
      paintAt = -Infinity
      dirty = false
    }
    function update(now: number) {
      frame = 0
      if (document.hidden) return
      if (dirty) measure()
      // Do not pull the reader back after a scrollbar jump or native focus scroll.
      if (wheel && Math.abs(scrollY - wheel.position) > 1) interrupt()
      if (wheel) {
        const { from, to, start } = wheel
        const progress = ease((now - start) / 490)
        wheel.position = from + (to - from) * progress
        window.scrollTo(0, wheel.position)
        if (progress === 1) wheel = null
      }
      const t = running && last ? 1 - Math.exp(-Math.min(64, now - last) / 80) : 1
      last = now
      const target = Math.max(0, Math.min(limit, scrollY))
      shown += (target - shown) * t
      if (Math.abs(target - shown) < 0.45 || Math.abs(target - shown) > height * 0.42)
        shown = target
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
          node.style.removeProperty('--travel')
          node.style.removeProperty('--reveal')
          node.style.removeProperty('--exit')
          continue
        }
        const reveal = ease(entry / Math.min(350, height * 0.45, p.height + 160))
        const exit = clamp((shown - p.top) / p.height)
        node.style.setProperty('--travel', travel.toFixed(4))
        node.style.setProperty('--reveal', reveal.toFixed(4))
        node.style.setProperty('--exit', (exit * exit).toFixed(4))
      }
      if (hovered) {
        hovered.style.setProperty('--light-x', x * 100 + '%')
        hovered.style.setProperty('--light-y', y * 100 + '%')
        hovered.style.setProperty('--lean-x', (y - 0.5) * -3.2 + 'deg')
        hovered.style.setProperty('--lean-y', (x - 0.5) * 2.2 + 'deg')
        hovered = null
      }
      // Project the same two bands as the hero. Dolly around them only on
      // scroll, keeping the compositor and CPU idle between gestures.
      if (
        flow &&
        (paintAt === -Infinity ||
          (running && (shown === target || Math.abs(shown - paintAt) > 3) && shown !== paintAt))
      ) {
        paintAt = shown
        const end = running && page !== 'Compare' ? ease((shown - limit + 320) / 320) : 0
        const phase = running ? shown / height : 0
        const blend = weights.map((w, i) => w * (1 - end) + Number(i === 0) * end)
        context!.clearRect(0, 0, width, height)
        const bandHeight = height * (0.93 - 0.53 * end)
        context!.save()
        context!.translate(0, height * (0.19 + 0.39 * end))
        flow(
          width,
          bandHeight,
          1.2 + phase * 4.2,
          0,
          0.7,
          Math.sin(phase * 2),
          Math.cos(phase * 3) * 0.65,
          blend,
        )
        context!.restore()
        field.style.setProperty('--field-bottom', Math.min(height, limit - shown) + 'px')
      }
      if (shown !== target || wheel) wake()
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
    window.addEventListener('keydown', interrupt, listen)
    window.addEventListener('pointerdown', interrupt, listen)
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
