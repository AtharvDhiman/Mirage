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
    if (material instanceof THREE.ShaderMaterial) material.uniforms.uNoise?.value.dispose()
    material.dispose()
  }
}

export function createWorld(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  still: boolean,
): Visual | undefined {
  const info = context.getExtension('WEBGL_debug_renderer_info')
  const software =
    info &&
    /swiftshader|llvmpipe|software|basic render/i.test(
      context.getParameter(info.UNMASKED_RENDERER_WEBGL),
    )
  // CPU-emulated WebGL can stall the main thread for hundreds of milliseconds
  // per wipe. Use the projected Canvas scenes there for animated playback.
  if (software && !still) return
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    antialias: false,
    alpha: false,
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping
  const vignettes = [0.43, 0.45, 0.42, 0.47]
  const economical = Boolean(software) || navigator.hardwareConcurrency <= 4
  const composer = new Compositor(renderer, economical)
  let budget = software ? 1100000 : economical ? 960000 : 2000000
  const minimum = economical ? 450000 : 825000
  let samples = 0,
    duration = 0
  let phone = innerWidth < 744
  const generate = () => vignettes.map((_, i) => makeMarket(i, phone || economical))
  let scenes = generate()
  const warm = !still && phone && context.getExtension('KHR_parallel_shader_compile')
  let pending = 1
  function resize(width: number, height: number) {
    if (phone !== width < 744) {
      phone = width < 744
      clearScenes(scenes)
      scenes = generate()
    }
    const ratio = Math.min(
      devicePixelRatio,
      phone ? 1.75 : 1.5,
      Math.sqrt(budget / (width * height)),
    )
    renderer.setDrawingBufferSize(width, height, ratio)
    composer.resize(canvas.width, canvas.height)
  }
  return {
    resize,
    splat: (x, y, dx, dy) => composer.splat(x, y, dx, dy),
    render(s) {
      // Downshift only on sustained slow frames. Never resize in response to
      // an isolated shader compile, idle tab or a single missed refresh.
      if (s.dt && canvas.width * canvas.height > minimum * 1.05) {
        duration += s.dt
        if (++samples >= 32) {
          if (duration > 1.04) {
            budget = Math.max(minimum, canvas.width * canvas.height * 0.68)
            resize(s.width, s.height)
          }
          duration = samples = 0
        }
      }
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
      // Submit one chapter per intro frame on phones that compile shaders
      // in parallel. Do not wait for compilation or delay the first paint.
      if (warm && !index && !progress && pending < scenes.length && s.time < 0.8) {
        const chapter = scenes[pending]
        chapter.update(s)
        composer.prepareChapter(chapter.scene, chapter.camera, pending++)
      }
    },
    dispose() {
      clearScenes(scenes)
      composer.dispose()
      renderer.dispose()
    },
  }
}
