import { useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { routes, type Page } from './state'

type Screen = Page | 'Story' | 'Casebook' | 'Pulse' | 'Lens'
const touch = matchMedia('(pointer: coarse)')
const quiet = matchMedia('(prefers-reduced-motion: reduce)')
const curve = 'cubic-bezier(.19,.8,.23,1)'
let active: ViewTransition | undefined
let sequence = 0

// Reserve a full-frame dissolve for changes of scene. Within the dashboard
// keep the header, live canvas, keyboard focus and controls interactive.
export function switchScene(change: () => void, full = true) {
  const ticket = ++sequence
  active?.skipTransition()
  active = undefined
  // On high-DPI phones the two full-page snapshots can stall the first frame.
  if (!full || touch.matches || quiet.matches || !document.startViewTransition || document.hidden) {
    change()
    return
  }
  const transition = document.startViewTransition(() => {
    if (ticket === sequence) flushSync(change)
  })
  active = transition
  void transition.ready.catch(() => {}) // Interrupted navigation may skip a snapshot.
  void transition.finished.finally(() => {
    if (active === transition) active = undefined
  })
}

export function usePageMotion(screen: Screen) {
  const previous = useRef(screen)
  const initial = useRef(screen)
  const entered = useRef(false)
  const returning = entered.current || initial.current !== 'Story'
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = screen
    if (before === screen) return
    entered.current = true
    window.scrollTo(0, 0)
    if (quiet.matches) return
    const steps: Animation[] = []
    const animate = (node: Element, dx: number, opacity: number, duration: number) => {
      steps.push(
        node.animate(
          [
            { opacity, translate: `${dx}px 0` },
            { opacity: 1, translate: 'none' },
          ],
          { duration, easing: curve },
        ),
      )
    }
    const main = document.querySelector('.ledger main')
    const outside = (name: Screen) => !routes.includes(name as Page)
    if (outside(screen) || outside(before)) {
      // Browsers without snapshot transitions still get an entrance.
      const next = document.querySelector('.ledger, .case-frame, .ms-overlay, [data-experience]')
      if (!active && next) {
        if (main && touch.matches) {
          for (const node of main.querySelectorAll('.flow-copy,.scene-stage,:scope > .controls'))
            animate(node, 6, 0.5, 215)
        } else animate(next, 0, 0.25, 260)
      }
    } else if (main) {
      const sign = routes.indexOf(screen as Page) > routes.indexOf(before as Page) ? 1 : -1
      // Animate the visible columns together. Keep panel transforms and the
      // vertical coordinates used for sticky scenes and chart input intact.
      const title = main.querySelector('.flow-copy')
      if (title) animate(title, sign * 12, 0.08, 250)
      // A mobile content column can be several screens tall and starts below the model.
      const visible = touch.matches
        ? '.scene-stage, :scope > .controls'
        : '.scene-stage, .scene-copy, :scope > .controls'
      for (const column of main.querySelectorAll(visible)) {
        animate(column, sign * 7, 0.38, 280)
      }
    }
    const cancel = () => steps.forEach((step) => step.cancel())
    quiet.addEventListener('change', cancel)
    return () => {
      quiet.removeEventListener('change', cancel)
      cancel()
    }
  }, [screen])
  return returning
}

// Track the active link even when font loading or compact breakpoints shift it.
export function useNavMarker(page: Page, visible: boolean) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const nav = ref.current
    if (!visible || !nav) return
    const link = nav.querySelector<HTMLElement>('[aria-current="page"]')!
    const mark = nav.querySelector<HTMLElement>('.nav-line')!
    function align() {
      const left = link.getBoundingClientRect().left - nav!.getBoundingClientRect().left
      mark.style.transform = `translateX(${left}px) scaleX(${link.getBoundingClientRect().width})`
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(nav)
    nav.querySelectorAll('a').forEach((a) => observer.observe(a))
    return () => observer.disconnect()
  }, [page, visible])
  return ref
}
