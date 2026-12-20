import { sample } from '../../../../packages/data'
import { replay } from '../../../../packages/engine'
import { cash } from '../shared'
import type { Chapter } from './types'

const { PI, sin, cos, min, max } = Math
const tau = 2 * PI
const smooth = (x: number) => {
  const t = max(0, min(1, x))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const chrome = ['#ffffff', '#dbeafa', '#7294b2', '#243040', '#111820', '#98b2cb']
const gold = ['#fffefa', '#ffe2bd', '#d69b67', '#684333', '#301e14', '#f5bd91']
const graphite = ['#f6f5fa', '#c2c4cb', '#737780', '#373941', '#15161b', '#999aa5']

// The descending and ascending halves keep the same angular sampling.
const rails = [0, 1].map((half) =>
  Array.from({ length: 81 }, (_, i) => {
    const a = PI * (half + i / 80)
    return { x: cos(a), y: sin(a) }
  }),
)
const stops = [0, 0.15, 0.39, 0.68, 0.84, 1]

// One bead per rank. The same rank travels from the original group to
// its entry result and then, if filled, to its realized outcome.
export function methodScene(): Chapter {
  const run = replay(sample('Flash', 'crossing'), 100)
  const a = run.at(100),
    s = run.signal
  const ranks = run.ranks.slice(0, a.n)
  const counts = { win: 0, loss: 0, entry: 0, miss: 0 }
  const beads = ranks.map((row) => ({
    entry: row.entry !== null,
    win: row.outcome === 'win',
    slot: row.entry ? counts.entry++ : counts.miss++,
    final: row.outcome === 'win' ? counts.win++ : counts.loss++,
  }))
  return {
    title: 'One signal, 100 followers',
    intro: 'Flash · Original comparison · Each bead represents one paper order.',
    stops: [
      {
        label: 'Commit',
        heading: 'Set the rules first',
        detail: 'Every follower uses the same limit, lot size and one-hour holding period.',
        stats: [
          ['Followers', String(a.n)],
          ['Entry cap', cash(s, BigInt(s.policy.cap))],
          ['Lot size', s.policy.lot],
        ],
      },
      {
        label: 'Decide',
        heading: 'Share one order book',
        detail:
          'Only 20 units fit under the cap. Each purchase leaves fewer units for the next buyer.',
        stats: [
          ['Filled', String(a.filled)],
          ['Missed', String(a.miss)],
          ['Unknown', String(a.unknownEntry)],
        ],
      },
      {
        label: 'Replay',
        heading: 'Settle the filled orders',
        detail:
          'Everyone who bought sold at $100.50. The first eight paid $100 and the next twelve paid $101.',
        stats: [
          ['Gains', String(a.win)],
          ['Losses', String(a.loss)],
          ['Net result', cash(s, a.net, true)],
        ],
      },
    ],
    draw(ctx, w, h, p, turn, tilt) {
      const split = smooth(p * 2),
        settle = smooth(p * 2 - 1)
      const radius = mix(min(w * 0.35, h * 0.415), min(w * 0.187, h * 0.38), split)
      const separation = min(w * 0.237, radius * 1.48) * split
      const roll = turn * 0.35 + sin(PI * 2 * p) * 0.32
      const pitch = 0.47 + tilt * 0.22
      const time = p * 3.8 + turn * 0.8
      const layers: { z: number; paint: () => void }[] = []
      const ring = (side: number, band: number, t: number) => {
        const theta = t + time * (band % 2 === 0 ? 1 : -1)
        const r = radius * (1.08 - band * 0.115)
        const y = sin(theta) * r
        const x = cos(theta) * r
        const angle = roll + (band - 1.5) * 0.48 + side * settle * 0.42
        const z = y * sin(pitch + band * 0.16)
        const k = 1 / (1 - z / (radius * 6.3))
        const v = y * cos(pitch + band * 0.16)
        return {
          x: (x * cos(angle) - v * sin(angle)) * k + side * separation,
          y: (x * sin(angle) + v * cos(angle)) * k,
          z,
          k,
        }
      }
      function ball(x: number, y: number, r: number, metal: string[]) {
        const g = ctx.createRadialGradient(x - r * 0.36, y - r * 0.51, r * 0.02, x, y, r)
        for (let i = 0; i < metal.length; i++) g.addColorStop(stops[i], metal[i])
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(x, y, r, 0, tau)
        ctx.fill()
      }
      function dial(side: number, alpha: number, value: number, label: string, metal: string[]) {
        if (alpha <= 0) return
        const x = side * separation
        const r = radius * (side ? 0.48 : 0.47)
        layers.push({
          z: 0,
          paint: () => {
            ctx.save()
            ctx.translate(x, 0)
            ctx.globalAlpha = alpha
            ctx.scale(cos(0.24 * turn + side * 0.095), cos(0.14 + tilt * 0.16))
            ctx.rotate(roll * 0.18)
            ball(0, 0, r * 1.05, metal)
            const face = ctx.createLinearGradient(-r, -r, r, r)
            face.addColorStop(0, metal[2])
            face.addColorStop(0.38, metal[3])
            face.addColorStop(0.76, metal[4])
            face.addColorStop(1, metal[2])
            ctx.fillStyle = face
            ctx.beginPath()
            ctx.arc(0, 0, r * 0.91, 0, tau)
            ctx.fill()
            ctx.save()
            ctx.rotate(time)
            ctx.strokeStyle = metal[1]
            ctx.lineWidth = max(0.65, r * 0.009)
            ctx.beginPath()
            for (let j = 0; j < 80; j++) {
              ctx.moveTo(0, -r * 0.88)
              ctx.lineTo(0, -r * (j % 5 ? 0.84 : 0.78))
              ctx.rotate(tau / 80)
            }
            ctx.stroke()
            ctx.restore()
            ctx.textAlign = 'center'
            ctx.fillStyle = metal[0]
            ctx.font = '370 ' + r * 0.74 + 'px "Exo 2",sans-serif'
            ctx.fillText(String(value), 0, r * 0.12, r * 1.21)
            ctx.font = '540 ' + max(8, r * 0.174) + 'px "Exo 2",sans-serif'
            ctx.fillStyle = metal[1]
            ctx.fillText(label, 0, r * 0.46, r * 1.2)
            ctx.restore()
          },
        })
      }
      const divide = smooth((split - 0.12) / 0.68)
      const change = smooth((settle - 0.18) / 0.6)
      dial(0, 1 - divide, a.n, 'ORDERS', chrome)
      dial(-1, divide * (1 - change), a.filled, 'FILLED', gold)
      dial(1, divide * (1 - change), a.miss, 'MISSED', graphite)
      dial(-1, change, a.win, 'GAINS', gold)
      dial(1, change, a.loss, 'LOSSES', chrome)
      // Split each rail into its far and near arcs so it passes behind the hubs.
      function track(side: number, band: number, metal: string[], alpha: number) {
        if (alpha <= 0) return
        const r = radius * (1.08 - band * 0.115)
        const angle = roll + (band - 1.5) * 0.48 + side * settle * 0.42
        const c = cos(angle),
          s = sin(angle)
        const depth = sin(pitch + band * 0.16),
          height = cos(pitch + band * 0.16)
        for (const half of [0, 1]) {
          layers.push({
            z: half ? -radius : radius * 0.04,
            paint: () => {
              ctx.globalAlpha = alpha * 0.62
              ctx.strokeStyle = metal[5]
              ctx.lineWidth = 0.85
              ctx.beginPath()
              for (const point of rails[half]) {
                const x = point.x * r,
                  y = point.y * r
                const k = 1 / (1 - (y * depth) / (radius * 6.3))
                const v = y * height
                ctx.lineTo((x * c - v * s) * k + side * separation, (x * s + v * c) * k)
              }
              ctx.stroke()
              ctx.globalAlpha = 1
            },
          })
        }
      }
      for (let b = 0; b < 4; b++) {
        track(0, b, b % 2 ? chrome : gold, 1 - divide)
        track(-1, b, gold, divide * (b === 0 ? 1 : 0.28))
        track(1, b, settle > 0.5 ? chrome : graphite, divide * (b === 0 ? 1 : 1 - change * 0.77))
      }
      beads.forEach(({ entry, win, slot, final }, i) => {
        const opacity = entry ? 1 : 1 - smooth(settle * 1.4)
        if (!opacity) return
        const first = ring(0, i % 4, (tau * Math.floor(i / 4)) / 25)
        const next = entry
          ? ring(-1, 0, (tau * slot) / a.filled)
          : ring(1, slot % 4, (tau * Math.floor(slot / 4)) / (a.miss / 4))
        const end = entry ? ring(win ? -1 : 1, 0, (tau * final) / (win ? a.win : a.loss)) : next
        const u = smooth((p * 2 - i * 0.002) / 0.8)
        const v = smooth((2 * p - 1 - slot * 0.005) / 0.86)
        const interp = (axis: 'x' | 'y' | 'z' | 'k') =>
          mix(mix(first[axis], next[axis], u), end[axis], v)
        const tint =
          u < 0.5 ? (i % 2 ? chrome : gold) : !entry ? graphite : !win && v > 0.5 ? chrome : gold
        const r = max(2.6, radius * (0.057 + (entry ? 0.022 * u + 0.018 * v : 0))) * interp('k')
        layers.push({
          z: interp('z'),
          paint: () => {
            ctx.globalAlpha = opacity
            ball(interp('x'), interp('y'), r, tint)
            ctx.globalAlpha = 1
          },
        })
      })
      ctx.translate(w / 2, h / 2)
      layers.sort((a, b) => a.z - b.z).forEach((layer) => layer.paint())
    },
  }
}
