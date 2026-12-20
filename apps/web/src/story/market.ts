import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { flash, harbor, atHundred, firstLoss, crossing, followerCount } from './benchmark'
import { sculpture, metalPlate } from './sculpture'
import { money } from '../shared'
import type { State } from './renderer'

const cream = '#f0c6a2',
  steel = '#c6d9e9',
  silver = '#e1e4eb'

const ease = (x: number, a: number, b: number) => T.MathUtils.smoothstep(x, a, b)

// Frames at z = 0 are six world units tall. Drawings share this unit system
// with the lens and the HTML overlay on both sides of a transition.
function studio(scene: T.Scene) {
  // Store the lattice once. Hardware bilinear filtering interpolates four
  // neighbors for each octave without computing 16 sines per fragment.
  const lattice = new Uint8Array(128 * 128)
  for (let i = 0; i < lattice.length; i++) {
    const hash = Math.sin(((i % 128) - 64) * 23.73 + ((i >> 7) - 64) * 98.84) * 4153.4
    lattice[i] = Math.round((hash - Math.floor(hash)) * 255)
  }
  const noise = new T.DataTexture(lattice, 128, 128, T.RedFormat)
  noise.minFilter = noise.magFilter = T.LinearFilter
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.needsUpdate = true
  const plane = new T.PlaneGeometry(2, 2)
  const material = new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uNoise: { value: noise },
      uTime: { value: 0 },
      uMode: { value: 0 },
    },
    vertexShader: `varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: `
   varying vec2 vUv;
   uniform float uTime,uMode;
   uniform sampler2D uNoise;
   float noise(vec2 p){
     vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
     return texture2D(uNoise,(i+f+64.5)/128.).r;
   }
   void main(){
     vec2 p=vUv-.5;
     vec2 sampleAt=vec2(p.x*4.+p.y,p.y*3.)+vec2(.025*uTime,1.+uMode);
     float smoke=.48*noise(sampleAt)+.27*noise(sampleAt*2.18)+.14*noise(sampleAt*4.6)+.08*noise(sampleAt*9.3);
     float bank=.52+.48*cos(p.y*6.+p.x*3.9+smoke*2.);
     float edge=smoothstep(.06,.65,length(p*vec2(1.,.84)));
     float light=.008+.145*bank*edge*(smoke+.16)+.028*smoke;
     vec3 color=light*mix(vec3(.83,.9,1.),vec3(1.,.90,.85),vUv.x);
     gl_FragColor=vec4(color,1.);
   }`,
  })
  const back = new T.Mesh(plane, material)
  back.frustumCulled = false
  back.renderOrder = -100
  scene.add(back)
  const dots = []
  for (let i = 0; i < 680; i++) {
    dots.push(
      (((i * 0.61803399) % 1) - 0.5) * 18,
      (((i * 0.2632197) % 1) - 0.5) * 10,
      (((i * 0.755877) % 1) - 0.5) * 6,
    )
  }
  const dust = new T.BufferGeometry()
  dust.setAttribute('position', new T.Float32BufferAttribute(dots, 3))
  const motes = new T.Points(
    dust,
    new T.PointsMaterial({
      size: 0.012,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      color: silver,
    }),
  )
  scene.add(motes)
  return (time: number, index: number) => {
    material.uniforms.uTime.value = time
    material.uniforms.uMode.value = index
    motes.rotation.z = time * 0.007
    motes.position.y = 0.17 * Math.sin(time * 0.23)
  }
}

function label(text: string, color: string, height: number, backed = false) {
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')!
  c.height = 192
  c.width = Math.ceil(100 * text.length + 110)
  ctx.scale(2, 2)
  if (backed) {
    ctx.fillStyle = 'rgba(20,21,25,.92)'
    ctx.beginPath()
    ctx.roundRect(0, 0, c.width / 2, 96, 18)
    ctx.fill()
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.font = '500 68px "Exo 2", sans-serif'
  ctx.fillText(text, c.width / 4, c.height / 4)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const out = new T.Sprite(
    new T.SpriteMaterial({
      map,
      transparent: true,
      depthWrite: false,
      depthTest: !backed,
    }),
  )
  if (backed) out.renderOrder = 5
  out.scale.set((c.width / c.height) * height, height, 1)
  return out
}
function frame(width: number, height: number, depth: number, color: string, opacity: number) {
  const envelope = new T.BoxGeometry(width, height, depth)
  const edges = new T.EdgesGeometry(envelope)
  envelope.dispose()
  return new T.LineSegments(edges, new T.LineBasicMaterial({ color, opacity, transparent: true }))
}

function signal(parent: T.Group, phone: boolean) {
  const stream = sculpture(parent, false, phone)
  return (s: State, aspect: number) => {
    const t = s.stops[0]
    const push = ease(t, 0.18, 0.97)
    stream(s.time + push * 4, Math.min(4.55, Math.max(aspect * 2.15, 2.23)))
    parent.position.set(0, 0.2 - push * 0.62, 1.3 * push)
    parent.rotation.set(
      -0.13 + 0.09 * Math.sin(s.time * 0.18) + 0.29 * push,
      -0.22 + 0.08 * Math.sin(s.time * 0.23) + 0.6 * push,
      -0.15 - 0.96 * push,
    )
    parent.scale.set(aspect < 0.73 ? 0.81 : 1, aspect < 0.73 ? 1.02 : 1, 1)
  }
}
function orderBook(parent: T.Group) {
  const book = new T.Group()
  parent.add(book)
  const plate = new RoundedBoxGeometry(3.15, 0.2, 2.1, 3, 0.074)
  const face = metalPlate(steel)
  const warm = metalPlate(cream)
  const rows = Array.from({ length: 6 }, (_, i) => {
    const group = new T.Group()
    group.add(new T.Mesh(plate, i < 3 ? face : warm))
    group.add(frame(3.12, 0.19, 2.07, i < 3 ? steel : cream, 0.58))
    const slice = i % 3
    const strategy = i < 3 ? harbor : flash
    const ask = strategy.signal.entry.asks[slice]
    const price = money(BigInt(ask.price))
    const text = label(
      price + ' × ' + Number(ask.size).toLocaleString('en-US'),
      i < 3 ? steel : cream,
      0.195,
      true,
    )
    text.position.set(0, 0.012, 1.11)
    group.add(text)
    const pane = new T.Mesh(
      new T.BoxGeometry(3.07, 0.03, 0.023),
      new T.MeshBasicMaterial({ color: i < 3 ? steel : cream }),
    )
    pane.position.set(0, 0, 1.053)
    group.add(pane)
    book.add(group)
    return { group, pane }
  })
  const tickets = new T.InstancedMesh(
    new T.BoxGeometry(0.054, 0.065, 0.35),
    new T.MeshBasicMaterial({ color: silver }),
    80,
  )
  const matrix = new T.Matrix4()
  const cool = new T.Color(steel),
    warmTone = new T.Color(cream),
    tint = new T.Color()
  book.add(tickets)
  const ring = new T.Mesh(
    new T.RingGeometry(2.3, 2.31, 140),
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      color: steel,
      transparent: true,
      opacity: 0.48,
    }),
  )
  ring.rotation.x = Math.PI / 2
  ring.position.y = -1.98
  book.add(ring)
  return (s: State, aspect: number) => {
    const p = s.stops[1],
      small = aspect < 1.14
    const spin = ease(p, 0.12, 0.81)
    const zoom = ease(p, 0.73, 1)
    parent.position.set(small ? 0 : 1.48 * aspect, small ? 0.66 : 0.02, 0.34 * zoom)
    book.scale.setScalar(Math.min(0.98, small ? Math.min(0.63, aspect * 1.1) : aspect * 0.63))
    book.rotation.set(
      0.24 + 0.09 * Math.sin(p * 6),
      -0.92 + s.bookAngle + 0.4 * spin,
      0.04 - 0.12 * spin,
    )
    for (const [i, { group, pane }] of rows.entries()) {
      group.position.y = (2.5 - i) * (0.54 + 0.12 * Math.sin(p * 3.14)) + (i < 3 ? 0.15 : -0.15)
      group.position.x = 0.045 * Math.sin(s.time * 1.2 + i) - Math.sin(p * 3.14) * 0.16 * (i - 2.5)
      const amount = 1 - 0.82 * ease(p, 0.22 + (i % 3) * 0.22, 0.53 + (i % 3) * 0.22)
      pane.scale.x = amount
      pane.position.x = 1.535 * (amount - 1)
    }
    for (let i = 0; i < tickets.count; i++) {
      const y = i % 6
      const f = (i * 0.618 + s.time * 0.29 + spin) % 1
      matrix.makeTranslation(
        ((i % 17) / 17) * 3 - 1.5,
        rows[y].group.position.y + 0.14,
        -1 - 4 * (1 - f),
      )
      tickets.setMatrixAt(i, matrix)
      tickets.setColorAt(i, tint.copy(y < 3 ? cool : warmTone).multiplyScalar(f))
    }
    tickets.instanceMatrix.needsUpdate = true
    if (tickets.instanceColor) tickets.instanceColor.needsUpdate = true
  }
}

function comparison(parent: T.Group) {
  const field = new T.Group()
  parent.add(field)
  const grid = new T.GridHelper(8, 20, 0xb7beca, 0x69717c)
  grid.position.y = -1.46
  field.add(grid)
  const point = (i: number, isFlash: boolean) =>
    new T.Vector3(
      (i - 10.5) * 0.382,
      Number((isFlash ? flash : harbor).at(i).net) * 0.005 - 0.26,
      isFlash ? 0.22 : -0.22,
    )
  const tracks = [true, false].map((isFlash) => {
    const tint = isFlash ? cream : steel
    const mat = new T.MeshBasicMaterial({ color: tint })
    const pts = Array.from({ length: 20 }, (_, i) => point(i + 1, isFlash))
    const path = new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.15)
    const line = new T.Mesh(new T.TubeGeometry(path, 190, 0.023, 8, false), mat)
    const light = new T.Mesh(
      new T.TubeGeometry(path, 190, 0.066, 8, false),
      new T.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
      }),
    )
    field.add(line, light)
    const marks = new T.InstancedMesh(new T.SphereGeometry(1, 12, 8), mat, pts.length)
    const floors = new T.InstancedMesh(
      new T.CylinderGeometry(0.007, 0.007, 1, 6),
      new T.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity: 0.46,
      }),
      pts.length,
    )
    const matrix = new T.Matrix4()
    function mark(i: number, scale: number) {
      const radius = (i === crossing - 1 ? 0.091 : 0.045) * scale
      marks.setMatrixAt(i, matrix.makeScale(radius, radius, radius).setPosition(pts[i]))
    }
    pts.forEach((p, i) => {
      mark(i, 1)
      const height = p.y + 1.46
      floors.setMatrixAt(i, matrix.makeScale(1, height, 1).setPosition(p.x, p.y - height / 2, p.z))
    })
    field.add(marks, floors)
    marks.computeBoundingSphere()
    floors.computeBoundingSphere()
    const tag = label(isFlash ? 'FLASH' : 'HARBOR', tint, 0.25)
    field.add(tag)
    return {
      distance: path.getLengths(190),
      pts,
      line,
      light,
      marks,
      floors,
      mark,
      tag,
      isFlash,
    }
  })
  const indicator = label('12', silver, 0.3)
  indicator.position.copy(point(crossing, false))
  indicator.position.y = -1.25
  indicator.position.z = 0.2
  field.add(indicator)
  return (s: State, aspect: number) => {
    const p = s.paths[2]
    const shrink = ease(p, 0.55, 0.88)
    const width = Math.min(0.98, aspect * 0.66)
    field.scale.set(width, width * (aspect < 0.84 ? 1.55 : 1), width)
    field.position.set(
      -shrink * 1.9 * aspect + 0.52 * (1 - shrink) * Math.min(1, aspect),
      (aspect < 0.84 ? -0.44 : -1.08) + shrink * 1.47,
      -2.6 * (1 - ease(p, 0, 0.22)) - shrink * 2.35,
    )
    field.rotation.set(0.26 + 0.14 * shrink, 0.53 - 0.78 * ease(p, 0, 0.39) + 0.7 * shrink, 0.025)
    const count = followerCount(s.paths)
    const n = Math.min(20, count)
    for (const { line, light, distance, pts, marks, floors, mark, tag, isFlash } of tracks) {
      const normalized = distance[10 * (n - 1)] / distance[190]
      const limit = Math.ceil(normalized * 190) * 48
      line.geometry.setDrawRange(0, limit)
      light.geometry.setDrawRange(0, limit)
      tag.position.copy(pts[n - 1])
      tag.position.y += isFlash && n >= 12 ? -0.32 : 0.32
      tag.position.x += 0.22
      if (marks.count !== n) mark(marks.count - 1, 1)
      marks.count = floors.count = n
      mark(n - 1, 1.16 + 0.15 * Math.sin(3 * s.time))
      marks.instanceMatrix.needsUpdate = true
    }
    indicator.visible = n >= crossing
  }
}
function crowd(parent: T.Group, phone: boolean) {
  const orders = new T.Group(),
    finale = new T.Group()
  parent.add(orders, finale)
  const ribbon = sculpture(finale, true, phone)
  const tile = new RoundedBoxGeometry(0.344, 0.344, 0.122, phone ? 1 : 2, 0.038)
  const tickets = new T.InstancedMesh(
    tile,
    new T.MeshStandardMaterial({ roughness: 0.4, metalness: 0.36 }),
    100,
  )
  const dot = new T.InstancedMesh(
    new T.SphereGeometry(0.046, phone ? 8 : 10, phone ? 6 : 8),
    new T.MeshBasicMaterial(),
    100,
  )
  const pivot = new T.Object3D()
  orders.add(tickets, dot)
  const sunlight = new T.DirectionalLight('#fff4e8', 2.4)
  sunlight.position.set(-2, 6, 4)
  parent.add(sunlight, new T.HemisphereLight('#e3eeff', '#777689', 1.45))
  const ring = new T.Mesh(new T.TorusGeometry(0.68, 0.038, 14, 108), metalPlate(cream))
  const chip = new T.Mesh(new T.CylinderGeometry(0.58, 0.58, 0.18, 64), metalPlate(cream))
  chip.rotation.x = Math.PI / 2
  const order = new T.Group()
  const tag = label('0' + firstLoss.rank, silver, 0.46)
  tag.position.z = 0.13
  order.add(chip, ring, tag)
  parent.add(order)
  for (let i = 0; i < 100; i++) {
    const r = flash.ranks[i]
    tickets.setColorAt(
      i,
      new T.Color(r.outcome === 'win' ? '#d3af92' : r.outcome === 'loss' ? '#886557' : '#36373c'),
    )
    dot.setColorAt(i, new T.Color(i < atHundred.filled ? '#ffe9d4' : '#626470'))
  }
  return (s: State, aspect: number) => {
    const p = s.paths[3]
    const release = ease(p, 0.14, 0.38)
    const end = ease(p, 0.77, 0.925)
    const small = aspect < 1.12
    const x = (s.origin.x - 0.5) * 6 * aspect,
      y = (s.origin.y - 0.5) * 6
    order.visible = release < 1
    order.position.set(x * (1 - release), y * (1 - release), 0)
    order.rotation.set(0.1, 0.26 * Math.cos(s.time * 0.64) + release * 6, 0)
    order.scale.setScalar((1 - release) * Math.min(1, aspect * 1.38))
    orders.visible = p > 0.13 && end < 1
    if (orders.visible) {
      orders.position.set(
        small ? 0 : -ease(p, 0.4, 0.61) * 1.24 * aspect,
        small ? 0.69 : 0.01,
        -3.2 * (1 - release) - end * 2.2,
      )
      orders.rotation.set(
        0.33 - 0.09 * release,
        -0.27 + 0.18 * Math.sin(s.time * 0.32) - end * 0.7,
        -0.15 + 0.08 * Math.sin(s.time * 0.19),
      )
      orders.scale.setScalar(
        (1 - end) * (small ? Math.min(0.69, aspect * 1.07) : Math.min(1.09, aspect * 0.58)),
      )
      for (let i = 0; i < 100; i++) {
        const a = ease(p, 0.14 + i * 0.0036, 0.24 + i * 0.0036)
        const z = i < atHundred.filled ? 0.36 + 0.06 * Math.cos(s.time * 1.9 + i * 0.45) : 0
        pivot.position.set(
          ((i % 10) - 4.5) * 0.404,
          (4.5 - Math.floor(i / 10)) * 0.404,
          z - (1 - a) * 4,
        )
        pivot.rotation.x = (1 - a) * -1.7
        pivot.scale.setScalar(a)
        pivot.updateMatrix()
        tickets.setMatrixAt(i, pivot.matrix)
        pivot.position.z += 0.067
        pivot.updateMatrix()
        dot.setMatrixAt(i, pivot.matrix)
      }
      tickets.instanceMatrix.needsUpdate = dot.instanceMatrix.needsUpdate = true
      tickets.frustumCulled = dot.frustumCulled = false
    }
    finale.visible = end > 0
    finale.position.set(0, 1.02, -4 * (1 - end))
    finale.rotation.set(-0.2, 0.15, 0.1)
    finale.scale.set(1, Math.max(0.01, end * 0.88), 1)
    ribbon(s.time, aspect * 3.35)
  }
}

export function makeMarket(i: number, phone: boolean) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(41.112, 1, 0.05, 60)
  const parent = new T.Group()
  scene.add(parent)
  const background = studio(scene)
  const update = [signal, orderBook, comparison, crowd][i](parent, phone)
  return {
    scene,
    camera,
    update(s: State) {
      const aspect = s.width / s.height
      if (camera.aspect !== aspect) {
        camera.aspect = aspect
        camera.updateProjectionMatrix()
      }
      const lock = i === 3 ? ease(s.paths[3], 0.14, 0.37) : 1
      const k = s.parallax ? lock : 0
      camera.position.set(
        0.51 * s.pointer.x * k,
        0.31 * s.pointer.y * k,
        8 + (i === 0 ? s.introZ * 0.84 : 0),
      )
      camera.lookAt(0, 0, 0)
      camera.rotateZ(0.025 * (s.lag.x - s.pointer.x) * k)
      background(s.time, i)
      update(s, aspect)
    },
  }
}
