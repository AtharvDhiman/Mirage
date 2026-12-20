import type { Scenario } from '../../../../packages/engine'
import type { Chapter } from './types'

interface HistoryRow {
  scenario: Scenario
  title: string
  count: number | null
  outcome: string
  state: string
}

const notes: Record<Scenario, string> = {
  crossing: 'Eight buyers paid $100 and twelve paid $101 before the price crossed the cap.',
  capacity: 'Twelve orders filled at $100 and eight more at the $101 cap.',
  truncated: 'The entry snapshot ends at the cap, leaving the next 80 orders unresolved.',
  thin: 'Only 15 of the 20 buyers could sell, leaving five positions open.',
  'unknown-exit': 'The exit snapshot proves 15 sales and leaves five exits unconfirmed.',
  flat: 'All 100 followers bought and sold at the same price.',
  steady: 'Every buyer sold at $100.50 after paying $100.',
  sweep: 'Only the first buyer filled both units, one at $100 and one at $101.',
  stale: 'The entry quote expired before capture, so this run has no score.',
  missing: 'The exit window closed without a snapshot, so this run has no score.',
}

const { PI, sin, cos, max, min, hypot } = Math
const tau = 2 * PI
const digits = (value: number) => String(value).padStart(2, '0')
const silver = [
  '#1d232b',
  '#677382',
  '#d5e2ed',
  '#617284',
  '#303a49',
  '#11151b',
  '#8e9bab',
  '#30353e',
]
const amber = [
  '#412c21',
  '#ba8058',
  '#fff1d3',
  '#b68361',
  '#624333',
  '#382419',
  '#d8a581',
  '#503a27',
]

