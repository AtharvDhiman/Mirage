import { atoms, replay, type Level, type Signal } from '../../../../packages/engine/index.ts'
import { cash, num, safeError } from '../shared'
import type { Chapter, Stop } from './types'

const { sin, cos, min, max, PI } = Math
const tau = PI * 2
type Point = [number, number]
type Drum = { price: string; size: string; volume: number; eligible: boolean; traded: boolean }
type Gauge = { label: string; value: number | null; total: number }
const gold = ['#fff1d6', '#f3c29b', '#bf8660', '#67442d', '#32251f']
const blue = ['#f1faff', '#b8d9fa', '#7daccf', '#37536d', '#202f40']
const slate = ['#dedde1', '#aeacb6', '#5c5a63', '#39393e', '#201f25']
const smooth = (v: number) => {
  const t = min(1, max(0, v))
  return t * t * (3 - 2 * t)
}

// The dial face and aperture share their angular samples between frames.
const rim = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i * tau) / n
    return { x: cos(a), y: sin(a) }
  })
const dialRim = rim(112)
const aperture = rim(72)

// Match the form's decimal parsing and public fixture bounds. Partial edits
// and stale windows never get a synthetic fallback book or a zero P&L.
export function labScene(signal: Signal, cap: string, lot: string, fee: string): Chapter {
  const title = 'Inside the order book'
  try {
    const price = atoms(cap, signal.market.priceDecimals)
    const size = atoms(lot, 0)
    const imported = signal.market.source === 'import'
    if (!/^\d{1,5}$/.test(fee) || +fee > 10000)
      throw Error('Use a fee between 0 and 10,000 basis points.')
    if (!imported && (size > 9999n || price > 999999n))
      throw Error('Use up to 9,999 units and a cap of $9,999.99 or less.')
    const policy = { ...signal.policy, cap: String(price), lot: String(size), feeBps: +fee }
    const n = min(100, policy.maxN)
    const run = replay({ ...signal, policy }, n)
    const s = run.signal,
      a = run.at(n)
    const asks = s.entry.asks,
      bids = s.exit.bids
    const inside = asks.filter((t) => BigInt(t.price) <= price).length
    // Up to 20 digits per raw quantity on imports. Limit only the captions.
    const short = (label: string, value: bigint, decimals = 0) => {
      if (label.length <= 15) return label
      return '≈' + (Number(value) / 10 ** decimals).toExponential(3)
    }
    const amount = (value: bigint, signed = false) =>
      short(cash(s, value, signed), value, s.market.priceDecimals)
    const quantity = (v: bigint) => short(v.toLocaleString('en-US'), v)
    const stops: Stop[] = [
      {
        label: 'Entry asks',
        heading: 'Which prices qualify?',
        detail: asks.length
          ? 'Gold marks sell offers at or below the cap.'
          : 'There are no offers to buy from in this snapshot.',
        stats: [
          ['Price cap', amount(price)],
          ['In range', inside + ' / ' + asks.length],
          ['Lot size', quantity(size)],
        ],
      },
      {
        label: 'Full orders',
        heading: 'Who can buy a full lot?',
        detail: a.unknownEntry
          ? 'The captured offers end before every entry can be resolved.'
          : 'Buyers take the cheapest remaining offers first.',
        stats: [
          ['Filled', num(a.filled)],
          ['Missed', num(a.miss)],
          ['Unknown', num(a.unknownEntry)],
        ],
      },
      {
        label: 'Exit bids',
        heading: 'Who can sell?',
        detail: a.unknownExit
          ? 'The bids stop before we can confirm every sale.'
          : a.open
            ? 'Unfilled sales leave inventory open.'
            : a.unknownEntry
              ? 'Only confirmed purchases can reach the exit.'
              : a.filled
                ? 'The highest bids fill first, with fees included in the net result.'
                : 'Without a purchase there is nothing to sell.',
        stats: [
          ['Closed', num(a.closed)],
          [a.unknownExit ? 'Unknown exit' : 'Open', num(a.unknownExit || a.open)],
          ['Closed net', a.closed ? amount(a.net, true) : '—'],
        ],
      },
    ]
    const drums = (levels: Level[], entry: boolean) =>
      levels.slice(0, 3).map((t) => ({
        price: amount(BigInt(t.price)).replace(/\.0+$/, ''),
        size: quantity(BigInt(t.size)),
        volume: Math.log2(1 + Number(t.size)),
        eligible: !entry || BigInt(t.price) <= price,
        traded: entry
          ? a.worstEntry !== null && BigInt(t.price) <= a.worstEntry
          : a.worstExit !== null && BigInt(t.price) >= a.worstExit,
      }))
    const intro =
      (imported ? 'Unverified import' : s.name) +
      ' · ' +
      num(n) +
      (n === 1 ? ' follower' : ' followers') +
      (max(asks.length, bids.length) > 3
        ? ' · First three levels per side shown.'
        : ' · Each stack shows one price and its available size.')
    return {
      title,
      intro,
      stops,
      draw: machine(drums(asks, true), drums(bids, false), [
        { label: 'In range', value: inside, total: asks.length },
        { label: 'Filled', value: a.filled, total: n },
        { label: 'Closed', value: a.closed, total: a.filled },
      ]),
    }
  } catch (err) {
    const labels = ['Entry asks', 'Full orders', 'Exit bids']
    return {
      title,
      intro:
        (signal?.market?.source === 'import' ? 'Unverified import · ' : '') +
        'This setup cannot produce a replay yet.',
      stops: labels.map((label) => ({
        label,
        heading: 'Preview unavailable',
        detail: safeError(err),
        stats: [
          ['Book', '—'],
          ['Filled', '—'],
          ['Closed', '—'],
        ],
      })),
      draw: machine(
        [],
        [],
        labels.map((label) => ({ label, value: null, total: 0 })),
      ),
    }
  }
}

