import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import 'lenis/dist/lenis.css'
const ranges = [0.6, 0.82, 1, 0.99]

export type Nav = 0 | 1 | 2 | 3
export function storyScroll(root: HTMLElement, still: boolean) {
  gsap.registerPlugin(ScrollTrigger)
  gsap.ticker.lagSmoothing(0)
  const restore = history.scrollRestoration
  history.scrollRestoration = 'manual'
  window.scrollTo(0, 0)
  const lenis = new Lenis({ duration: 2, easing: (t) => 1 - (1 - t) ** 3, smoothWheel: !still })
  const update = () => ScrollTrigger.update()
  lenis.on('scroll', update)
  const sections = Array.from(root.querySelectorAll<HTMLElement>('.ms-distance'))
  const values = sections.map(() => ({ progress: 0 }))
  const transitions = sections.slice(1).map(() => ({ progress: 0 }))
  const tracks: gsap.core.Timeline[] = []
  function drive(
    progress: { progress: number },
    trigger: HTMLElement,
    start: string,
    end: string,
    endTrigger?: HTMLElement,
  ) {
    const track = gsap
      .timeline({ paused: true })
      .to(progress, { progress: 1, ease: 'none', duration: 1 })
    ScrollTrigger.create({
      animation: track,
      trigger,
      endTrigger,
      start,
      end,
      scrub: still ? true : 1.05,
    })
    tracks.push(track)
  }
  const starts = ['top top', 'top top+=35%', 'top top+=35%', 'top top+=100%']
  const ends = ['bottom top-=35%', 'bottom top-=35%', 'bottom top-=120%', 'bottom bottom']
  sections.forEach((s, i) => {
    drive(values[i], s, starts[i], ends[i])
    if (i < 3)
      drive(
        transitions[i],
        s,
        i === 2 ? 'bottom top+=120%' : 'bottom top+=75%',
        i === 2 ? 'top top-=100%' : 'top top-=75%',
        sections[i + 1],
      )
  })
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
    const position = sections[which].offsetTop + window.innerHeight * offset
    lenis.scrollTo(position, { duration: 1.7, immediate: still })
  }
  function sync() {
    if (locked || menu) lenis.stop()
    else {
      lenis.start()
      if (queued !== null) {
        const pending = queued
        queued = null
        navigate(pending)
      }
    }
  }
  sync()
  ScrollTrigger.refresh()
  return {
    paths,
    stops,
    navigate,
    onMenu(open: boolean) {
      menu = open
      sync()
    },
    resize() {
      lenis.resize()
      ScrollTrigger.refresh()
    },
    advance(now: number, intro: number) {
      if (locked && intro >= 2) {
        locked = false
        sync()
        root.dataset.ready = 'true'
      }
      lenis.raf(now)
      values.forEach((v, i) => {
        stops[i] = v.progress
        paths[i] = v.progress * ranges[i]
      })
      let index = 0
      while (index < 3 && transitions[index].progress >= 1) index++
      return { index, mix: transitions[index]?.progress || 0, lens: transitions[2].progress }
    },
    dispose() {
      tracks.forEach((t) => {
        t.scrollTrigger?.kill()
        t.kill()
      })
      lenis.destroy()
      history.scrollRestoration = restore
      window.scrollTo(0, 0)
    },
  }
}
