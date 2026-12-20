import {
  flash as flashReplay,
  harbor as harborReplay,
  followerCount,
  firstLoss,
  crossing,
  atHundred,
} from './benchmark'
import type { State, Visual } from './renderer'

type Pen = CanvasRenderingContext2D
type Point = [number, number]
const { PI, cos, sin, hypot, sqrt, max, min, abs } = Math
const tau = PI * 2
const flash = '#f0c6a2'
const harbor = '#c6d9e9'
const silver = '#eeeff2'
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (x: number) => max(0, min(1, x))
function ease(a: number, b: number, x: number) {
  const k = clamp((x - a) / (b - a))
  return k * k * (3 - 2 * k)
}

function surface(size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return canvas.getContext('2d')!
}

function gradient(g: CanvasGradient, ...colors: string[]) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}
function light(c: Pen, x: number, y: number, r: number, ...colors: string[]) {
  c.fillStyle = gradient(c.createRadialGradient(x, y, 0, x, y, r), ...colors)
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}

function polygon(
  c: Pen,
  points: Point[],
  fill: string | CanvasGradient,
  stroke: string | CanvasGradient,
  width = 0.8,
) {
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
  c.closePath()
  c.fillStyle = fill
  c.fill()
  c.strokeStyle = stroke
  c.lineWidth = width
  c.stroke()
}

function segment(c: Pen, a: Point, b: Point, stroke: string | CanvasGradient, width = 1) {
  c.beginPath()
  c.moveTo(...a)
  c.lineTo(...b)
  c.strokeStyle = stroke
  c.lineWidth = width
  c.stroke()
}

function beacon(c: Pen, x: number, y: number, r: number, color: string) {
  light(c, x, y, r * 7, color + '72', color + '19', color + '00')
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fill()
  c.fillStyle = '#fff'
  c.fillRect(x - r * 0.35, y - r * 0.35, r * 0.7, r * 0.7)
}

// Common perspective for the glass book, comparison traces and order tiles.
// Coordinates are in local units, positive Y down, positive depth toward camera.
function camera(x: number, y: number, size: number, yaw: number, pitch: number, roll = 0) {
  const a = cos(yaw),
    b = sin(yaw),
    c = cos(pitch),
    d = sin(pitch),
    e = cos(roll),
    f = sin(roll)
  return (u: number, v: number, z = 0): Point => {
    const side = u * a + z * b
    const depth = z * a - u * b
    const up = v * c + depth * d
    const lens = (size * 4) / (4 - depth * c + v * d)
    return [x + lens * (side * e - up * f), y + lens * (side * f + up * e)]
  }
}