// The dial, its inset and each radial tick share the same rotating 3D basis.
// Side stacks use logarithmic height so a 10,000-unit price level can sit
// alongside an eight-unit level. The captions always use the captured sizes.
function machine(asks: Drum[], bids: Drum[], gauges: Gauge[]): Chapter['draw'] {
  return (ctx, w, h, t, turn, tilt) => {
    if (w < 1 || h < 1) return
    const compact = w < 490 || w / h < 1.88
    const font = compact ? 10 : min(14, max(11, w / 87))
    const span = min(w, h * 3.4)
    const phase = 2 * t - 1
    const center = 0.5 - phase * (compact ? 0.042 : 0.066) + turn * 0.021
    const cx = w * 0.5 + span * (center - 0.5),
      cy = h * (compact ? 0.289 : 0.49) + tilt * h * 0.023
    const radius = compact ? min(w * 0.18, h * 0.229) : min(span * 0.144, h * 0.412)
    const focus = 1 - phase * phase
    const yaw = phase * 0.77 + turn * (0.18 + 0.22 * focus)
    const pitch = -0.18 + tilt * 0.32 + sin(t * tau) * 0.11
    const cosYaw = cos(yaw),
      sinYaw = sin(yaw),
      cosPitch = cos(pitch),
      sinPitch = sin(pitch)
    const cool = smooth((t - 0.34) / 0.32)
    const highlight =
      'rgb(' + (243 - 59 * cool) + ',' + (194 + 23 * cool) + ',' + (155 + 95 * cool) + ')'
    const stroke = (from: Point, to: Point, color: string, size = 1) => {
      ctx.beginPath()
      ctx.moveTo(...from)
      ctx.lineTo(...to)
      ctx.strokeStyle = color
      ctx.lineWidth = size
      ctx.stroke()
    }
    function alloy(x: number, y: number, dx: number, dy: number, colors: string[]) {
      const g = ctx.createLinearGradient(x, y, x + dx, y + dy)
      colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
      return g
    }
    function text(label: string, x: number, y: number, size: number, color: string, width: number) {
      ctx.font = '500 ' + size + 'px "Exo 2",system-ui,sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = color
      ctx.fillText(label, x, y, width)
    }
    function glow(x: number, y: number, r: number, color: string) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, color)
      g.addColorStop(1, color.slice(0, 7) + '00')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    function project(x: number, y: number, d: number, out: Point): Point {
      const z = d * cosYaw - x * sinYaw
      const k = (radius * 7) / (7 - z * cosPitch - y * sinPitch)
      out[0] = cx + k * (x * cosYaw + d * sinYaw)
      out[1] = cy + k * (y * cosPitch - z * sinPitch)
      return out
    }
    const start: Point = [0, 0],
      end: Point = [0, 0]
    function tick(angle: number, from: number, to: number, d: number, color: string, size: number) {
      const x = cos(angle),
        y = sin(angle)
      stroke(project(from * x, from * y, d, start), project(to * x, to * y, d, end), color, size)
    }
    function outline(points: typeof dialRim, r: number, d: number) {
      ctx.beginPath()
      for (const p of points) {
        project(p.x * r, p.y * r, d, start)
        ctx.lineTo(start[0], start[1])
      }
    }
    function ring(r: number, d: number, paint: string | CanvasGradient, edge: string, line = 1) {
      outline(dialRim, r, d)
      ctx.closePath()
      ctx.fillStyle = paint
      ctx.fill()
      ctx.strokeStyle = edge
      ctx.lineWidth = line
      ctx.stroke()
    }
    function tower(
      x: number,
      base: number,
      r: number,
      top: number,
      shade: string[],
      light: number,
      bands: number,
    ) {
      const [white, bright, mid, dark, black] = shade
      const ry = r * (0.34 + 0.12 * tilt + 0.09 * focus)
      const metal = alloy(x - r, 0, 2 * r, 0, [
        dark,
        black,
        mid,
        bright,
        dark,
        black,
        dark,
        mid,
        black,
      ])
      const face = alloy(x - r, top - r * 0.45, 2 * r, r * 0.74, [mid, black, dark, mid, bright])
      function ellipse(y: number, width: number, fill: string | CanvasGradient, edge: string) {
        ctx.beginPath()
        ctx.ellipse(x, y, r * width, ry * width, 0, 0, tau)
        ctx.fillStyle = fill
        ctx.fill()
        ctx.strokeStyle = edge
        ctx.lineWidth = 0.85
        ctx.stroke()
      }
      ellipse(base + r * 0.12, 1.1, '#111216', mid + '8c')
      ellipse(base, 1.08, '#2c2c30', bright + '8c')
      ctx.beginPath()
      ctx.ellipse(x, base, r, ry, 0, 0, PI)
      ctx.lineTo(x - r, top)
      ctx.ellipse(x, top, r, ry, 0, PI, 0, true)
      ctx.closePath()
      ctx.fillStyle = metal
      ctx.fill()
      for (let i = 0; i < bands; i++) {
        const y = base - (i * (base - top)) / bands
        ctx.beginPath()
        ctx.ellipse(x, y, r, ry, 0, 0, PI)
        ctx.strokeStyle = '#08080bbd'
        ctx.lineWidth = min(3, r * 0.065)
        ctx.stroke()
        ctx.beginPath()
        ctx.ellipse(x, y - 1, r, ry, 0, 0, PI)
        ctx.strokeStyle = bright + '9c'
        ctx.lineWidth = 0.9
        ctx.stroke()
        const glint = 1 - smooth(Math.abs(light * (bands + 2) - (i + 1)) * 0.65)
        if (glint > 0) {
          ctx.globalAlpha = glint
          ctx.strokeStyle = white
          ctx.stroke()
          ctx.globalAlpha = 1
        }
      }
      ellipse(top, 1, face, white)
      ellipse(top, 0.85, face, bright + 'a0')
      ellipse(top, 0.56, dark, bright + 'ac')
      ellipse(top, 0.41, black, bright)
      ellipse(top, 0.15, bright, white)
      glow(x, top, r * 0.63, bright + '68')
    }
    ctx.save()
    glow(cx, cy, radius * 1.4, '#d2e2ff21')
    // Optical paths wrap behind the central rotor and end at the mouths of
    // eligible stacks. Empty sides have no invented prices or moving volume.
    for (let side = 0; side < 2; side++) {
      const levels = side ? bids : asks
      const shade = side ? blue : gold
      const sign = side ? 1 : -1
      const approach = (1 + sign * phase) / 2
      const edge = w / 2 + sign * span * 0.484
      const inner = compact ? w / 2 + sign * w * 0.02 : cx + sign * radius * (0.96 + 0.16 * focus)
      const unit = Math.abs(edge - inner) / max(1, levels.length)
      const base = h - font * 3.62 - h * (compact ? 0.023 : 0.102)
      const r = min(unit * 0.36, h * (compact ? 0.086 : 0.154)) * (0.85 + 0.15 * approach)
      const altitude = h * (compact ? 0.194 : 0.36)
      if (!levels.length) {
        text('—', (edge + inner) / 2, base - altitude * 0.3, font, '#bdbdc4', unit)
        continue
      }
      const keyX = compact ? w * 0.5 + sign * w * 0.34 : (edge + inner) / 2
      const keyY = h * (compact ? 0.24 : 0.11)
      text(side ? 'EXIT BIDS' : 'ENTRY ASKS', keyX, keyY, font, shade[1], span * 0.21)
      levels.forEach((drum, i) => {
        const x = inner + sign * unit * (levels.length - i - 0.5)
        const y = base + sign * (i - 1) * (0.35 * turn + phase * 0.2) * r * 0.33
        const fraction = 0.32 + 0.68 * min(1, drum.volume / 9)
        const top = y - altitude * (0.66 + 0.34 * approach) * fraction
        const color = drum.eligible ? shade : slate
        if (drum.eligible) {
          const dx = cx - x,
            dy = cy - top
          for (let j = -3; j <= 3; j++) {
            const curve = -h * ((compact ? 0.09 : 0.2) + 0.04 * sin(j * 0.2 + t * PI) + j * 0.012)
            ctx.beginPath()
            for (let k = 0; k <= 36; k++) {
              const f = k / 36
              ctx.lineTo(x + dx * f, top + dy * f + 4 * f * (1 - f) * curve)
            }
            ctx.lineWidth = j === 0 ? 1.45 : 0.7
            ctx.strokeStyle = color[1] + (j === 0 ? '9a' : '42')
            ctx.stroke()
            if (drum.traded) {
              const u = (t * 2.1 + i * 0.097 + j * 0.33 + 2) % 1
              const f = side ? 1 - u : u
              const tx = x + dx * f,
                ty = top + dy * f + 4 * f * (1 - f) * curve
              ctx.globalAlpha = smooth(min(f, 1 - f) * 14)
              glow(tx, ty, compact ? 3 : 6, color[1] + 'aa')
              ctx.fillStyle = color[0]
              ctx.fillRect(tx - 1, ty - 1, 2, 2)
              ctx.globalAlpha = 1
            }
          }
        }
        tower(
          x,
          y,
          r,
          top,
          color,
          (t * 2.3 + i * 0.23) % 1,
          Math.round((compact ? 9 : 14) * fraction),
        )
        text(drum.price, x, h - font * 2.15, font, color[0], unit * 0.96)
        text('× ' + drum.size, x, h - font * 0.86, font * 0.91, color[1], unit * 0.96)
      })
    }
    const metal = alloy(cx - radius, cy - radius, radius * 2, 1.73 * radius, [
      '#243443',
      '#adc9da',
      '#59616a',
      '#f4e4d6',
      '#665648',
      '#13141a',
      '#f3ab76',
      '#3c4348',
      '#bbbcc8',
    ])
    const disk = alloy(cx, cy - radius, 0, 2 * radius, ['#46454b', '#24242b', '#14151b', '#33333b'])
    ring(1.13, -0.15, '#00000000', '#e5efff38')
    for (let k = -6; k <= 6; k++) ring(1, k * 0.026, metal, k % 3 === 0 ? '#121316cc' : '#ddd8ce70')
    ring(1, 0.17, metal, '#eee7dd')
    ring(0.92, 0.175, disk, '#ddd8ce')
    ring(0.71, 0.18, metal, '#141515')
    ring(0.65, 0.185, disk, '#e6dcd2')
    const spin = t * PI + turn * 0.24
    for (let i = 0; i < 48; i++) {
      const a = (i * tau) / 48 + spin
      tick(a, 0.936, 0.984, 0.18, i % 4 ? '#1413177d' : '#ffffffd0', i % 4 ? 0.85 : 1.6)
    }
    const weight = (i: number) => 1 - smooth((Math.abs(t * 2 - i) - 0.29) / 0.42)
    const at = gauges.reduce(
      (sum, g, i) => sum + (g.total ? (weight(i) * (g.value ?? 0)) / g.total : 0),
      0,
    )
    const n = compact ? 48 : 100
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n - PI / 2
      tick(a, 0.75, 0.88, 0.2, i < n * at ? highlight : '#62626b', min(3.3, radius * 0.026))
    }
    const [ox, oy] = project(0, 0, 0.2, start)
    // Scroll readings through the aperture without superimposing numbers.
    ctx.save()
    outline(aperture, 0.64, 0.2)
    ctx.clip()
    gauges.forEach(({ label, value }, i) => {
      const opacity = weight(i)
      if (!opacity) return
      ctx.globalAlpha = Math.sqrt(opacity)
      const size = min(radius * 0.31, 42) * (0.78 + 0.22 * opacity)
      const y = oy + Math.sign(i - 2 * t) * (1 - opacity) * radius * 0.62
      const width = radius * (0.58 + 0.17 * opacity)
      text(value === null ? '—' : num(value), ox, y - size * 0.24, size, '#f5f1eb', width)
      text(
        label.toUpperCase(),
        ox,
        y + size * 0.58,
        min(13, max(8, radius * 0.164)),
        '#e0dce0',
        width,
      )
    })
    ctx.restore()
    const needle = -PI / 2 + at * tau
    const [lx, ly] = project(0.815 * cos(needle), 0.815 * sin(needle), 0.212, start)
    glow(lx, ly, radius * 0.13, '#fff3d8c0')
    ctx.restore()
  }
}
