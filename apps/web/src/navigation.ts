import { useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { routes, type Page } from './state'

type Screen = Page | 'Story' | 'Casebook'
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
  if (!full || quiet.matches || !document.startViewTransition || document.hidden) {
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
    const animate = (node: Element, from: Keyframe, duration: number, delay = 0) => {
      steps.push(
        node.animate([from, { opacity: 1, transform: 'none' }], {
          duration,
          delay,
          easing: curve,
          fill: 'backwards',
        }),
      )
    }
    const main = document.querySelector('.ledger main')
    const outside = (name: Screen) => name === 'Story' || name === 'Casebook'
    if (outside(screen) || outside(before)) {
      // Browsers without snapshot transitions still get an entrance.
      const next = document.querySelector('.ledger, .case-frame, .ms-overlay')
      if (!active && next) animate(next, { opacity: 0, transform: 'translateY(9px)' }, 390)
    } else if (main) {
      const sign = routes.indexOf(screen as Page) > routes.indexOf(before as Page) ? 1 : -1
      const title = main.querySelector('.flow-copy')
      if (title) animate(title, { opacity: 0, transform: `translate3d(${sign * 18}px,5px,0)` }, 390)
      // A transformed chapter can shift the destination of an immediate Explore click.
      const rows = main.querySelectorAll(
        ':scope > :not(.alerts,.hero,.flow-scene,.explorer,.queue-chapter,dialog)',
      )
      rows.forEach((row, i) => {
        animate(
          row,
          {
            opacity: 0.12,
            transform: `perspective(1400px) translate3d(${sign * 12}px,12px,-20px) rotateX(-1.1deg)`,
          },
          440,
          Math.min(i, 3) * 36,
        )
      })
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