export function canvasStory(canvas: HTMLCanvasElement): Visual {
  const screen = canvas.getContext('2d', { alpha: false })!
  const layer = surface(1),
    stamp = surface(160)
  let seed = 7319
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const dust = Array.from({ length: 390 }, () => ({
    x: random(),
    y: random(),
    z: random() ** 3,
    phase: random() * tau,
  }))
  const paper = surface(192)
  const pixels = paper.createImageData(192, 192)
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = random() * 255
    pixels.data[i + 3] = 255
  }
  paper.putImageData(pixels, 0, 0)
  const grain = screen.createPattern(paper.canvas, 'repeat')!
  const shade = [0.37, 0.2, 0.45, 0.55]
  let w = 1,
    h = 1,
    dpr = 1,
    unit = 1,
    phone = false,
    c = screen
  let px = 0,
    py = 0

  function backdrop(index: number, time: number) {
    c.fillStyle = gradient(
      c.createLinearGradient(w * 0.16, 0, w * 0.72, h),
      '#18191c',
      '#0e0f12',
      '#131316',
      '#0b0c0e',
    )
    c.fillRect(0, 0, w, h)
    const right = index === 1,
      low = index === 2
    const x = phone ? w / 2 : w * (right ? 0.69 : low ? 0.4 : 0.5)
    const y = h * (low ? 0.62 : 0.43)
    light(c, x, y, 0.8 * max(w, h), '#89899229', '#67656a10', '#51505700')
    c.fillStyle = silver
    for (const point of dust) {
      const r = 0.5 + 1.14 * point.z
      const k = point.phase + time * (0.1 + 0.08 * point.z)
      c.globalAlpha = 0.09 + (0.22 + 0.16 * cos(k)) * point.z
      c.fillRect(
        point.x * w + sin(k) * 9 + px * point.z * 20,
        point.y * h + cos(k) * 11 + py * point.z * 20,
        r,
        r,
      )
    }
    c.globalAlpha = 1
  }

  // Reuse the radial cross sections across wires and animation frames.
  const stations = Array.from({ length: 204 }, () => ({
    axisX: 0,
    axisY: 0,
    radius: 0,
    depth: 0,
    thick: 0,
    sinTwist: 0,
    cosTwist: 0,
  }))
  function vortex(s: State) {
    const t = s.time,
      advance = s.paths[0]
    const scale = 1 - 0.055 * s.introZ + advance * 0.4
    const u = w * 0.5 + px * w * 0.012,
      v = h * (0.432 + advance * 0.078) + py * h * 0.02
    const rx = w * (phone ? 0.553 : 0.445) * scale
    const ry = h * (phone ? 0.351 : 0.414) * scale
    light(c, u - rx * 0.84, v + ry * 0.4, 0.53 * unit, flash + '18', flash + '00')
    light(c, u + rx * 0.73, v - ry * 0.57, 0.61 * unit, harbor + '21', harbor + '00')
    const sheen = gradient(
      c.createLinearGradient(u - rx, v - ry * 0.3, u + rx, v + ry * 0.25),
      '#616066',
      '#fcf4e9',
      '#95979f',
      '#464650',
      '#b5b4b8',
      '#ffffff',
      '#79797e',
    )
    const wires = phone ? 58 : 84,
      segments = phone ? 136 : 204
    // Twist the elliptical cross section at a different rate from the
    // travelling pulses. Each wire returns to its exact starting point.
    function wire(theta: number, offset: number): Point {
      const a = theta * 2 + t * 0.23 + advance * 2
      const twist = theta * 3 + t * 0.16 + offset
      const thick = 0.18 + 0.047 * cos(a) + 0.025 * sin(5 * theta - t * 0.43)
      const radius = 1 + 0.056 * sin(a) + 0.043 * cos(theta * 3 - t * 0.29) + thick * cos(twist)
      const z = 0.16 * sin(twist) + 0.094 * sin(a) + 0.052 * px * cos(theta)
      const k = 1 / (1 - 0.34 * z)
      const x = cos(theta) * radius * k
      const y = sin(theta) * radius * k
      return [
        u + rx * (x + 0.09 * y + z * px * 0.13),
        v + ry * (y - 0.139 * x + z * (0.42 + py * 0.21)),
      ]
    }
    c.save()
    c.lineJoin = 'round'
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < segments; i++) {
      const section = stations[i]
      const theta = (i / segments) * tau
      const a = theta * 2 + t * 0.23 + advance * 2
      const twist = theta * 3 + t * 0.16
      section.axisX = cos(theta) + 0.09 * sin(theta)
      section.axisY = sin(theta) - 0.139 * cos(theta)
      section.cosTwist = cos(twist)
      section.sinTwist = sin(twist)
      section.thick = 0.18 + 0.047 * cos(a) + 0.025 * sin(5 * theta - t * 0.43)
      section.radius = 1 + 0.056 * sin(a) + 0.043 * cos(theta * 3 - t * 0.29)
      section.depth = 0.094 * sin(a) + 0.052 * px * cos(theta)
    }
    const t0 = t * 0.092 + advance
    for (let j = 0; j < wires; j++) {
      const offset = (j * tau) / wires
      const specular = (0.5 + 0.5 * cos(3 * offset - 0.41 * t)) ** 5
      c.beginPath()
      const co = cos(offset),
        so = sin(offset)
      for (let k = 0; k < segments; k++) {
        const section = stations[k]
        const z = section.depth + 0.16 * (section.sinTwist * co + section.cosTwist * so)
        const r =
          (section.radius + section.thick * (section.cosTwist * co - section.sinTwist * so)) /
          (1 - 0.34 * z)
        c.lineTo(
          u + rx * (section.axisX * r + z * px * 0.13),
          v + ry * (section.axisY * r + z * (0.42 + py * 0.21)),
        )
      }
      c.closePath()
      c.globalAlpha = 0.132 + 0.37 * specular
      c.lineWidth = 0.59 + 0.54 * specular
      c.strokeStyle = sheen
      c.stroke()
    }
    for (let i = 0; i < 20; i++) {
      const accent = i % 5 === 0 ? flash : i % 5 === 2 ? harbor : silver
      const phase = i * 2.399963
      const start = phase + t0 * (1 + (i % 4) * 0.37)
      const span = 0.24 + 0.36 * sin(phase) ** 2
      const offset = phase * 3.73
      const [x, y] = wire(start, offset)
      const [a, b] = wire(start - span, offset)
      const sweep = gradient(
        c.createLinearGradient(a, b, x, y),
        accent + '00',
        accent + '42',
        accent + 'f4',
      )
      c.beginPath()
      for (let k = 0; k <= 28; k++) c.lineTo(...wire(start - span * (1 - k / 28), offset))
      c.strokeStyle = sweep
      c.globalAlpha = 0.76
      c.lineWidth = i % 5 === 0 ? 1.75 : 1
      c.stroke()
      beacon(c, x, y, 1.1 + (i % 3) * 0.65, accent)
    }
    c.restore()
    // Keep the headline and its primary action on unlit graphite.
    c.save()
    c.translate(u, v)
    c.scale(rx, ry)
    light(c, 0, 0, 1.03, '#0a0b0ef2', '#0f1013d8', '#13131500')
    c.restore()
  }

  function tower(s: State) {
    const p = s.paths[1],
      t = s.time
    const x = w * (phone ? 0.5 : 0.69) + px * w * 0.018
    const y = h * (phone ? 0.36 : 0.485) + py * h * 0.018
    const size =
      min(w * (phone ? 0.63 : 0.384), h * (phone ? 0.36 : 0.515)) *
      (0.86 + 0.2 * ease(0.01, 0.52, p))
    const yaw = 0.54 + s.bookAngle + 0.21 * px + sin(t * 0.1) * 0.12
    const project = camera(
      x,
      y,
      size,
      yaw,
      0.36 + 0.113 * sin(0.19 * t) + 0.08 * py,
      -0.044 + 0.034 * px,
    )
    light(c, x, y, size * 1.05, harbor + '2a', '#b8c0cd0a', '#b8c0cd00')
    const shaft = gradient(
      c.createLinearGradient(0, y - size, 0, y + size),
      '#ffffff00',
      silver + '77',
      '#ffffff00',
    )
    for (const side of [-1, 1])
      segment(c, project(side * 0.44, -1, 0), project(side * 0.44, 1, 0), shaft, 0.7)
    const glass = gradient(
      c.createLinearGradient(x - size * 0.45, y, x + size * 0.45, y + size * 0.12),
      '#b5b6bf4f',
      '#32353c85',
      '#121316bd',
      '#68696b78',
      '#d0d5e45e',
    )
    const rim = gradient(
      c.createLinearGradient(x - size * 0.55, 0, x + size * 0.55, 0),
      '#9f9eaa60',
      '#fffcf8cc',
      '#9397a05c',
      '#a5a6a87f',
      '#f5f8ffeb',
      '#bbbac657',
    )
    // Each level is a thin transparent box. Draw only the two visible side
    // faces before its polished top, proceeding from the lowest pane upward.
    for (let i = 11; i >= 0; i--) {
      const warm = i < 6
      const color = warm ? flash : harbor
      const level = (i - 5.5) * 0.104 + (warm ? -0.042 : 0.042) + 0.009 * sin(i * 0.8 + t * 0.64)
      const half = 0.455 + 0.043 * sin(1.74 * i) + 0.009 * cos(i + t)
      const top = [
        project(-half, level, -0.29),
        project(half, level, -0.29),
        project(half, level, 0.29),
        project(-half, level, 0.29),
      ]
      const base = [
        project(-half, level + 0.034, -0.29),
        project(half, level + 0.034, -0.29),
        project(half, level + 0.034, 0.29),
        project(-half, level + 0.034, 0.29),
      ]
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4
        const [a, b] = top[k],
          [d, e] = top[j],
          [f, g] = base[k]
        if ((d - a) * (g - b) - (e - b) * (f - a) > 0) continue
        polygon(c, [top[k], top[j], base[j], base[k]], '#18191ecc', color + '67')
        segment(c, base[k], base[j], color + 'aa', 1)
      }
      polygon(c, top, glass, rim, 1.1)
      for (let j = 0; j < 5; j++) {
        const z = j * 0.076 - 0.147
        segment(
          c,
          project(-half * 0.79, level, z),
          project(half * 0.73, level, z),
          silver + '28',
          0.64,
        )
      }
      const lane = level + 0.015
      const depth = 0.29 * (cos(yaw) > 0 ? 1 : -1)
      const finish = half * (0.24 + 0.55 * sin(i * 2.11) ** 2)
      segment(
        c,
        project(-half + 0.04, lane, depth),
        project(finish, lane, depth),
        color + '9c',
        1.65,
      )
      const head = (t * 0.23 + i * 0.379) % 1
      const [a, b] = project(lerp(-half + 0.04, finish, head), lane, depth)
      beacon(c, a, b, 1 + 1.2 * sin(head * PI), color)
    }
  }
  const limit = atHundred.filled
  const ranks = Array.from({ length: limit }, (_, i) => i + 1)
  const profits = [flashReplay, harborReplay].map((replay) =>
    ranks.map((n) => Number(replay.at(n).net)),
  )
  const low = min(...profits.flat()),
    high = max(...profits.flat())
  const focusRank = firstLoss.rank

  function lines(s: State) {
    const t = s.time,
      p = s.paths[2],
      focus = ease(0.58, 0.8, p)
    const head = min(limit, followerCount(s.paths))
    const x = w * (0.5 - (w < 1024 ? 0 : 0.19) * focus + px * 0.012)
    const y = h * (0.613 - 0.18 * focus + py * 0.017)
    const width = w * (phone ? 0.79 : 0.73 - (w < 1024 ? 0 : 0.29) * focus)
    const height = min(width * (phone ? 0.74 : 0.44), h * 0.39)
    const project = camera(x, y, width, -0.13 + 0.042 * px, 0.17 + 0.072 * py, -0.041)
    const at = (rank: number, cents: number, z = 0) =>
      project(
        (rank - 1) / (limit - 1) - 0.5,
        ((0.5 - (cents - low) / (high - low)) * height) / width,
        z,
      )
    light(c, x, y, width * 0.55, harbor + '0e', harbor + '00')
    c.save()
    c.font = '500 ' + (phone ? 10 : 12) + 'px "Exo 2", sans-serif'
    c.textBaseline = 'middle'
    for (const n of ranks) {
      const active = n === crossing || (n === focusRank && focus > 0.5)
      segment(c, at(n, low), at(n, high), active ? silver + '5e' : silver + '12', 0.7)
      if (n === 1 || n === focusRank - 1 || n === crossing || n === limit) {
        c.fillStyle = active ? silver : silver + '94'
        c.textAlign = 'center'
        const [a, b] = at(n, low)
        c.fillText(String(n).padStart(2, '0'), a, b + 16)
      }
    }
    for (let row = low; row <= high; row += 100) {
      segment(c, at(1, row), at(limit, row), row === 0 ? silver + '4c' : silver + '18', 0.75)
      if (!phone && (row === low || row === high || row === 0)) {
        const [a, b] = at(1, row)
        c.fillStyle = silver + 'a3'
        c.textAlign = 'right'
        c.fillText((row < 0 ? '−' : '') + '$' + abs(row / 100), a - 10, b)
      }
    }
    c.lineJoin = 'round'
    for (let j = 0; j < 2; j++) {
      const color = j === 0 ? flash : harbor,
        values = profits[j]
      const points = ranks.map((n) => at(n, values[n - 1]))
      const curve = new Path2D()
      for (const point of points) curve.lineTo(...point)
      c.strokeStyle = color + '5c'
      c.lineWidth = 1
      c.stroke(curve)
      // Light the current replay prefix, leaving a thin projection of the rest.
      const active = new Path2D()
      for (let i = 0; i < head; i++) {
        active.lineTo(...points[i])
        segment(c, points[i], at(i + 1, 0, -0.014), color + '22', 1.5)
      }
      c.strokeStyle = color + '20'
      c.lineWidth = phone ? 5 : 8
      c.stroke(active)
      c.lineWidth = phone ? 1.8 : 2.3
      c.strokeStyle = color
      c.stroke(active)
      for (let i = 0; i < limit; i++) {
        const [a, b] = points[i]
        c.fillStyle = i < head ? color : color + '60'
        c.beginPath()
        c.arc(a, b, i < head ? 2 : 1.2, 0, tau)
        c.fill()
      }
      const [a, b] = points[head - 1]
      beacon(c, a, b, 3.5 + 0.55 * cos(t * 2 + j), color)
      if (!phone) {
        const right = points[limit - 1]
        c.textAlign = 'left'
        c.fillStyle = color
        c.fillText(j === 0 ? 'Flash' : 'Harbor', right[0] + 12, right[1])
      }
    }
    if (focus > 0) {
      const [a, b] = at(focusRank, profits[0][focusRank - 1])
      const ox = s.origin.x * w,
        oy = (1 - s.origin.y) * h
      c.globalAlpha = focus
      c.setLineDash([2, 5])
      segment(c, [a, b], [ox, oy], flash + 'ad')
      c.setLineDash([])
      beacon(c, a, b, 3, flash)
      beacon(c, ox, oy, 4, flash)
      c.strokeStyle = flash + '89'
      for (let i = 0; i < 2; i++) {
        c.beginPath()
        c.arc(ox, oy, 19 + 9 * i, 0, tau)
        c.stroke()
      }
    }
    c.restore()
  }

  function ribbon(t: number) {
    const layers = phone ? 49 : 78
    const metal = gradient(
      c.createLinearGradient(0, 0, w, h * 0.13),
      '#898b94',
      '#fdf9ef',
      '#9498a0',
      '#515256',
      '#e3e6eb',
      '#aaa8a8',
      '#fffaf3',
      '#747278',
    )
    c.save()
    c.globalCompositeOperation = 'lighter'
    function point(u: number, v: number): Point {
      const angle = u * 7.4 + 0.23 * t + px * 0.24
      const radius = 0.143 + 0.03 * cos(angle * 2.1)
      const depth = v * cos(angle)
      const magnify = 1 / (1 - depth * 0.075)
      const a = (u - 0.5) * 1.21 + 0.044 * depth
      const b =
        0.087 * sin(6.9 * u + t * 0.31) + 0.028 * sin(11.8 * u - 0.37 * t) + v * sin(angle) * radius
      return [w * (0.5 + a * magnify), h * (0.351 + b * magnify) + py * 16]
    }
    for (let i = 0; i < layers; i++) {
      const v = (2 * i) / (layers - 1) - 1
      const glint = (0.5 + 0.5 * cos(v * 9 - 0.56 * t)) ** 6
      c.beginPath()
      for (let j = 0; j <= 160; j++) c.lineTo(...point(j / 160, v))
      c.lineWidth = 0.58 + 0.45 * glint
      c.globalAlpha = 0.19 + 0.39 * glint
      c.strokeStyle = i === 3 ? flash : i === layers - 6 ? harbor : metal
      c.stroke()
    }
    for (let j = 0; j < 12; j++) {
      const u = (j * 0.618 + t * (0.017 + 0.006 * (j % 3))) % 1
      const [x, y] = point(u, sin(j * 5))
      beacon(c, x, y, 1.4 + (j % 2), j % 3 === 0 ? flash : harbor)
    }
    c.restore()
  }

  function ledger(s: State) {
    const p = s.paths[3],
      t = s.time
    const leave = ease(0.752, 0.868, p),
      end = ease(0.78, 0.912, p)
    if (leave < 1) {
      const reveal = ease(0.119, 0.25, p)
      const grid = ease(0.19, 0.494, p)
      const ox = w * s.origin.x,
        oy = h * (1 - s.origin.y)
      const side = min(w * (phone ? 0.797 : 0.438), h * (phone ? 0.43 : 0.685))
      const x = w * (phone ? 0.5 : 0.34) + px * 0.017 * w
      const y = h * (phone ? 0.373 : 0.485) + py * 0.02 * h
      const project = camera(
        x,
        y,
        side,
        -0.214 + 0.05 * px,
        0.34 + py * 0.054,
        -0.103 + sin(0.19 * t) * 0.026,
      )
      const n = followerCount(s.paths)
      const centerX = lerp(ox, w * 0.5, reveal)
      const centerY = lerp(oy, h * 0.48, reveal)
      c.save()
      c.globalAlpha = 1 - leave
      light(
        c,
        lerp(centerX, x, grid),
        lerp(centerY, y, grid),
        max(side, unit * 0.36),
        flash + '19',
        harbor + '0d',
        silver + '00',
      )
      const face = gradient(
        c.createLinearGradient(x - side * 0.48, y - side * 0.5, x + side * 0.39, y + side * 0.5),
        '#717478',
        '#27282d',
        '#393b40',
        '#222427',
      )
      const bronze = gradient(
        c.createLinearGradient(x - side * 0.38, y - side * 0.5, x + side * 0.29, y - side * 0.28),
        '#ba906d',
        '#ffdebc',
        '#c79568',
        '#fae7d0',
      )
      const active = (rank: number) => rank <= limit
      // Project individual cells so the rank under the lens can pull away
      // from its neighbours, then settle back into its place in the book.
      for (let i = 0; i < 100; i++) {
        const rank = i + 1
        if (rank === focusRank || grid === 0) continue
        const col = i % 10,
          row = Math.floor(i / 10)
        const k = ease(0.2 + 0.002 * i, 0.32 + 0.002 * i, p)
        if (!k) continue
        const a = 0.1 * (col - 4.5),
          b = 0.1 * (row - 4.5) - leave * 0.46
        const z = (1 - k) * 0.34 + 0.009 * sin(t + i * 0.64)
        const q = 0.0405 * k
        const l = project(a - q, b - q, z),
          r = project(a + q, b - q, z)
        const d = project(a + q, b + q, z),
          e = project(a - q, b + q, z)
        c.globalAlpha = (1 - leave) * k * (rank <= n ? 1 : 0.38)
        polygon(
          c,
          [e, d, project(a + q, b + q, z - 0.02), project(a - q, b + q, z - 0.02)],
          active(rank) ? '#775539' : '#1b1d20',
          '#777b8440',
        )
        polygon(
          c,
          [l, r, d, e],
          active(rank) ? bronze : face,
          active(rank) ? '#ffe8cd' : '#a4a9b16a',
        )
        segment(
          c,
          project(a - q * 0.5, b, z),
          project(a + q * 0.46, b, z),
          active(rank) ? '#674327a0' : '#c4c6c95f',
          1.1,
        )
      }
      const ix = (((focusRank - 1) % 10) - 4.5) * 0.1,
        iy = (Math.floor((focusRank - 1) / 10) - 4.5) * 0.1 - leave * 0.46
      const [targetX, targetY] = project(ix, iy, 0.012)
      const size = lerp(unit * (phone ? 0.253 : 0.197), side * 0.081, grid)
      const cx = lerp(centerX, targetX, grid),
        cy = lerp(centerY, targetY, grid)
      c.globalAlpha = 1 - leave
      c.translate(cx, cy)
      c.rotate(-0.105 + 0.052 * sin(0.35 * t) * (1 - grid))
      const q = size * 0.5
      const chrome = gradient(
        c.createLinearGradient(-q, -q, q, q),
        '#fff6e9',
        '#d9af88',
        '#a67f61',
        '#efd3b1',
        '#b98b66',
      )
      light(c, 0, 0, q * 2.5, flash + '99', flash + '18', flash + '00')
      c.fillStyle = '#765638'
      c.fillRect(-q, -q + size * 0.08, size, size)
      c.fillStyle = chrome
      c.fillRect(-q, -q, size, size)
      c.strokeStyle = '#ffe6ce'
      c.lineWidth = 1.2
      c.strokeRect(-q, -q, size, size)
      c.strokeStyle = '#45332280'
      c.strokeRect(-q * 0.83, -q * 0.83, size * 0.83, size * 0.83)
      c.fillStyle = '#3b2c25'
      c.font = '500 ' + size * 0.36 + 'px "Exo 2",sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(String(focusRank).padStart(2, '0'), 0, 0)
      if (grid < 0.83) {
        c.font = '500 ' + size * 0.073 + 'px "Exo 2",sans-serif'
        c.fillText('FLASH', 0, -size * 0.29)
        c.fillText('ORDER RANK', 0, size * 0.29)
      }
      c.restore()
    }
    if (end > 0) {
      c.save()
      c.translate(0, -h * (1 - end) * 0.63)
      ribbon(s.time)
      c.restore()
    }
  }
  function scene(index: number, s: State, pen: Pen, zoom = 1) {
    c = pen
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.save()
    const ox = w * s.origin.x,
      oy = h * (1 - s.origin.y)
    c.translate(ox * (1 - zoom), oy * (1 - zoom))
    c.scale(zoom, zoom)
    px = s.parallax ? s.pointer.x : 0
    py = s.parallax ? -s.pointer.y : 0
    backdrop(index, s.time)
    if (index === 0) vortex(s)
    else if (index === 1) tower(s)
    else if (index === 2) lines(s)
    else ledger(s)
    c.restore()
  }

  function blend(s: State) {
    const p = s.progress
    const mask = s.index
    const x = mask === 0 ? w / 2 : w * s.origin.x,
      y = mask === 0 ? h / 2 : h * (1 - s.origin.y)
    const reach = hypot(max(x, w - x), max(y, h - y))
    layer.save()
    layer.globalCompositeOperation = 'destination-in'
    if (mask === 1) {
      const a = 0.23 * max(0, 1 - p / 0.98)
      const edge = h - (p * h) / cos(a)
      layer.beginPath()
      layer.moveTo(0, 0)
      layer.lineTo(w, 0)
      layer.lineTo(w, edge)
      layer.lineTo(0, edge + h * Math.tan(a))
      layer.closePath()
      layer.globalCompositeOperation = 'destination-out'
      layer.fill()
    } else {
      const feather = (mask === 0 ? 0.24 : 0.015) * h
      // Match the GL radius at the magnifier's hold point. The incoming
      // order stays centred inside the HTML ring in either orientation.
      const r =
        mask === 0
          ? lerp(-feather, reach + feather, p)
          : p * max(w, h) * hypot(max(x / w, 1 - x / w), max(y / h, 1 - y / h)) - 0.045 * h
      const radial = layer.createRadialGradient(
        x,
        y,
        max(0, r - feather),
        x,
        y,
        max(0.01, r + feather),
      )
      radial.addColorStop(0, '#000')
      radial.addColorStop(1, '#0000')
      layer.fillStyle = radial
      layer.fillRect(0, 0, w, h)
    }
    layer.restore()
    screen.drawImage(layer.canvas, 0, 0, w, h)
  }

  const trail = Array.from({ length: 8 }, () => ({
    x: 0,
    y: 0,
    dx: 0,
    dy: 0,
    life: 0,
  }))
  let cursor = 0
  function ripples(dt: number) {
    const r = min(w, h) * 0.082
    for (const point of trail) {
      if (point.life <= 0.02) continue
      const left = point.x * w - r,
        top = (1 - point.y) * h - r
      stamp.clearRect(0, 0, 160, 160)
      stamp.drawImage(canvas, left * dpr, top * dpr, r * 2 * dpr, r * 2 * dpr, 0, 0, 160, 160)
      stamp.globalCompositeOperation = 'destination-in'
      light(stamp, 80, 80, 80, '#fff', '#ffffffb0', '#ffffff00')
      stamp.globalCompositeOperation = 'source-over'
      screen.globalAlpha = point.life
      screen.drawImage(
        stamp.canvas,
        left + point.dx * point.life,
        top - point.dy * point.life,
        2 * r,
        2 * r,
      )
      screen.globalAlpha = 1
      point.life *= Math.exp(-dt * 3.6)
    }
  }

  return {
    resize(width, height) {
      w = max(1, width)
      phone = width < 744
      h = max(1, height)
      unit = min(w, h)
      dpr = min(devicePixelRatio || 1, w < 744 ? 1.75 : 1.5, sqrt(1400000 / (w * h)))
      canvas.width = layer.canvas.width = Math.round(w * dpr)
      canvas.height = layer.canvas.height = Math.round(h * dpr)
    },
    splat(x, y, dx, dy) {
      const len = hypot(dx, dy)
      if (!len) return
      const force = (min(1, len * 500) * min(w, h) * 0.02) / len
      const sample = trail[cursor++ % trail.length]
      sample.x = x
      sample.y = y
      sample.dx = dx * force
      sample.dy = dy * force
      sample.life = 0.78
    },
    render(s) {
      const { index, progress } = s
      const lens = index === 2 && progress > 0
      scene(index, s, screen, lens ? 1 / (1 - 0.5 * progress) : 1)
      let vignette = shade[index]
      if (progress > 0 && index < 3) {
        scene(index + 1, s, layer, lens ? 1 + (1 - progress) * 0.61 : 1)
        blend(s)
        vignette = lerp(vignette, shade[index + 1], progress)
      }
      ripples(s.dt)
      screen.save()
      screen.globalAlpha = vignette
      light(screen, w / 2, h / 2, hypot(w, h) * 0.56, '#0e0d0f00', '#0e0d0f13', '#0e0d0fc9')
      screen.globalAlpha = 0.03
      screen.fillStyle = grain
      screen.fillRect(0, 0, w, h)
      screen.restore()
    },
    dispose() {
      layer.canvas.width = stamp.canvas.width = paper.canvas.width = 1
    },
  }
}
