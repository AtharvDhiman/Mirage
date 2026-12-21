import { memo, useEffect, useRef } from 'react'

// Project a stack of glass elements onto a common optical axis. Animate on
// scroll and pointer changes only. A stationary page spends no frames here.
export const Optics = memo(function Optics() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0,
      targetX = 0,
      targetY = 0,
      x = 0,
      y = 0,
      scroll = 0,
      opened = reduce.matches ? 1 : 0
    const draw = () => {
      frame = 0
      const still = reduce.matches
      opened = still ? 1 : opened + (1 - opened) * 0.095
      if (opened > 0.999) opened = 1
      const dest = still ? 0 : Math.min(scrollY / 330, 1)
      x = still ? 0 : x + (targetX - x) * 0.14
      y = still ? 0 : y + (targetY - y) * 0.14
      scroll = still ? 0 : scroll + (dest - scroll) * 0.16
      const c = ctx
      c.setTransform(canvas.width / 500, 0, 0, canvas.height / 210, 0, 0)
      c.clearRect(0, 0, 500, 210)
      const axis = -0.16 + y * 0.085 + 0.16 * scroll
      const spread = 0.45 + 0.55 * opened - 0.27 * scroll
      const cos = 0.52 + 0.1 * x + 0.14 * scroll
      const tau = 2 * Math.PI
      const line = (x1: number, y1: number, x2: number, y2: number, color: string, width = 1) => {
        c.beginPath()
        c.moveTo(x1, y1)
        c.lineTo(x2, y2)
        c.strokeStyle = color
        c.lineWidth = width
        c.stroke()
      }
      c.save()
      c.translate(251, 105)
      c.rotate(axis)
      for (let j = -44; j <= 44; j++) {
        line(j * 5, -2, j * 5, j % 5 === 0 ? 5 : 1, '#fff3', 0.6)
      }
      for (let i = -10; i <= 10; i++) {
        const p = i * 5.6
        line(-244, p, -122 * spread, p, '#f8bc8c43', 0.7)
        line(-122 * spread, p, 118 * spread, 0, '#ffc79670', 0.65)
        line(118 * spread, 0, 235, -p * 0.54, '#c3e6ff5c', 0.75)
      }
      line(-245, 0, 245, 0, '#fbdabbbe', 0.85)
      for (const [j, offset] of [-126, -76, -59, 2, 59, 72, 125].entries()) {
        const r = [71, 81, 81, 68, 82, 82, 69][j]
        const warm = j <= 2
        c.save()
        c.translate(offset * spread, 0)
        c.scale(cos, 1)
        const disk = (radius: number) => {
          c.beginPath()
          c.arc(0, 0, radius, 0, tau)
        }
        const grad = c.createRadialGradient(-r * 0.38, -r * 0.46, 2, 0, 0, r)
        grad.addColorStop(0, warm ? '#ffe1b95c' : '#c5f0ff68')
        grad.addColorStop(0.38, warm ? '#ec995925' : '#85c4fa21')
        grad.addColorStop(0.8, '#11151c81')
        grad.addColorStop(0.94, warm ? '#eeb38255' : '#8fc9f060')
        grad.addColorStop(1, '#17191d90')
        disk(r)
        c.fillStyle = grad
        c.fill()
        const metal = c.createLinearGradient(-r, -r, r, r)
        ;[
          warm ? '#efad70' : '#bde0f4',
          '#ffffff',
          '#767379',
          '#27272e',
          warm ? '#ffc592' : '#d1edff',
          '#9e9996',
        ].forEach((v, i) => metal.addColorStop(i / 5, v))
        for (const d of [0, 3, 7, r * 0.55]) {
          disk(r - d)
          c.strokeStyle = metal
          c.globalAlpha = d === 0 ? 1 : d === 3 ? 0.72 : 0.32
          c.lineWidth = d === 0 ? 1.9 : 0.95
          c.stroke()
        }
        c.globalAlpha = 0.78
        if (j === 2 || j === 5 || j === 6)
          for (let t = 0; t < 96; t++) {
            const a = (t * tau) / 96 + x * 0.3 + scroll
            const k = t % 8 === 0 ? 10 : 5
            line(
              (r + 1) * Math.cos(a),
              (r + 1) * Math.sin(a),
              (r + k) * Math.cos(a),
              (r + k) * Math.sin(a),
              warm ? '#f8bf8eaa' : '#bbdfffaa',
              t % 8 === 0 ? 1.6 : 0.8,
            )
          }
        c.restore()
      }
      c.restore()
      if (
        !still &&
        (opened < 1 ||
          Math.abs(x - targetX) + Math.abs(y - targetY) + Math.abs(dest - scroll) > 0.006)
      )
        frame = requestAnimationFrame(draw)
    }
    const update = () => {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    const resize = () => {
      const ratio = Math.min(2, devicePixelRatio)
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio))
      update()
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || reduce.matches || scrollY > 400) return
      targetX = (2 * e.clientX) / innerWidth - 1
      targetY = (2 * e.clientY) / innerHeight - 1
      update()
    }
    const onScroll = () => {
      if (scrollY < 420 || scroll < 0.99) update()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    reduce.addEventListener('change', update)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('scroll', onScroll)
      reduce.removeEventListener('change', update)
    }
  }, [])
  return <canvas ref={ref} className="ml-optics" aria-hidden="true" />
})
