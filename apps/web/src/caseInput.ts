import { useCallback, useLayoutEffect, useRef } from 'react'

type Step = 1 | -1
type CaseInput = {
  stacked: boolean
  still: boolean
  index: number
  locked: boolean
  onTurn: (index: number) => void
}

// Only debounce sustained wheel gestures. Buttons and keyboard input may
// advance as soon as the previous leaf has landed.
const wheelInterval = 900
const fields =
  'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'
const noSwipe =
  fields + ',.case-stage,button,a,label,summary,[role="button"],[role="link"],[role="slider"]'

function modified(event: KeyboardEvent | WheelEvent | TouchEvent) {
  return event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey
}

function editing(event: KeyboardEvent | WheelEvent) {
  return event.target instanceof Element && event.target.closest(fields)
}

/** All controls and gestures use the same single pending direction. */
export function useCaseInput({
  stacked,
  still,
  index,
  locked,
  onTurn,
}: CaseInput): (step: Step) => void {
  const current = useRef({ index, locked, still, onTurn })
  const pending = useRef<Step | null>(null)
  const lastStep = useRef(-Infinity)

  const drain = useCallback(() => {
    const state = current.current
    if (pending.current === null || state.locked) return
    const target = state.index + pending.current
    if (target < 0 || target > 2) {
      pending.current = null
      return
    }
    pending.current = null
    lastStep.current = performance.now()
    // Multiple inputs can arrive before the next React commit.
    state.index = target
    state.locked = !state.still
    state.onTurn(target)
  }, [])

  const request = useCallback(
    (step: Step) => {
      const target = current.current.index + step
      if ((step !== 1 && step !== -1) || target < 0 || target > 2) return
      pending.current = step
      drain()
    },
    [drain],
  )

  useLayoutEffect(() => {
    current.current = { index, locked, still, onTurn }
    // Unlocking is an explicit wake-up, so no polling during an intro or turn.
    drain()
  }, [index, locked, still, onTurn, drain])

  useLayoutEffect(() => {
    let swipe: { id: number; x: number; y: number } | null = null
    const room = document.querySelector<HTMLElement>('.case-room')
    function touchStart(event: TouchEvent) {
      swipe = null
      if (modified(event) || event.touches.length !== 1) return
      const target = event.target
      if (!(target instanceof Element) || !target.closest('.case-room') || target.closest(noSwipe))
        return
      const touch = event.touches[0]
      swipe = { id: touch.identifier, x: touch.clientX, y: touch.clientY }
    }
    function cancelSwipe() {
      swipe = null
    }
    function horizontalTurn(touch: Touch) {
      if (!swipe || touch.identifier !== swipe.id) return false
      const dx = Math.abs(touch.clientX - swipe.x)
      return dx > 50 && dx > Math.abs(touch.clientY - swipe.y) * 1.4
    }
    function touchMove(event: TouchEvent) {
      // Chromium can consume the next tap to stop a fling. Claim only a
      // recognized horizontal page turn. Leave vertical scroll and zoom native.
      if (
        event.cancelable &&
        !modified(event) &&
        event.touches.length === 1 &&
        horizontalTurn(event.touches[0])
      )
        event.preventDefault()
    }
    function touchEnd(event: TouchEvent) {
      const start = swipe
      const touch = event.changedTouches[0]
      const turn = touch && horizontalTurn(touch)
      swipe = null
      if (!start || !turn || modified(event) || event.touches.length !== 0) return
      request(touch.clientX < start.x ? 1 : -1)
    }
    function keyDown(event: KeyboardEvent) {
      if (modified(event) || event.isComposing || editing(event)) return
      const key = event.key.toLowerCase()
      const next = key === 'arrowright' || key === 'e' || key === 'pagedown'
      if (!next && !['arrowleft', 'q', 'b', 'pageup'].includes(key)) return
      event.preventDefault()
      request(next ? 1 : -1)
    }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('touchstart', touchStart, { passive: true })
    room?.addEventListener('touchmove', touchMove, { passive: false })
    window.addEventListener('touchend', touchEnd, { passive: true })
    window.addEventListener('touchcancel', cancelSwipe, { passive: true })
    return () => {
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('touchstart', touchStart)
      room?.removeEventListener('touchmove', touchMove)
      window.removeEventListener('touchend', touchEnd)
      window.removeEventListener('touchcancel', cancelSwipe)
      pending.current = null
    }
  }, [request])

  useLayoutEffect(() => {
    if (stacked) return
    const magnitudes: number[] = []
    let previousTime = -Infinity
    let armed = true
    function wheel(event: WheelEvent) {
      if (modified(event) || editing(event)) return
      event.preventDefault()
      const scale = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? window.innerHeight : 1
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      const magnitude = Math.abs(delta) * scale
      if (!magnitude || !Number.isFinite(magnitude)) return
      const now = performance.now()
      if (now - previousTime > 180) {
        magnitudes.length = 0
        armed = true
      }
      previousTime = now
      const recent = magnitudes.slice(-4)
      const average = recent.reduce((sum, x) => sum + x, 0) / Math.max(1, recent.length)
      if (magnitude < recent[recent.length - 1] * 0.97) armed = true
      const impulse = armed && (!recent.length || magnitude > 1.35 * average + 2)
      const sustained =
        recent.length >= 2 &&
        magnitude >= 8 &&
        magnitude >= 0.98 * average &&
        now - lastStep.current >= wheelInterval
      magnitudes.push(magnitude)
      if (magnitudes.length > 8) magnitudes.shift()
      if (impulse || sustained) {
        if (impulse) armed = false
        request(delta > 0 ? 1 : -1)
      }
    }
    window.addEventListener('wheel', wheel, { passive: false })
    return () => window.removeEventListener('wheel', wheel)
  }, [stacked, request])

  return request
}
