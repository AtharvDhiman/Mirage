import type { Replay } from '../../../packages/engine'

const { cos, sin, min, max, PI } = Math
type XY = [number, number]
const alloys = [
  ['#fff3e4', '#e6b789', '#af7954', '#593f33', '#392c28'],
  ['#f1faff', '#aacde5', '#698fb2', '#384f67', '#263341'],
]

// A perspective camera looking down on two 10 × 10 order books. Sort
// rows in camera space and draw only the two side faces facing the viewer.
// The same geometry works without a second WebGL context on mobile.
export function queueField(ctx: CanvasRenderingContext2D, a: Replay, b: Replay) {
  const tiles = Array.from({ length: 100 }, (_, i) => ({
    i,
    x: (i % 10) - 4.5,
    z: Math.floor(i / 10) - 4.5,
    distance: 0,
  }))
  // Reuse the projected corners. Each tile is painted before the next
  // one is projected, so the two faces need just eight points in total.
  const corners = () => Array.from({ length: 4 }, (): XY => [0, 0])
  const upper = corners(),
    lower = corners(),
    sideCorners = corners()
  const point: XY = [0, 0]
  function face(points: XY[], fill: string | CanvasGradient, edge: string, line: number) {
    ctx.beginPath()
    for (const point of points) ctx.lineTo(point[0], point[1])
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = line
    ctx.strokeStyle = edge
    ctx.stroke()
  }
  function ramp(x: number, y: number, dx: number, dy: number, colors: string[]) {
    const gradient = ctx.createLinearGradient(x, y, x + dx, y + dy)
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
    return gradient
  }
  function book(
    r: Replay,
    side: number,
    w: number,
    h: number,
    rank: number,
    phase: number,
    tilt: number,
  ) {
    const colors = alloys[side]
    const turn = (side === 0 ? 1 : -1) * (0.21 + 0.55 * phase) + tilt * 0.09
    const lens = 33
    const inclination = 0.58 + phase * 0.21
    const scale = min(w / 15.6, h / 13.3)
    const line = min(1, scale / 14)
    const cosTurn = cos(turn),
      sinTurn = sin(turn)
    const cosTilt = cos(inclination),
      sinTilt = sin(inclination)
    const camera = (x: number, y: number, z: number, out: XY = point): XY => {
      const across = x * cosTurn - z * sinTurn
      const along = x * sinTurn + z * cosTurn
      const k = (scale * lens) / (lens - along * cosTilt - y * sinTilt)
      out[0] = w / 2 + across * k
      out[1] = h * 0.51 + (along * sinTilt - y * cosTilt) * k
      return out
    }
    const square = (out: XY[], x: number, y: number, z: number, d: number) => {
      camera(x - d, y, z - d, out[0])
      camera(x + d, y, z - d, out[1])
      camera(x + d, y, z + d, out[2])
      camera(x - d, y, z + d, out[3])
      return out
    }
    const sideFace = (
      top: XY[],
      low: XY[],
      i: number,
      tint: string | CanvasGradient,
      edge: string,
    ) => {
      const next = (i + 1) % 4
      sideCorners[0] = top[i]
      sideCorners[1] = top[next]
      sideCorners[2] = low[next]
      sideCorners[3] = low[i]
      face(sideCorners, tint, edge, 0.75 * line)
    }
    const near = turn > 0 ? 1 : 3
    const base = square(upper, 0, -0.08, 0, 5.14),
      foot = square(lower, 0, -0.34, 0, 5.14)
    const shadow = ctx.createRadialGradient(w / 2, h * 0.68, 0, w / 2, h * 0.68, scale * 7.3)
    shadow.addColorStop(0, '#09090bc7')
    shadow.addColorStop(1, '#0a0a0b00')
    ctx.fillStyle = shadow
    ctx.fillRect(0, 0, w, h)
    sideFace(base, foot, 2, '#18181c', '#ffffff4f')
    sideFace(base, foot, near, '#111116', '#ffffff38')
    face(base, '#16161a', colors[1] + 'a0', line)
    face(square(upper, 0, -0.04, 0, 5.05), '#1d1d21', colors[1] + '70', line)
    for (const tile of tiles) tile.distance = tile.x * sinTurn + tile.z * cosTurn
    tiles.sort((m, n) => m.distance - n.distance)
    const lit = ramp(w * 0.25, h * 0.25, w * 0.55, h * 0.26, [
      colors[2],
      colors[0],
      colors[1],
      colors[2],
      colors[0],
    ])
    const metal = ramp(w * 0.3, h * 0.24, w * 0.4, h * 0.52, [
      '#3a393f',
      '#56555d',
      '#3f3e45',
      '#28282e',
    ])
    const litSide = [colors[1], colors[2], colors[3], colors[4], colors[2]]
    const darkSide = ['#6a6970', '#313035']
    for (const { x, z, i } of tiles) {
      const now = i === rank - 1
      const visited = i < rank
      const filled = visited && !!r.ranks[i].entry
      const unknown = visited && r.ranks[i].outcome === 'unknownEntry'
      const y = filled ? 1.34 : visited ? 0.17 : 0.04
      square(upper, x, y, z, 0.453)
      const p = upper[0]
      if (visited) {
        square(lower, x, 0, z, 0.453)
        const glaze = ramp(p[0], p[1], scale * 0.12, scale * 2.1, filled ? litSide : darkSide)
        sideFace(upper, lower, near, filled ? colors[3] : '#19191b', '#0e0e1299')
        sideFace(upper, lower, 2, glaze, filled ? colors[1] + '80' : '#ffffff33')
      }
      const edge = filled ? colors[0] : unknown ? '#ffd79d' : visited ? '#b2b2bf' : '#61616d'
      face(upper, filled ? lit : visited ? metal : '#29292f', edge, line * (now ? 1.8 : 0.78))
      if (filled) {
        face(square(upper, x, y + 0.01, z, 0.34), colors[1] + '70', colors[0] + 'bc', line * 0.74)
        ctx.fillStyle = colors[0]
        ctx.beginPath()
        ctx.arc(...camera(x, y + 0.02, z), scale * 0.071, 0, PI * 2)
        ctx.fill()
      } else if (visited) {
        ctx.beginPath()
        ctx.moveTo(...camera(x - 0.24, y + 0.02, z + 0.23))
        ctx.lineTo(...camera(x + 0.24, y + 0.02, z - 0.23))
        if (unknown) {
          ctx.moveTo(...camera(x - 0.24, y + 0.02, z - 0.23))
          ctx.lineTo(...camera(x + 0.24, y + 0.02, z + 0.23))
        }
        ctx.strokeStyle = edge
        ctx.lineWidth = max(1, scale * 0.047)
        ctx.stroke()
      }
    }
    const head = rank - 1
    const x = (head % 10) - 4.5,
      z = Math.floor(head / 10) - 4.5
    const bright = camera(x, r.ranks[head].entry ? 1.36 : 0.19, z)
    const [bx, by] = bright
    const glow = ctx.createRadialGradient(bx, by, 0, bx, by, scale * 1.28)
    glow.addColorStop(0, '#ffffff')
    glow.addColorStop(0.18, colors[0] + 'b0')
    glow.addColorStop(1, colors[1] + '00')
    ctx.fillStyle = glow
    ctx.fillRect(bx - scale * 1.3, by - scale * 1.3, scale * 2.6, scale * 2.6)
    ctx.strokeStyle = ramp(bx, by, 0, -scale * 3, ['#ffffff', '#ffffff00'])
    ctx.lineWidth = 1.5 * line
    ctx.beginPath()
    ctx.moveTo(bx, by)
    ctx.lineTo(bx, by - scale * 3)
    ctx.stroke()
  }
  // Each strand shares its curvature with the other 23 in its bundle.
  const segments = 72
  const center = new Float32Array(segments + 1)
  const spread = new Float32Array(segments + 1)
  return (w: number, h: number, rank: number, phase: number, tilt: number) => {
    ctx.clearRect(0, 0, w, h)
    // The filaments run under the books and cross with the camera turn.
    for (let side = 0; side < 2; side++) {
      const tint = alloys[side][1]
      ctx.strokeStyle = ramp(0, 0, w, 0, [
        tint + '00',
        tint + 'c0',
        tint + '70',
        tint + 'c0',
        tint + '00',
      ])
      const sign = side === 0 ? 1 : -1
      for (let j = 0; j <= segments; j++) {
        const t = (j / segments - 0.5) * 2 * PI
        const arc = sin(1.4 * t + phase * 3.2 - 1)
        center[j] = h * (0.52 + sign * (0.24 * arc + 0.06 * sin(3 * t + phase)))
        spread[j] = h * sign * 0.28 * cos(2 * t - 4 * phase + side)
      }
      for (const bright of [false, true]) {
        ctx.beginPath()
        for (let i = 0; i < 24; i++) {
          if ((i % 7 === 0) !== bright) continue
          const shift = i / 23 - 0.5
          ctx.moveTo(0, center[0] + shift * spread[0])
          for (let j = 1; j <= segments; j++)
            ctx.lineTo((j * w) / segments, center[j] + shift * spread[j])
        }
        ctx.lineWidth = bright ? 1.05 : 0.54
        ctx.globalAlpha = bright ? 0.62 : 0.34
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
    book(a, 0, w / 2, h, rank, phase, tilt)
    ctx.save()
    ctx.translate(w / 2, 0)
    book(b, 1, w / 2, h, rank, phase, tilt)
    ctx.restore()
  }
}
