import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
const ranges = [0.6, 0.82, 1, 0.99]

export type Nav = 0 | 1 | 2 | 3
export function storyScroll(root: HTMLElement, still: boolean) {
  const restore = history.scrollRestoration
  history.scrollRestoration = 'manual'
  window.scrollTo(0, 0)
  // Lenis 1.1 registers non-passive touch listeners even with syncTouch off.
  // Leave the entire gesture, including momentum, to the browser on touch screens.
  const touch = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches
  const lenis = touch || still ? null : new Lenis({ lerp: 0.22, autoResize: false })
  const sections = Array.from(root.querySelectorAll<HTMLElement>('.ms-distance'))
  const starts = [0, 0.35, 0.35, 1]
  const ends = [0.35, 0.35, 1.2, -1]
  function measure(vh: number) {
    return sections.map(({ offsetTop, offsetHeight }, i) => {
      const bottom = offsetTop + offsetHeight
      const start = offsetTop - vh * starts[i]
      const end = bottom + vh * ends[i]
      return {
        start,
        span: end - start,
        wipe: bottom - vh * (i === 2 ? 1.2 : 0.75),
        duration: vh * (i === 2 ? 2.2 : 1.5),
      }
    })
  }
  let height = innerHeight
  let chapters = measure(height)
  const clamp = (p: number) => Math.max(0, Math.min(1, p))
  const transitions = [0, 0, 0]
  let menu = false,
    locked = true
  let queued: Nav | null = null
  const paths = [0, 0, 0, 0]
  const stops = [0, 0, 0, 0]
  function navigate(which: Nav) {
    if (locked || menu) {
      queued = which
      return
    }
    // The second title reaches full opacity just after the circular wipe,
    // at camera marker .0818. Land there so all chapter actions are usable.
    const offset = [0, 0.55, 1.95, 5.93][which]
    const position = sections[which].offsetTop + height * offset
    if (!lenis) {
      window.scrollTo({ top: position, behavior: still ? 'instant' : 'smooth' })
      return
    }
    lenis.scrollTo(position, {
      duration: 0.72,
      easing: (t) => 1 - (1 - t) ** 3,
    })
  }
  function sync() {
    if (!lenis) root.toggleAttribute('data-scroll-locked', locked || menu)
    if (locked || menu) lenis?.stop()
    else {
      lenis?.start()
      if (queued !== null) {
        const pending = queued
        queued = null
        navigate(pending)
      }
    }
  }
  sync()
  return {
    paths,
    stops,
    navigate,
    get menuOpen() {
      return menu
    },
    onMenu(open: boolean) {
      menu = open
      sync()
    },
    resize(viewHeight: number) {
      lenis?.resize()
      height = viewHeight
      chapters = measure(height)
    },
    advance(now: number, intro: number) {
      if (locked && intro >= 2) {
        locked = false
        sync()
        root.dataset.ready = 'true'
      }
      lenis?.raf(now)
      const y = window.scrollY
      let index = 0
      for (let i = 0; i < chapters.length; i++) {
        const { start, span, wipe, duration } = chapters[i]
        stops[i] = clamp((y - start) / span)
        paths[i] = stops[i] * ranges[i]
        if (i < transitions.length) {
          transitions[i] = clamp((y - wipe) / duration)
          if (transitions[i] === 1) index++
        }
      }
      return { index, mix: transitions[index] || 0, lens: transitions[2] }
    },
    dispose() {
      lenis?.destroy()
      root.removeAttribute('data-scroll-locked')
      history.scrollRestoration = restore
      window.scrollTo(0, 0)
    },
  }
}
