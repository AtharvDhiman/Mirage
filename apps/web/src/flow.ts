const { sin, cos, PI, min, max } = Math
const turn = PI * 2
const clamp = (n: number) => max(0, min(n, 1))
function gloss(fold: number, pitch: number) {
  return (
    0.21 +
    0.35 * (0.5 + 0.5 * cos(fold * 2 - 0.6 + pitch * 0.7)) +
    0.36 * Math.pow(clamp(cos(fold * 2.3 + 1.45)), 12)
  )
}

// Two queues of orders seen edge-on. Each packet shares a section of the
// projected strip, so the thread lines and execution lights stay attached to
// the surface as its folds turn. The precise values live in the chart below.
export function canvasFlow(ctx: CanvasRenderingContext2D, mode: 'hero' | 'background' = 'hero') {
  const background = mode === 'background'
  const count = background ? 72 : 128
  const strands = background ? 15 : 23
  const first = background ? 2 : 4,
    last = strands - first - 1,
    mid = (strands - 1) / 2
  // Only the outer threads flutter. The rest have a fixed displacement
  // across every fold. Skip unused interior samples on the hero mesh.
  const threads = Array.from({ length: strands }, (_, j) => {
    const v = ((j - first) / (last - first)) * 2 - 1
    return {
      j,
      v,
      flare: Math.sign(v) * max(0, Math.abs(v) - 1),
      dy: 0.018 * v * v,
      dz: 0.03 * sin(v * PI),
    }
  }).filter(({ j }) => j <= first || j >= last || j === mid || j % 2 === 0)
  const lanes = ['#f0c6a2', '#c6d9e9']
  // Both halves meet in silver at the crossing of the continuous loop.
  const silver = [230, 230, 232]
  const alloy = [
    [240, 198, 162],
    [198, 217, 233],
  ].map((rgb) =>
    Array.from(
      { length: 33 },
      (_, i) =>
        'rgb(' + rgb.map((c, k) => Math.round(c + ((silver[k] - c) * i) / 32)).join(',') + ')',
    ),
  )
  const bands = lanes.map((color, lane) =>
    Array.from({ length: count + 1 }, (_, i) => ({
      i,
      color,
      lane,
      x: new Float32Array(strands),
      y: new Float32Array(strands),
      z: 0,
      gloss: 0,
      weight: 0,
      alpha: 1,
    })),
  )
  const facets = bands.flat().filter((s) => s.i < count)
  // Stable seeds keep the stopped and reduced-motion frames reproducible.
  let seed = 137
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const particles = Array.from({ length: background ? 144 : 440 }, () => ({
    x: random(),
    y: random(),
    z: random(),
    phase: random() * turn,
  }))
  return (
    width: number,
    height: number,
    time: number,
    bias: number,
    crowd: number,
    mx: number,
    my: number,
    weights: readonly number[],
  ): void => {
    if (width <= 0 || height <= 0) return
    const [compare, lab, evidence, history, method] = weights
    const open = compare + lab + history
    // Fade detached strip ends while the path changes topology.
    const taper = clamp(6 * (1 - max(open, evidence, method)))
    const t = time
    const small = width < 360
    const span = min(height * 0.9, width * 0.46)
    const pitch = 0.13 * sin(t * 0.37) - 0.35 * my
    const yaw = 0.095 * cos(t * 0.29) + 0.14 * mx
    const coY = cos(yaw),
      siY = sin(yaw),
      coX = cos(pitch),
      siX = sin(pitch)
    const lens = span * 6.1
    const cx = width * 0.52,
      cy = height * 0.5
    const weight = small ? 0.7 : 1
    const stack = 1 + 0.21 * crowd
    ctx.clearRect(0, 0, width, height)
    // All views share two strips. Blend each strip's centre and transverse
    // direction in world space, then project and depth-sort just once.
    for (const band of bands) {
      for (const s of band) {
        const side = s.lane === 0 ? 1 : -1
        const f = s.i / count
        const u = f - 0.5
        const a = f * turn
        let x = open * u * width * 1.12
        let y = 0,
          z = 0,
          dx = 0,
          dy = 0,
          dz = 0,
          light = 0
        const bend = u * 8.6 + t * 0.32
        if (compare) {
          // Separate queues compete for the foreground as the lead changes.
          const wave = bend + 0.5 * sin(bend * 0.82) + bias * 0.18
          const fold = 1.85 * bend + 0.68 * t + side * (0.92 + crowd * 0.5)
          const radius =
            compare * (0.118 + 0.032 * crowd) * (1 + 0.15 * sin(2.5 * bend + side * 0.91))
          y += compare * (side * (0.214 + 0.022 * crowd) * sin(wave) + 0.06 * cos(2 * bend + 0.6))
          z += compare * side * (0.37 * cos(wave) + 0.16 * bias)
          dx -= radius * (0.2 + 0.25 * side * cos(wave))
          dy += radius * cos(fold)
          dz += radius * sin(fold)
          light += compare * gloss(fold, siX)
        }
        if (lab) {
          // Paired trials on a rotating double helix.
          const phase = (small ? 1.62 : 2.25) * turn * u + 0.64 * t + 0.18 * bias
          const h = side * cos(phase)
          const v = side * sin(phase)
          const radius = 0.076 * lab * stack
          y += lab * (0.286 * v + 0.03 * sin(phase * 0.45))
          z += lab * 0.36 * h
          dx -= radius * h * 0.52
          dy += radius * (0.78 + 0.21 * v)
          dz += radius * 0.92 * v
          light += lab * gloss(phase * 0.68 + t * 0.15 + side * 0.54, siX)
        }
        if (evidence) {
          // Two links pass alternately over and under each other at their
          // intersections, like the receipt and its source observation.
          const h = sin(a),
            v = cos(a)
          const tilt = 0.07 * sin(0.43 * t) - 0.076 * side
          const fold = a * 2 + side * 0.57 + t * 0.41
          const radius = evidence * 0.096 * stack * (0.86 + 0.23 * cos(fold))
          x += evidence * width * (0.215 * h - 0.124 * side)
          y += evidence * (0.292 * v + tilt * h)
          z += evidence * (0.32 * side * v + 0.08 * h)
          dx += radius * h * 1.15
          dy += radius * v
          dz += radius * sin(fold)
          light += evidence * gloss(fold, siX)
        }
        if (history) {
          // Receding layers of successive order-book snapshots.
          const phase = u * 12 + t * 0.33 - side * 0.28
          const ridge = 0.13 * sin(phase) + 0.064 * cos(phase * 2.1) + 0.054 * sin(phase * 3.14)
          x -= history * side * span * 0.06
          y += history * (side * 0.11 + ridge - 0.096 * u)
          z += history * (side * 0.17 + 0.08 * cos(phase))
          dx -= history * 0.19
          dy += history * 0.096 * stack
          dz += history * 0.118
          light += history * gloss(phase * 0.68 + t * 0.22, siX)
        }
        if (method) {
          // Each strip traces half the closed replay cycle. End positions,
          // tangents and depth meet at the centre of the figure eight.
          const h = side * sin(a * 0.5),
            v = side * cos(a * 0.5)
          const fold = 2 * a + 0.68 * t
          const radius = method * 0.111 * stack * (0.85 + 0.24 * sin(fold))
          x += method * width * 0.317 * h
          y += method * (0.26 * sin(a) + 0.07 * h * cos(t * 0.39))
          z += method * 0.365 * v
          dx -= radius * 1.3 * cos(a)
          dy += radius * v
          dz += radius * 0.83 * sin(fold)
          light += method * gloss(fold, siX)
        }
        const edge = clamp(1 - 9 * min(f, 1 - f))
        const joint = method * edge * edge
        s.alpha = 1 - taper * edge
        s.color = alloy[s.lane][Math.round(32 * joint)]
        s.gloss = light * (1 - joint) + 0.68 * joint
        s.weight = (0.83 + 0.14 * bias * side * (1 - joint)) * (0.83 + 0.25 * z)
        s.z = z * coX * coY + y * siX - (x * siY) / span
        const halo = bend * open + a * (evidence + method)
        const flutter = 0.055 * sin(halo + t * 0.6)
        for (const thread of threads) {
          const { j, v, flare } = thread
          const across = flare ? v + flare * (0.5 + 0.8 * sin(halo + j * 0.13 + t * 0.25)) : v
          const localX = x + across * dx * span
          const localY = (y + across * dy + flare * flutter + thread.dy) * span
          const localZ = (z + across * dz + thread.dz) * span
          const rx = localX * coY + localZ * siY
          const rz = localZ * coY - localX * siY
          const k = lens / (lens - rz * coX - localY * siX)
          s.x[j] = cx + rx * k
          s.y[j] = cy + (localY * coX - rz * siX) * k
        }
      }
    }
    if (lab) {
      ctx.strokeStyle = '#eff2f8'
      ctx.fillStyle = '#eff2f8'
      ctx.lineWidth = weight
      for (let i = 0; i < count; i += small ? 9 : 5) {
        const front = bands[0][i],
          back = bands[1][i]
        ctx.globalAlpha = front.alpha * lab * (0.38 + 0.22 * sin(i * 0.24 - t * 1.18))
        ctx.beginPath()
        ctx.moveTo(front.x[mid], front.y[mid])
        ctx.lineTo(back.x[mid], back.y[mid])
        ctx.stroke()
        const u = 0.5 + 0.44 * cos(i * 0.26 + t * 0.81)
        const x = front.x[mid] * u + back.x[mid] * (1 - u)
        const y = front.y[mid] * u + back.y[mid] * (1 - u)
        ctx.fillRect(x - weight, y - weight, 2 * weight, 2 * weight)
      }
    }
    if (history) {
      ctx.lineWidth = weight
      for (let layer = 1; layer <= 5; layer++) {
        ctx.globalAlpha = history * open * (0.55 - 0.08 * layer)
        ctx.strokeStyle = lanes[layer % 2]
        ctx.beginPath()
        for (const s of bands[1]) {
          const x = s.x[first] + span * layer * 0.075
          const y = s.y[first] - span * layer * 0.035
          ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    }
    // Offset the pulse phases of the two queues. More followers means
    // shorter gaps between the printed edges of consecutive packets.
    facets.sort((a, b) => a.z - b.z)
    const packet = max(2, Math.round(7 - 5 * crowd))
    for (const s of facets) {
      const next = bands[s.lane][s.i + 1]
      const light = s.gloss * s.weight
      const pulse = Math.pow(
        0.5 + 0.5 * cos((5 * turn * s.i) / count - t * 2.1 + s.lane * PI * (1 - method)),
        12,
      )
      const engraving = s.i % packet === 0
      ctx.beginPath()
      ctx.moveTo(s.x[first], s.y[first])
      ctx.lineTo(next.x[first], next.y[first])
      ctx.lineTo(next.x[last], next.y[last])
      ctx.lineTo(s.x[last], s.y[last])
      ctx.closePath()
      ctx.globalAlpha = s.alpha * 0.85
      ctx.fillStyle = '#19181a'
      ctx.fill()
      ctx.fillStyle = s.color
      ctx.globalAlpha = s.alpha * clamp(light * 0.9 + pulse * 0.22)
      ctx.fill()
      ctx.beginPath()
      for (let j = 0; j < strands; j++) {
        if (j % 2 && j > first && j < last) continue
        ctx.moveTo(s.x[j], s.y[j])
        ctx.lineTo(next.x[j], next.y[j])
      }
      ctx.globalAlpha = s.alpha * clamp(0.16 + light * 0.55 + pulse * 0.22)
      ctx.strokeStyle = s.color
      ctx.lineWidth = 0.7 * weight
      ctx.stroke()
      ctx.beginPath()
      for (const j of [first, last]) {
        ctx.moveTo(s.x[j], s.y[j])
        ctx.lineTo(next.x[j], next.y[j])
      }
      if (engraving) {
        ctx.moveTo(s.x[first], s.y[first])
        ctx.lineTo(s.x[last], s.y[last])
      }
      ctx.lineWidth = weight
      ctx.strokeStyle = light > 0.45 ? '#fff' : s.color
      ctx.globalAlpha = s.alpha * clamp(0.32 + light * 0.72)
      ctx.stroke()
    }
    // A sparse halo of individual order points breaks up the silhouette.
    const dots = particles.length * (small ? 0.24 : 0.5) * (1 + crowd)
    for (let i = 0; i < dots; i++) {
      const m = particles[i]
      const offset = m.x + t * (0.028 + m.z * 0.025)
      const u = offset - Math.floor(offset)
      const s = bands[i % 2][Math.floor(u * count)]
      const j = i % 4 < 2 ? 1 : strands - 2
      const r = (0.36 + m.z ** 5 * 1.45) * weight
      const y = s.y[j] + span * (m.y - 0.5) * (0.125 + 0.2 * m.z)
      ctx.globalAlpha = s.alpha * clamp(0.32 + 0.3 * sin(m.phase + t * 0.65) + 0.25 * m.z)
      ctx.fillStyle = m.z > 0.97 ? '#ffffff' : s.color
      ctx.beginPath()
      ctx.arc(s.x[j], y, r, 0, turn)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
}
