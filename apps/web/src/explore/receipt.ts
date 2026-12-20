import type { Receipt } from '../../../../packages/data'
import { cash, num } from '../shared'
import type { Chapter } from './types'

type Ink = CanvasRenderingContext2D
type Point = [number, number]
type Face = string | CanvasGradient
const { sin, cos, min, max, PI } = Math
const tau = PI * 2
const gold = ['#69503e', '#e1b78f', '#fff3d9', '#c59062', '#503b30', '#f4caa4']
const ice = ['#465664', '#adcde4', '#f3faff', '#7c9fbd', '#3e5367', '#c2deef']
const pale = '#f2f2f3'
const dim = '#c4c7ce'
const smooth = (t: number) => {
  const a = max(0, min(1, t))
  return a * a * (3 - 2 * a)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const label = (s: string, limit: number) => (s.length > limit ? s.slice(0, limit - 1) + '…' : s)

// Orthographic camera. Text, the plate edges and its raised seal all use
// the same three rotated axes. Offset the depth locally before projection.
function plane(x: number, y: number, scale: number, yaw: number, pitch: number, roll: number) {
  const a = cos(yaw),
    b = sin(yaw),
    c = cos(pitch),
    d = sin(pitch),
    e = cos(roll),
    f = sin(roll)
  const dx = b / a,
    dy = d / (a * c)
  const transform = (ctx: Ink) => {
    ctx.translate(x, y)
    ctx.rotate(roll)
    ctx.transform(scale * a, -scale * b * d, 0, scale * c, 0, 0)
  }
  const origin = (u: number, v: number): Point => [
    x + scale * (e * a * u - f * (c * v - b * d * u)),
    y + scale * (f * a * u + e * (c * v - b * d * u)),
  ]
  return { transform, origin, dx, dy }
}

function finish(ctx: Ink, x: number, y: number, u: number, v: number, colors: string[]) {
  const ramp = ctx.createLinearGradient(x, y, u, v)
  colors.forEach((color, i) => ramp.addColorStop(i / (colors.length - 1), color))
  return ramp
}

function text(
  ctx: Ink,
  copy: string,
  x: number,
  y: number,
  size: number,
  color: string,
  limit: number,
  align: CanvasTextAlign = 'left',
) {
  ctx.font = (size >= 28 ? '360' : '520') + ' ' + size + 'px "Exo 2",sans-serif'
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(copy, x, y, limit)
}

function disc(ctx: Ink, r: number, fill: Face, edge: Face) {
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, tau)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = edge
  ctx.lineWidth = 1
  ctx.stroke()
}

function trace(ctx: Ink, points: Point[], color: Face, thickness: number, face?: Face) {
  ctx.beginPath()
  for (const p of points) ctx.lineTo(...p)
  if (face) {
    ctx.closePath()
    ctx.fillStyle = face
    ctx.fill()
  }
  ctx.strokeStyle = color
  ctx.lineWidth = thickness
  ctx.stroke()
}

// Each byte has its own radial slot. A zero byte still has a short foot
// on the hub. Only the extent past the foot varies with the value.
function seal(
  ctx: Ink,
  camera: ReturnType<typeof plane>,
  bytes: number[],
  spin: number,
  open: number,
  alloy: string[],
) {
  ctx.save()
  camera.transform(ctx)
  const { dx, dy } = camera
  const metal = finish(ctx, -140, -84, 132, 120, alloy)
  for (let layer = 8; layer >= 0; layer -= 2) {
    ctx.save()
    ctx.translate(dx * layer, dy * layer)
    disc(ctx, 148, layer ? '#191a1f' : '#101114ec', layer === 8 ? metal : '#ffffff20')
    ctx.restore()
  }
  disc(ctx, 145, '#1c1d23', metal)
  disc(ctx, 132, '#0f1014', '#525760')
  const spokes = bytes.map((value, i) => {
    const angle = (tau * i) / bytes.length + spin
    const unit = value / 255
    const outer = 80 + unit * (47 + open * 21)
    const lift = 5 + open * (7 + unit * 12)
    const x = sin(angle),
      y = -cos(angle)
    const tick = (r: number): Point => [x * r, y * r]
    trace(ctx, [tick(134), tick(i % 4 === 0 ? 144 : 138)], i % 4 === 0 ? pale : '#9da7b1', 1)
    return { outer, lift, angle, i, depth: dx * x + dy * y }
  })
  const silver = finish(ctx, -142, -60, 110, 78, ice)
  const brass = finish(ctx, -120, 120, 84, -108, gold)
  for (const { outer, lift, angle, i } of spokes.sort((a, b) => a.depth - b.depth)) {
    const ax = sin(angle - 0.083),
      ay = -cos(angle - 0.083)
    const bx = sin(angle + 0.083),
      by = -cos(angle + 0.083)
    const low: Point[] = [
      [ax * 65, ay * 65],
      [ax * outer, ay * outer],
      [bx * outer, by * outer],
      [bx * 65, by * 65],
    ]
    const high = low.map(([x, y]): Point => [x - dx * lift, y - dy * lift])
    const warm = i < 4 || i >= 28
    const tint = warm ? gold : ice
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4
      trace(ctx, [low[j], high[j], high[k], low[k]], tint[0], 0.7, j === 1 ? tint[4] : tint[0])
    }
    trace(ctx, high, tint[2] + 'aa', 0.75, warm ? brass : silver)
    if (open > 0) {
      ctx.fillStyle = '#fff'
      ctx.globalAlpha = open * 0.5 * Math.pow(0.5 + 0.5 * cos(3 * angle + open * 6), 4)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    const glint = (a: number): Point => [
      sin(a) * (outer - 2) - dx * lift,
      -cos(a) * (outer - 2) - dy * lift,
    ]
    trace(ctx, [glint(angle - 0.96 * 0.083), glint(angle + 0.96 * 0.083)], tint[2], 1.4)
  }
  ctx.translate(-dx * 10, -dy * 10)
  disc(ctx, 62, metal, '#202026')
  disc(ctx, 58, finish(ctx, -40, -55, 64, 55, ['#525560', '#19191f', '#101116', '#282833']), pale)
  text(ctx, '32', 0, -9, 41, pale, 78, 'center')
  text(ctx, 'B Y T E S', 0, 21, 11, alloy[5], 79, 'center')
  ctx.restore()
}

