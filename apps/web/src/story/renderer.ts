import * as THREE from 'three'
import { makeMarket } from './market'
import { Compositor } from './compositor'
export interface State {
  width: number
  height: number
  time: number
  dt: number
  stops: number[]
  paths: number[]
  index: number
  progress: number
  origin: THREE.Vector2
  introZ: number
  bookAngle: number
  pointer: THREE.Vector2
  lag: THREE.Vector2
  parallax: boolean
}
export interface Visual {
  resize: (w: number, h: number) => void
  splat: (x: number, y: number, dx: number, dy: number) => void
  render: (s: State) => void
  dispose: () => void
}
function clearScenes(scenes: ReturnType<typeof makeMarket>[]) {
  const materials = new Set<THREE.Material>()
  scenes.forEach(({ scene }) =>
    scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose()
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.Points ||
        obj instanceof THREE.Line ||
        obj instanceof THREE.Sprite
      ) {
        obj.geometry.dispose()
        for (const material of Array.isArray(obj.material) ? obj.material : [obj.material])
          materials.add(material)
      }
    }),
  )
  for (const material of materials) {
    if (material instanceof THREE.SpriteMaterial && material.map) material.map.dispose()
    material.dispose()
  }
}

export function createWorld(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  still: boolean,
): Visual {
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, alpha: false })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping
  const composer = new Compositor(renderer)
  const vignettes = [0.43, 0.45, 0.42, 0.47]
  const info = context.getExtension('WEBGL_debug_renderer_info')
  const software =
    info &&
    /swiftshader|llvmpipe|software|basic render/i.test(
      context.getParameter(info.UNMASKED_RENDERER_WEBGL),
    )
  let phone = innerWidth < 744
  const generate = () => vignettes.map((_, i) => makeMarket(i, phone))
  let scenes = generate()
  return {
    resize(width, height) {
      if (phone !== width < 744) {
        phone = width < 744
        clearScenes(scenes)
        scenes = generate()
      }
      // Software WebGL can shade several million fragments per frame even at 1x.
      const budget = software ? (still ? 1100000 : 560000) : 5200000
      const ratio = Math.min(
        devicePixelRatio,
        phone ? 1.75 : 1.5,
        Math.sqrt(budget / (width * height)),
      )
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
      composer.resize(canvas.width, canvas.height)
    },
    splat: (x, y, dx, dy) => composer.splat(x, y, dx, dy),
    render(s) {
      const { index, progress } = s
      const next = progress > 0 && index < 3 ? index + 1 : null
      scenes[index].update(s)
      if (next !== null) scenes[next].update(s)
      const fade = THREE.MathUtils.lerp(vignettes[index], vignettes[next ?? index], progress)
      composer.render(
        scenes[index].scene,
        scenes[index].camera,
        next === null ? null : scenes[next].scene,
        next === null ? null : scenes[next].camera,
        index,
        progress,
        s.time,
        s.origin,
        fade,
      )
    },
    dispose() {
      clearScenes(scenes)
      composer.dispose()
      renderer.dispose()
    },
  }
}
