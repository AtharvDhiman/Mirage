import { useLayoutEffect, useRef, type RefObject } from 'react'

type Props = {
  root: RefObject<HTMLElement | null>
  stage: RefObject<HTMLElement | null>
  running: boolean
  stops: number[]
  paint: (progress: number) => void
  initial?: number
}
const clamp = (v: number) => Math.max(0, Math.min(1, v))

// Use the authored layout, not the transformed bounds of a card mid-reveal.
function pageTop(node: HTMLElement) {
  let y = 0
  for (let el: HTMLElement | null = node; el; el = el.offsetParent as HTMLElement | null)
    y += el.offsetTop
  return y
}
function between(x: number, from: number[], to: number[]) {
  let i = 1
  while (i < from.length - 1 && x > from[i]) i++
  const t = clamp((x - from[i - 1]) / (from[i] - from[i - 1]))
  return to[i - 1] + (to[i] - to[i - 1]) * t
}

export function useChapterScroll({ root, stage, running, stops, paint, initial = 0 }: Props) {
  const seek = useRef<(value: number) => void>(() => {})
  const render = useRef(paint)
  useLayoutEffect(() => {
    render.current = paint
  })
  const positions = stops.join(',')
  useLayoutEffect(() => {
    const story = root.current!,
      model = stage.current!
    const anchors = Array.from(story.querySelectorAll<HTMLElement>('[data-scene-step]'))
    const points = positions.split(',').map(Number)
    const compact = matchMedia('(max-width: 900px)')
    const touch = matchMedia('(pointer: coarse)')
    const control = new AbortController()
    const options = { passive: true, signal: control.signal }
    let targets: number[] = []
    let dirty = true,
      visible = false,
      frame = 0,
      previous = 0,
      active = -1,
      manual = initial,
      current = initial
    function measure() {
      dirty = false
      const h = innerHeight
      const height = model.offsetHeight
      const inset = compact.matches ? 0 : Math.max(12, Math.round((h - height) * 0.45))
      const canPin = running && height + inset <= h && (!compact.matches || height < h * 0.62)
      story.toggleAttribute('data-pinned', canPin)
      if(story.style.getPropertyValue('--stage-top')!==inset+'px')story.style.setProperty('--stage-top', inset+'px')
      const cover = canPin && compact.matches ? height : 0
      if(story.style.getPropertyValue('--scene-cover')!==cover+'px')story.style.setProperty('--scene-cover',cover+'px')
      if (!running || points.length < 2 || anchors.length !== points.length) {
        targets = []
        return
      }
      // The active panel crosses the middle of the remaining reading space.
      // On short screens let the scene sweep through with the page.
      const start = pageTop(story)
      const end = start + story.offsetHeight
      const line = (h + cover) * 0.5
      const first = Math.max(0, start - h * 0.45)
      const last = Math.min(
        document.documentElement.scrollHeight - h,
        canPin
          ? Math.max(
              end - h + Math.min(120, h * 0.15),
              end - height - inset - (compact.matches ? (h - height) * 0.42 : 0),
            )
          : start + height * 0.75,
      )
      if (last <= first + points.length) {
        targets = []
        return
      }
      const gap = Math.min(100, ((last - first) / (points.length - 1)) * 0.8)
      targets = [first]
      for (let i = 1; i < anchors.length - 1; i++) {
        const el = anchors[i]
        const align = pageTop(el) + Math.min(h - cover, el.offsetHeight) * 0.5 - line
        targets.push(
          Math.min(last - gap * (points.length - 1 - i), Math.max(targets[i - 1] + gap, align)),
        )
      }
      targets.push(last)
    }
    function wake() {
      if (!frame && visible && !document.hidden) frame = requestAnimationFrame(update)
    }
    function layout() {
      dirty = true
      wake()
    }
    function update(now: number) {
      frame = 0
      if (document.hidden || !visible) return
      const refresh = dirty || !previous
      if (dirty) measure()
      const goal = targets.length ? between(scrollY, targets, points) : manual
      // The browser provides momentum and interpolation for a swipe. Read the
      // same scroll offset as the sticky card instead of chasing a second curve.
      const ease = previous && running && !(touch.matches && targets.length) ? 1 - Math.exp(-Math.min(55, now - previous) / 43) : 1
      previous = now
      if (!refresh && goal === current) return
      current += (goal - current) * ease
      if (Math.abs(goal - current) < 0.001) current = goal
      const index = points.reduce(
        (best, p, i) => (Math.abs(p - current) <= Math.abs(points[best] - current) ? i : best),
        0,
      )
      if (active !== index) {
        anchors[active]?.removeAttribute('data-scene-current')
        anchors[index]?.setAttribute('data-scene-current', '')
        active = index
      }
      render.current(current)
      if (current !== goal) wake()
    }
    seek.current = (value) => {
      manual = clamp(value)
      if (dirty) measure()
      if (targets.length)
        window.scrollTo({ top: between(manual, points, targets), behavior: 'smooth' })
      else wake()
    }
    // A keyboard user can tab into a field that sits behind the mobile scene.
    story.addEventListener(
      'focusin',
      (event) => {
        const field = event.target
        if (
          !(field instanceof HTMLElement) ||
          !field.matches(':focus-visible') ||
          model.contains(field) ||
          !compact.matches ||
          !story.hasAttribute('data-pinned')
        )
          return
        if (field.getBoundingClientRect().top < model.getBoundingClientRect().bottom)
          field.scrollIntoView({ block: 'center', behavior: 'instant' })
      },
      options,
    )
    const resize = new ResizeObserver(layout)
    for (const el of [story, model, document.body, ...anchors]) resize.observe(el)
    const view = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting
        if (!visible) previous = 0
        wake()
      },
      { rootMargin: '120px 0px' },
    )
    measure()
    view.observe(story)
    window.addEventListener('resize', layout, options)
    if (running) window.addEventListener('scroll', wake, options)
    document.addEventListener('visibilitychange', wake, options)
    return () => {
      cancelAnimationFrame(frame)
      control.abort()
      resize.disconnect()
      view.disconnect()
      anchors[active]?.removeAttribute('data-scene-current')
      story.removeAttribute('data-pinned')
    }
  }, [root, stage, running, positions, initial])
  return (progress: number) => seek.current(progress)
}