export function receiptScene(base: Receipt): Chapter {
  const { signal: s, aggregate: a, digest, n } = base
  const imported = s.market.source === 'import'
  const alloy = s.name === 'Harbor' ? ice : gold
  const hex = Array.from({ length: 32 }, (_, i) => digest.slice(2 + i * 2, 4 + i * 2))
  const bytes = hex.map((pair) => parseInt(pair, 16))
  const fees = cash(s, BigInt(a.entryFees) + BigInt(a.exitFees))
  const net = a.closed ? cash(s, BigInt(a.net), true) : '—'
  const cap = cash(s, BigInt(s.policy.cap))
  const showNet = net.length <= 18
  const unknown = a.unknownEntry + a.unknownExit
  const status = imported ? 'PAPER IMPORT' : 'SYNTHETIC'
  const market = label(s.market.asset, 8) + ' / ' + label(s.market.quote, 8)
  function plate(
    ctx: Ink,
    index: number,
    angle: number,
    fan: number,
    depth: ReturnType<typeof plane>,
  ) {
    if (!ctx.globalAlpha) return
    ctx.save()
    depth.transform(ctx)
    const tint = index < 0 ? gold : index > 0 ? ice : alloy
    const metal = finish(ctx, -210, -106, 187, 125, tint)
    const edge = finish(ctx, -200, -124, 218, 103, [
      '#1c1a20',
      tint[3],
      '#302c32',
      tint[1],
      '#28282f',
    ])
    ctx.lineJoin = 'round'
    const opacity = ctx.globalAlpha
    for (let z = 10; z >= 0; z -= 2) {
      ctx.globalAlpha = z ? opacity ** 5 : opacity
      ctx.beginPath()
      ctx.roundRect(-215 + depth.dx * z, -130 + depth.dy * z, 430, 260, 17)
      ctx.fillStyle = z
        ? edge
        : finish(ctx, -200, -160, 178, 140, ['#444650', '#26252b', '#15161c', '#292932'])
      ctx.fill()
      ctx.strokeStyle = z === 0 ? metal : '#ffffff33'
      ctx.lineWidth = z === 0 ? 2 : 1
      ctx.stroke()
    }
    ctx.clip()
    const shine = 130 * sin(angle)
    ctx.fillStyle = finish(ctx, shine - 230, 46, shine + 230, -136, [
      '#ffffff00',
      '#ffffff04',
      tint[5] + '21',
      '#ffffff00',
      '#ffffff0d',
    ])
    ctx.fillRect(-215, -130, 430, 260)
    ctx.beginPath()
    ctx.roundRect(-208, -123, 416, 246, 11)
    ctx.strokeStyle = tint[1] + '66'
    ctx.lineWidth = 0.8
    ctx.stroke()
    for (const y of [-65, 67])
      trace(
        ctx,
        [
          [-187, y],
          [187, y],
        ],
        '#ffffff42',
        1,
      )
    trace(
      ctx,
      [
        [-185, -87],
        [-173, -109],
        [-165, -93],
        [-157, -109],
        [-145, -87],
      ],
      pale,
      2,
    )
    trace(
      ctx,
      [
        [-181, -85],
        [-173, -99],
        [-165, -83],
        [-157, -99],
        [-149, -85],
      ],
      pale,
      2,
    )
    text(ctx, 'M I R A G E', -133, -96, 15, pale, 113)
    text(
      ctx,
      index < 0 ? 'ENTRY' : index > 0 ? 'EXIT' : status,
      185,
      -96,
      16,
      tint[5],
      186,
      'right',
    )
    if (index) {
      const entered = index < 0
      const total = entered ? a.filled : a.closed
      const possible = entered ? n : a.filled
      const unknownCount = entered ? a.unknownEntry : a.unknownExit
      text(ctx, num(total) + (entered ? ' entered' : ' closed'), -184, -20, 39, pale, 362)
      text(
        ctx,
        'Of ' +
          num(possible) +
          (entered
            ? possible === 1
              ? ' order'
              : ' orders'
            : possible === 1
              ? ' entry'
              : ' entries'),
        -184,
        31,
        21,
        dim,
        365,
      )
      const ratio = possible ? total / possible : 0
      ctx.fillStyle = '#52525b'
      ctx.fillRect(-184, 58, 368, 5)
      ctx.fillStyle = metal
      ctx.fillRect(-184, 58, 368 * ratio, 5)
      text(
        ctx,
        entered ? num(a.miss) + ' missed' : num(a.open) + ' open',
        -184,
        95,
        18,
        tint[5],
        175,
      )
      text(ctx, num(unknownCount) + ' unknown', 184, 95, 18, dim, 176, 'right')
    } else {
      // Roll the lines through the faceplate so the two sets of figures
      // never print over one another, even if scrolling stops halfway.
      const blend = smooth((fan - 0.28) / 0.5)
      ctx.save()
      ctx.beginPath()
      ctx.rect(-190, -64, 232, 130)
      ctx.clip()
      for (const mode of [0, 1]) {
        if (Math.abs(mode - blend) === 1) continue
        ctx.save()
        ctx.translate(0, (mode - blend) * 132)
        text(
          ctx,
          mode ? (showNet ? 'REALIZED NET' : 'CLOSED ORDERS') : label(s.name, 19).toUpperCase(),
          -184,
          -36,
          17,
          tint[5],
          200,
        )
        text(
          ctx,
          mode ? (showNet ? net : num(a.closed)) : num(n) + (n === 1 ? ' follower' : ' followers'),
          -184,
          9,
          33,
          pale,
          219,
        )
        text(
          ctx,
          mode
            ? fees.length <= 18
              ? 'Total fees  ' + fees
              : 'Fee rate  ' + s.policy.feeBps + ' bps'
            : market,
          -184,
          44,
          17,
          dim,
          207,
        )
        ctx.restore()
      }
      ctx.restore()
      text(ctx, digest.slice(0, 10) + '…' + digest.slice(-8), -184, 95, 16, dim, 192)
      bytes.forEach((value, i) => {
        ctx.fillStyle = tint[1]
        ctx.fillRect(30 + 4.8 * i, 106, 2.6, -(4 + value * 0.09))
      })
    }
    ctx.restore()
  }
  return {
    title: 'Inside the receipt',
    intro: 'Follow the signal through settlement to the fingerprint of this file.',
    stops: [
      {
        label: 'Signal',
        heading: imported ? 'Imported paper signal' : 'Synthetic paper signal',
        detail: 'The same lot size, entry cap and fee rate apply to every follower.',
        stats: [
          ['Followers', num(n)],
          cap.length <= 14 ? ['Cap per atom', cap] : ['Ask levels', num(s.entry.asks.length)],
          ['Fee per side', s.policy.feeBps + ' bps'],
        ],
      },
      {
        label: 'Settlement',
        heading: 'What actually closed?',
        detail:
          unknown || a.open
            ? 'Open or unresolved orders are excluded from realized net.'
            : a.closed
              ? 'Realized net includes the fees on both sides of each closed order.'
              : 'No orders closed, so there is no realized result.',
        stats: [
          ['Entered', num(a.filled)],
          ['Closed', num(a.closed)],
          net.length <= 14 ? ['Realized net', net] : ['Gains', num(a.win)],
        ],
      },
      {
        label: 'Fingerprint',
        heading: 'The receipt in 32 bytes',
        detail: 'Read clockwise from the top, with longer spokes marking larger byte values.',
        stats: [
          ['First byte', digest.slice(0, 4)],
          ['Digest', 'Keccak-256'],
          ['Last byte', '0x' + digest.slice(-2)],
        ],
      },
    ],
    draw(ctx, w, h, p, turn, tilt) {
      const fan = smooth(2 * p)
      const focus = smooth(2 * p - 1)
      const narrow = w / h < 1.95
      const lean = 0.32 + turn * 0.36
      const nod = 0.29 + tilt * 0.22
      // Leave room for the lowest corner of the stack while it turns.
      const edge = 150 + 215 * (0.1 * cos(lean) + Math.abs(sin(lean) * sin(nod + 0.08)))
      const initial = min((w * 0.76) / 430, (h * 0.485) / edge)
      const spreadHeight = narrow ? 0.685 - 0.06 * Math.abs(turn) - 0.045 * Math.abs(tilt) : 1.06
      const spread = min((w * (narrow ? 0.46 : 0.305)) / 430, (h * spreadHeight) / 430)
      const size = mix(initial, spread, fan)
      const x = w * 0.5
      const y = h * (0.5 - (narrow ? 0.23 : 0) * fan * (1 - focus))
      const yaw = lean - 0.4 * fan
      const pitch = nod - 0.18 * fan
      const roll = -0.06 * (1 - fan)
      const main = plane(x, y, size, yaw, pitch, roll)
      ctx.save()
      ctx.globalAlpha = 1 - smooth(focus / 0.71)
      for (const index of [-1, 1]) {
        const d = mix(size * 38, narrow ? w * 0.247 : w * 0.326, fan)
        const at = plane(
          x + index * d * (1 - 0.7 * focus),
          y + mix(size * 8, narrow ? h * 0.46 : 0, fan) * (1 - focus),
          size * (0.98 - 0.28 * focus),
          yaw + index * fan * 0.35,
          pitch + 0.08,
          roll + index * 0.04,
        )
        plate(ctx, index, yaw + index * 0.8, fan, at)
      }
      ctx.globalAlpha = 1 - smooth(focus / 0.84)
      plate(ctx, 0, yaw, fan, main)
      ctx.restore()
      const [u, v] = main.origin(116, 1)
      const sealPitch = 0.72 + 0.18 * tilt
      // A foot extends 8 units below the disk while the highest spoke
      // reaches 24 above. Fit and center their combined projected depth.
      const sealYaw = 0.32 * turn
      const lift = sin(sealPitch) * cos(sealYaw)
      const rim = Math.hypot(cos(sealPitch), sin(sealPitch) * sin(sealYaw))
      const zoom = min((w * 0.45) / 148, (h * 0.46) / (148 * rim + 16 * lift))
      const camera = plane(
        mix(u, x, focus),
        mix(v, h * 0.5 + 8 * lift * zoom, focus),
        mix(size * 0.414, zoom, focus),
        mix(yaw, sealYaw, focus),
        mix(pitch, sealPitch, focus),
        roll,
      )
      seal(ctx, camera, bytes, (1 - focus) * (-0.94 + 0.48 * fan + turn * 0.16), focus, alloy)
      // Keep the full hex values beside the expanded seal when the two
      // columns can fit. The gold rows match the first and last 4 spokes.
      const unit = min((x - zoom * 153) / 6.4, h / 8, 48)
      if (unit < 20 || focus < 0.6) return
      ctx.save()
      ctx.globalAlpha = smooth((focus - 0.6) / 0.4) * smooth((unit - 20) / 5)
      for (const side of [-1, 1]) {
        const cx = x + side * (x * 0.52 + zoom * 72 + unit * (1 - focus))
        const cy = h * 0.5 + side * tilt * unit * 0.26
        const shade = ctx.createRadialGradient(cx, cy, unit, cx, cy, 3.1 * unit)
        shade.addColorStop(0, '#19181be0')
        shade.addColorStop(1, '#19181b00')
        ctx.fillStyle = shade
        ctx.fillRect(cx - 3.1 * unit, cy - 3.1 * unit, 6.2 * unit, 6.2 * unit)
        text(
          ctx,
          side < 0 ? 'BYTES  01 – 16' : 'BYTES  17 – 32',
          cx,
          cy - unit * 2,
          min(14, unit * 0.42),
          dim,
          unit * 4,
          'center',
        )
        trace(
          ctx,
          [
            [cx - 2 * unit, cy - 1.54 * unit],
            [cx + 2 * unit, cy - 1.54 * unit],
          ],
          '#ffffff55',
          1,
        )
        for (let i = 0; i < 16; i++) {
          const j = i + (side > 0 ? 16 : 0)
          text(
            ctx,
            hex[j],
            cx + ((i % 4) - 1.5) * unit,
            cy + (Math.floor(i / 4) - 0.8) * unit * 0.85,
            unit * 0.56,
            j < 4 || j >= 28 ? gold[5] : ice[5],
            unit * 0.86,
            'center',
          )
        }
      }
      ctx.restore()
    },
  }
}