export function historyScene(rows: readonly HistoryRow[]): Chapter {
  return {
    title: 'Explore the archive',
    intro: 'Each column shows how many of 100 Flash followers closed a trade.',
    stops: rows.map(({ title, scenario, count, outcome, state }, i) => ({
      label: digits(i + 1),
      heading: title,
      detail: notes[scenario],
      stats: [
        ['Closed', count === null ? '—' : count + ' / 100'],
        ['Realized P&L', outcome],
        ['Status', state],
      ],
    })),
    draw(ctx, width, height, progress, turn, tilt) {
      if (!rows.length || width <= 0 || height <= 0) return
      const cursor = progress * (rows.length - 1)
      const active = Math.round(cursor)
      const step = tau / rows.length
      const rotation = turn * 0.22 - cursor * step
      const scale = min(width * 0.453, height * 1.35)
      const fit = min(2, height / scale)
      const inclination = fit * (0.315 + 0.016 * tilt + 0.006 * sin(progress * tau))
      const pitch = Math.sqrt(1 - inclination ** 2)
      const lens = 5.4
      const cx = width / 2,
        cy = height * 0.508
      const unit = min(1.25, max(0.72, scale / 390))
      const countHeight = fit * 0.142
      const disk = 0.76
      const radius = rows.length > 6 ? 0.145 : 0.182
      const xz = (x: number, y: number, z: number) => {
        const s = (scale * lens) / (lens - z * pitch - y * inclination)
        return { x: cx + x * s, y: cy + (z * inclination - y * pitch) * s, s }
      }
      function metal(x: number, span: number, colors: string[]) {
        const gradient = ctx.createLinearGradient(x - span, 0, x + span, 0)
        colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
        return gradient
      }
      // Use one projection for every object, including the engravings and
      // tick marks. The near and far rims therefore move with the camera.
      function arc(x: number, y: number, z: number, r: number, angle = 0, sweep = tau, steps = 64) {
        for (let i = 0; i <= steps; i++) {
          const a = angle + (sweep * i) / steps
          const p = xz(x + sin(a) * r, y, z + cos(a) * r)
          ctx.lineTo(p.x, p.y)
        }
      }
      function circle(
        x: number,
        y: number,
        z: number,
        r: number,
        fill: string | CanvasGradient | null,
        edge: string,
        line = 1,
      ) {
        ctx.beginPath()
        arc(x, y, z, r, 0, tau, r > 0.4 ? 156 : 48)
        ctx.closePath()
        if (fill) {
          ctx.fillStyle = fill
          ctx.fill()
        }
        ctx.strokeStyle = edge
        ctx.lineWidth = line * unit
        ctx.stroke()
      }
      // Tangents from the eye to each cylinder bound its visible side.
      function wall(
        x: number,
        z: number,
        base: number,
        top: number,
        r: number,
        fill: string | CanvasGradient,
      ) {
        const toward = lens * pitch - z
        const center = Math.atan2(-x, toward)
        const half = Math.acos(r / hypot(x, toward))
        const resolution = r > 0.4 ? 96 : 24
        ctx.beginPath()
        arc(x, base, z, r, center - half, 2 * half, resolution)
        arc(x, top, z, r, center + half, -2 * half, resolution)
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
      }
      function ticks(
        r: number,
        y: number,
        total: number,
        major: number,
        offset: number,
        color: string,
      ) {
        ctx.beginPath()
        for (let i = 0; i < total; i++) {
          const a = offset + (i * tau) / total
          const left = xz(sin(a) * r, y, cos(a) * r)
          const outer = r + (i % major === 0 ? 0.04 : 0.016)
          const right = xz(sin(a) * outer, y, cos(a) * outer)
          ctx.moveTo(left.x, left.y)
          ctx.lineTo(right.x, right.y)
        }
        ctx.strokeStyle = color
        ctx.lineWidth = unit
        ctx.stroke()
      }
      ctx.save()
      ctx.lineJoin = 'round'
      const rim = metal(cx, scale, silver)
      wall(0, 0, -0.062 * fit, -0.025 * fit, 0.987, rim)
      wall(0, 0, -0.028 * fit, 0, 1, '#12151c')
      circle(
        0,
        0,
        0,
        1,
        metal(cx, scale, ['#18191f', '#333640', '#18191d', '#292931', '#111217']),
        '#d7e4f7ae',
      )
      circle(0, 0, 0, 0.992, null, '#9298a26e')
      ticks(0.943, 0, 180, 9, rotation, '#c7dceda8')
      circle(0, 0, 0, 0.928, null, '#dae5e888')
      for (const r of [0.85, 0.76, 0.67, 0.57, 0.555]) circle(0, 0, 0, r, null, '#abcbf44a')
      for (const [i] of rows.entries()) {
        const a = rotation + i * step
        const p = xz(sin(a) * 0.5, 0, cos(a) * 0.5)
        const q = xz(sin(a) * 0.605, 0, cos(a) * 0.605)
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(q.x, q.y)
        ctx.strokeStyle = '#d2e6ff76'
        ctx.stroke()
      }
      const columns = rows
        .map((row, i) => ({
          row,
          i,
          x: disk * sin(rotation + i * step),
          z: disk * cos(rotation + i * step),
        }))
        .sort((a, b) => a.z - b.z)
      for (const { x, z, i } of columns) {
        const p = xz(x, 0, z)
        const hot = max(0, 1 - Math.abs(i - cursor))
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.scale(p.s * radius * 1.55, p.s * radius * inclination * 1.55)
        const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
        shadow.addColorStop(0.48, '#000000fc')
        shadow.addColorStop(1, '#00000000')
        ctx.fillStyle = shadow
        ctx.fillRect(-1, -1, 2, 2)
        if (hot > 0) {
          const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
          halo.addColorStop(0.32, '#ffa56800')
          halo.addColorStop(0.68, '#ffa568ac')
          halo.addColorStop(1, '#ffa56800')
          ctx.fillStyle = halo
          ctx.globalAlpha = hot
          ctx.fillRect(-1, -1, 2, 2)
        }
        ctx.restore()
      }
      function pillar({ row, i, x, z }: (typeof columns)[number]) {
        const hot = max(0, 1 - Math.abs(i - cursor))
        const base = 0.02 * fit
        const top = base + (countHeight * (row.count ?? 0)) / 100
        const p = xz(x, top, z)
        const px = radius * p.s
        const colors = row.state === 'Complete' ? silver : amber
        const light = row.state === 'Complete' ? '#cbe7fa' : '#ffd7aa'
        const shine = metal(p.x, px, colors)
        wall(x, z, 0, base, radius, metal(p.x, px, silver))
        if (hot > 0) {
          ctx.save()
          ctx.globalAlpha = hot
          circle(x, 0, z, radius * 1.17, null, '#ffdbad', 1.45)
          circle(x, 0, z, radius * 1.11, null, '#efa66a88', 2)
          wall(x, z, 0, base, radius, metal(p.x, px, amber))
          ctx.restore()
        }
        circle(x, base, z, radius, '#161920', light + 'bb')
        if (row.count === null) {
          ctx.setLineDash([3, 3])
          circle(x, base, z, radius * 0.8, null, light)
          ctx.setLineDash([])
        } else {
          wall(x, z, base, top, radius * 0.93, shine)
          // A fine engraved seam every ten closed orders. Never round a
          // partial band up, including the single fill in the sweep.
          for (let n = 10; n < row.count; n += 10) {
            const level = base + (countHeight * n) / 100
            wall(x, z, level - 0.0016 * fit, level, radius * 0.932, '#161822da')
          }
          circle(x, top, z, radius * 0.93, shine, light, 1.1)
          circle(
            x,
            top,
            z,
            radius * 0.81,
            metal(p.x, px, ['#12141c', '#454753', '#141620']),
            light + 'aa',
          )
          circle(x, top, z, radius * 0.73, null, light + '4d')
        }
        ctx.fillStyle = light
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font =
          '500 ' + max(9, min(px * 0.53, px * inclination * 1.05)) + 'px "Exo 2", sans-serif'
        ctx.fillText(digits(i + 1), p.x, p.y)
      }
      for (const column of columns) if (column.z < 0) pillar(column)
      // The central readout always shows the exact selected row. Fade
      // through the hand-off instead of interpolating invented fill counts.
      const readout = rows[active].count
      const crown = 0.083 * fit
      wall(0, 0, 0, crown, 0.51, rim)
      circle(0, crown, 0, 0.51, '#22252c', '#e5f0fa')
      circle(
        0,
        crown,
        0,
        0.486,
        metal(cx, scale * 0.49, ['#19191d', '#292f39', '#191a21']),
        '#717d8e',
      )
      ticks(0.438, crown, 100, 10, PI, '#c7d3e8c9')
      const center = xz(0, crown, 0)
      const reflection = ctx.createLinearGradient(
        cx - scale * 0.37,
        center.y - scale * 0.15,
        cx + scale * 0.37,
        center.y + scale * 0.15,
      )
      reflection.addColorStop(0, '#12151b')
      reflection.addColorStop(0.21 + turn * 0.06, '#222833')
      reflection.addColorStop(0.48, '#101317')
      reflection.addColorStop(0.97, '#1c2028')
      circle(0, crown, 0, 0.42, reflection, '#525965')
      if (rows[Math.floor(cursor)].count !== rows[Math.ceil(cursor)].count) {
        ctx.globalAlpha = min(1, 0.25 + 2.75 * (0.5 - Math.abs(cursor - active)))
      }
      if (readout !== null && readout > 0) {
        ctx.beginPath()
        arc(0, crown, 0, 0.42, PI, (-tau * readout) / 100, 100)
        ctx.lineWidth = 3 * unit
        ctx.strokeStyle = '#ffd3a6'
        ctx.stroke()
      }
      const size = min(0.135 * scale, 0.11 * height)
      ctx.fillStyle = '#f6f4f2'
      ctx.font = '350 ' + size + 'px "Exo 2", sans-serif'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      ctx.fillText(readout === null ? '—' : String(readout), cx, center.y - size * 0.1)
      ctx.globalAlpha = 1
      ctx.fillStyle = '#c8d4e4'
      ctx.font = '500 ' + max(9, min(13, size * 0.32)) + 'px "Exo 2", sans-serif'
      ctx.fillText('C L O S E D', cx, center.y + size * 0.6)
      for (const column of columns) if (column.z >= 0) pillar(column)
      ctx.restore()
    },
  }
}
