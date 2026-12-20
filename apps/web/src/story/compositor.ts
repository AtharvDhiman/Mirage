import * as THREE from 'three'

// One oversized triangle covers the viewport without a diagonal seam.
const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = 0.5 + 0.5 * position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const transition = `
  varying vec2 vUv;
  uniform sampler2D uFrom, uTo;
  uniform float uProgress, uAspect, uTime;
  uniform vec2 uOrigin;
`

const circle =
  transition +
  `
  uniform float uRevealSmoothness;
  void main() {
    vec3 a = texture2D(uFrom, vUv).rgb;
    vec3 b = texture2D(uTo, vUv).rgb;
    float luma = dot(a, vec3(0.2126, 0.7152, 0.0722));
    float softness = uRevealSmoothness - (1.0 - luma) * 0.3;
    float dist = length((vUv - 0.5) * vec2(uAspect, 1.0));
    float end = length(vec2(0.5)) * max(uAspect, 1.0);
    float r = mix(-uRevealSmoothness, end + uRevealSmoothness, uProgress);
    float reveal = 1.0 - smoothstep(r - softness, r + softness, dist);
    gl_FragColor = vec4(mix(a, b, reveal), 1.0);
  }
`

const wipe =
  transition +
  `
  uniform float uAngle, uLineAnimationDuration;
  void main() {
    vec2 mirrorUV = vec2(-(1.0 - vUv.x), vUv.y);
    float angle = mix(uAngle, 0.0, clamp(uProgress / uLineAnimationDuration, 0.0, 1.0));
    float c = cos(angle), s = sin(angle);
    vec2 coords = mat2(c, -s, s, c) * mirrorUV;
    float reveal = 1.0 - smoothstep(-0.001, 0.001, coords.y - uProgress);
    gl_FragColor = mix(texture2D(uFrom, vUv), texture2D(uTo, vUv), reveal);
  }
`

const magnifier =
  transition +
  `
  uniform float uRevealSmoothness, uDistortionToAmount, uDistortionExponent, uBeginUndistort;
  uniform float uNoiseScale, uNoiseStrength, uNoiseSpeed;
  uniform float uZoomMaxScale, uZoomMinScale, uZoomRadiusEndPoint;
  uniform float uRippleAmplitude, uRippleSpeed, uRippleFrequency, uRipplePadding;
  uniform float uRippleSmoothness, uStartUnripple, uRippleStart, uRippleShakeEnd, uRippleShakeAmount;
  void main() {
    vec2 delta = vUv - uOrigin;
    float len = length(delta * vec2(uAspect, 1.0));
    float p = uProgress;
    float corner = length(max(uOrigin, 1.0 - uOrigin));
    float r = p * corner * max(uAspect, 1.0);
    float mask = smoothstep(r - 2.0 * uRevealSmoothness, r - uRevealSmoothness, len);
    vec2 fromUv = uOrigin + delta * mix(1.0, 1.0 / uZoomMaxScale, p);

    // Both the pinch and noise must vanish before handing off to the unwarped scene.
    float radius = clamp(len / max(r, 0.00001), 0.0, 1.0);
    float noise = sin(len * uNoiseScale + uTime * uNoiseSpeed) * uNoiseStrength;
    float strength = clamp((1.0 - p) / (1.0 - uBeginUndistort), 0.0, 1.0);
    float pinch = strength * (uDistortionToAmount + noise) * pow(1.0 - radius, uDistortionExponent);
    float zoom = mix(mix(uZoomMinScale, 1.0, p), 1.0, radius / uZoomRadiusEndPoint);
    float amplitude = uRippleAmplitude * smoothstep(0.0, uRippleStart, p)
      * (1.0 - smoothstep(uStartUnripple, 1.0, p));
    amplitude *= smoothstep(0.0, uRipplePadding, len)
      * smoothstep(uRipplePadding, uRipplePadding + uRippleSmoothness, r - len);
    float shake = uRippleShakeAmount * max(1.0 - p / uRippleShakeEnd, 0.0);
    float ripple = cos(len * uRippleFrequency - uTime * uRippleSpeed + shake) * amplitude;
    vec2 toUv = uOrigin + delta * (zoom * (1.0 - pinch) + ripple / max(len, 0.00001));
    gl_FragColor = mix(texture2D(uFrom, fromUv), texture2D(uTo, toUv), 1.0 - mask);
  }
`

// Most devices use signed RG16F for velocity and R16F for pressure/divergence.
// On devices without renderable half floats, store two signed values in RGBA8.
const field = `
  varying vec2 vUv;
  uniform sampler2D uVelocity, uPressure, uDivergence;
  uniform vec2 uTexel;
  uniform bool uHasFlow;
  vec2 readField(sampler2D source, vec2 point) {
    vec4 data = texture2D(source, point);
    #ifdef PACK_FIELD
      return ((data.rg * 256.0 + data.ba) * 255.0 - 32768.0) / 64.0;
    #else
      return data.rg;
    #endif
  }
  vec4 writeField(vec2 value) {
    #ifdef PACK_FIELD
      vec2 code = clamp(sign(value) * floor(abs(value) * 64.0) + 32768.0, 0.0, 65535.0);
      return vec4(floor(code / 256.0), mod(code, 256.0)) / 255.0;
    #else
      return vec4(value, 0.0, 1.0);
    #endif
  }
`

const batchSize = 8
const advect =
  field +
  `
  uniform float uAspect, uDt, uDissipation;
  uniform vec4 uSplats[${batchSize}];
  uniform int uCount;
  void main() {
    vec2 v = vec2(0.0);
    if (uHasFlow) {
      vec2 back = vUv - uDt * uTexel * readField(uVelocity, vUv);
      v = readField(uVelocity, back) * uDissipation;
    }
    for (int i = 0; i < ${batchSize}; i++) {
      if (i >= uCount) break;
      vec2 delta = (vUv - uSplats[i].xy) * vec2(uAspect, 1.0);
      v += uSplats[i].zw * exp(-dot(delta, delta) / (0.049 * 0.049));
    }
    gl_FragColor = writeField(v);
  }
`

const divergence =
  field +
  `
  void main() {
    vec2 center = readField(uVelocity, vUv);
    vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
    float left = vUv.x < dx.x ? -center.x : readField(uVelocity, vUv - dx).x;
    float right = vUv.x > 1.0 - dx.x ? -center.x : readField(uVelocity, vUv + dx).x;
    float down = vUv.y < dy.y ? -center.y : readField(uVelocity, vUv - dy).y;
    float up = vUv.y > 1.0 - dy.y ? -center.y : readField(uVelocity, vUv + dy).y;
    gl_FragColor = writeField(vec2(0.5 * (right - left + up - down), 0.0));
  }
`

const neighbors =
  field +
  `
  vec4 pressures() {
    vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
    return vec4(readField(uPressure, vUv - dx).x, readField(uPressure, vUv + dx).x,
                readField(uPressure, vUv - dy).x, readField(uPressure, vUv + dy).x);
  }
`

const jacobi =
  neighbors +
  `
  uniform float uDecay;
  void main() {
    float sum = uDecay > 0.0 ? dot(pressures(), vec4(uDecay)) : 0.0;
    float pressure = 0.25 * (sum - readField(uDivergence, vUv).x);
    gl_FragColor = writeField(vec2(pressure, 0.0));
  }
`

const subtractGradient =
  neighbors +
  `
  void main() {
    vec4 p = pressures();
    vec2 gradient = 0.5 * (p.yw - p.xz);
    gl_FragColor = writeField(readField(uVelocity, vUv) - gradient);
  }
`

const finish =
  field +
  `
  uniform sampler2D uImage;
  uniform float uTime, uVignette;
  float grain(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  vec3 softLight(vec3 color, float gray) {
    vec3 d = mix(((16.0 * color - 12.0) * color + 4.0) * color,
                 sqrt(color), step(vec3(0.25), color));
    return color + (2.0 * gray - 1.0) * (gray < 0.5 ? color * (1.0 - color) : d - color);
  }
  void main() {
    vec2 velocity = uHasFlow ? readField(uVelocity, vUv) : vec2(0.0);
    float speed = length(velocity);
    vec2 d = vUv - 0.5 - 0.02 * velocity / max(speed, 1.0);
    // Sample the centroid of each spectral band in three taps.
    vec2 shear = d * (0.008 * 1.35 * dot(d, d));
    vec2 center = 0.5 + d;
    vec3 color = vec3(texture2D(uImage, center - 0.25 * shear).r,
                      texture2D(uImage, center - 0.50 * shear).g,
                      texture2D(uImage, center - 0.75 * shear).b) + min(speed, 1.0) * 0.035;
    color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
    float edge = smoothstep(0.2, 0.85, length(vUv - 0.5) * 1.15);
    color = mix(color, vec3(14.0, 13.0, 15.0) / 255.0, edge * uVignette);
    float noise = grain(vec3(gl_FragCoord.xy, uTime));
    gl_FragColor = vec4(mix(color, softLight(color, noise), 0.092), 1.0);
  }
`

type Target = THREE.WebGLRenderTarget
const sampler = () => new THREE.Uniform<THREE.Texture | null>(null)

export class Compositor {
  private readonly renderer: THREE.WebGLRenderer
  private readonly camera = new THREE.Camera()
  private readonly triangle: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly scenes: Target[]
  private readonly merged: Target
  private readonly velocity: Target[]
  private readonly pressure: Target[]
  private readonly divergence: Target
  private readonly transitions: THREE.ShaderMaterial[]
  private readonly passes: Record<string, THREE.ShaderMaterial>
  private readonly shared = {
    uFrom: sampler(),
    uTo: sampler(),
    uImage: sampler(),
    uVelocity: sampler(),
    uPressure: sampler(),
    uDivergence: sampler(),
    uHasFlow: new THREE.Uniform(false),
    uOrigin: new THREE.Uniform(new THREE.Vector2()),
    uTexel: new THREE.Uniform(new THREE.Vector2()),
    uAspect: new THREE.Uniform(1),
    uProgress: new THREE.Uniform(0),
    uVignette: new THREE.Uniform(0),
    uTime: new THREE.Uniform(0),
    uDt: new THREE.Uniform(0),
    uDissipation: new THREE.Uniform(0),
    uDecay: new THREE.Uniform(0),
    uCount: new THREE.Uniform(0),
    uSplats: new THREE.Uniform(Array.from({ length: batchSize }, () => new THREE.Vector4())),
  }

  private count = 0
  private speed = 0
  private last = 0

  private readonly economical: boolean

  constructor(renderer: THREE.WebGLRenderer, economical: boolean) {
    this.economical = economical
    this.renderer = renderer
    const gl2 = renderer.capabilities.isWebGL2
    const ext = renderer.extensions
    const half =
      (gl2 && ext.has('EXT_color_buffer_float')) ||
      (ext.has('EXT_color_buffer_half_float') && (gl2 || ext.has('OES_texture_half_float_linear')))
    const target = (depthBuffer = false, format: THREE.PixelFormat = THREE.RGBAFormat) => {
      const filter = format === THREE.RedFormat ? THREE.NearestFilter : THREE.LinearFilter
      return new THREE.WebGLRenderTarget(1, 1, {
        depthBuffer,
        type: half ? THREE.HalfFloatType : THREE.UnsignedByteType,
        format: half && gl2 ? format : THREE.RGBAFormat,
        minFilter: filter,
        magFilter: filter,
        generateMipmaps: false,
      })
    }
    this.scenes = Array.from({ length: 2 }, () => target(true))
    this.merged = target()
    this.velocity = Array.from({ length: 2 }, () => target(false, THREE.RGFormat))
    this.pressure = Array.from({ length: 2 }, () => target(false, THREE.RedFormat))
    this.divergence = target(false, THREE.RedFormat)

    const pass = (name: string, fragmentShader: string, settings: Record<string, number> = {}) => {
      const uniforms: Record<string, THREE.IUniform> = { ...this.shared }
      for (const [key, value] of Object.entries(settings)) uniforms[key] = new THREE.Uniform(value)
      return new THREE.ShaderMaterial({
        name,
        vertexShader,
        fragmentShader,
        uniforms,
        defines: half ? {} : { PACK_FIELD: 1 },
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        toneMapped: false,
      })
    }
    this.transitions = [
      pass('Circle', circle, { uRevealSmoothness: 0.4 }),
      pass('TiltedWipe', wipe, { uAngle: 0.23, uLineAnimationDuration: 0.98 }),
      pass('Magnifier', magnifier, {
        uRevealSmoothness: 0.03,
        uDistortionToAmount: 0.6,
        uDistortionExponent: 2,
        uBeginUndistort: 0.35,
        uNoiseScale: 10,
        uNoiseStrength: 0.217,
        uNoiseSpeed: 1.793,
        uZoomMaxScale: 2,
        uZoomMinScale: 0.62,
        uZoomRadiusEndPoint: 0.457,
        uRippleAmplitude: 0.01,
        uRippleSpeed: 6,
        uRippleFrequency: 20,
        uRipplePadding: 0.02,
        uRippleSmoothness: 0.1,
        uStartUnripple: 0.7,
        uRippleStart: 0.2,
        uRippleShakeEnd: 0.5,
        uRippleShakeAmount: 10,
      }),
    ]
    this.passes = {
      advect: pass('Advection', advect),
      divergence: pass('Divergence', divergence),
      jacobi: pass('Jacobi', jacobi),
      gradient: pass('Projection', subtractGradient),
      finish: pass('Finish', finish),
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    )
    this.triangle = new THREE.Mesh(geometry, this.passes.finish)
    this.triangle.frustumCulled = false
    const size = renderer.getDrawingBufferSize(new THREE.Vector2())
    this.resize(size.x, size.y)
  }

  resize(width: number, height: number) {
    width = Math.max(1, Math.round(width))
    height = Math.max(1, Math.round(height))
    this.shared.uAspect.value = width / height
    for (const scene of this.scenes) scene.setSize(width, height)
    this.merged.setSize(width, height)
    const scale = Math.min(
      (this.economical ? 88 : 160) / Math.min(width, height),
      this.renderer.capabilities.maxTextureSize / Math.max(width, height),
    )
    const w = Math.max(1, Math.round(width * scale))
    const h = Math.max(1, Math.round(height * scale))
    if (this.divergence.width === w && this.divergence.height === h) return
    this.shared.uTexel.value.set(1 / w, 1 / h)
    for (const buffer of [...this.velocity, ...this.pressure, this.divergence]) buffer.setSize(w, h)
    this.speed = this.count = 0
    this.shared.uHasFlow.value = false
  }

  splat(x: number, y: number, dx: number, dy: number) {
    if ((!dx && !dy) || !Number.isFinite(x + y + dx + dy)) return
    // Reuse storage even on high-rate pointing devices. Limit stale input after a stall.
    const point = this.shared.uSplats.value[Math.min(this.count, batchSize - 1)]
    point.set(x, y, dx * 500, dy * 500)
    if (this.count < batchSize) this.count++
  }

  private draw(material: THREE.ShaderMaterial, destination: Target | null) {
    this.triangle.material = material
    this.renderer.setRenderTarget(destination)
    this.renderer.render(this.triangle, this.camera)
  }

  // Match the linear offscreen target used by the actual wipe. Compiling on
  // the default framebuffer would generate a second set of sRGB programs.
  prepareChapter(scene: THREE.Scene, camera: THREE.Camera, index: number) {
    const destination = this.renderer.getRenderTarget()
    const material = this.triangle.material
    try {
      this.renderer.setRenderTarget(this.scenes[0])
      this.renderer.compile(scene, camera)
      this.triangle.material = this.transitions[index - 1]
      this.renderer.compile(this.triangle, this.camera)
    } finally {
      this.triangle.material = material
      this.renderer.setRenderTarget(destination)
    }
  }

  private fluid(time: number) {
    const u = this.shared
    const elapsed = Math.max(0, time - this.last)
    this.last = time
    const dissipation = Math.pow(0.932, elapsed * 60)
    // Estimate the tail without a synchronous GPU readback. Once it drops below
    // a fraction of a pixel the next splat starts a fresh field.
    this.speed *= dissipation
    if (this.speed < 0.01) {
      u.uHasFlow.value = false
      u.uVelocity.value = u.uPressure.value = null
      if (!this.count) return
    }

    const warm = u.uHasFlow.value
    u.uDt.value = Math.min(elapsed, 0.05)
    u.uDissipation.value = dissipation
    // Advect once, folding in a batch of pointer events in the same draw.
    u.uCount.value = this.count
    for (let i = 0; i < this.count; i++) {
      const point = u.uSplats.value[i]
      this.speed = Math.min(500, this.speed + Math.hypot(point.z, point.w))
    }
    this.draw(this.passes.advect, this.velocity[1])
    this.velocity.reverse()
    u.uVelocity.value = this.velocity[0].texture
    u.uHasFlow.value = true
    this.count = 0
    this.draw(this.passes.divergence, this.divergence)
    u.uDivergence.value = this.divergence.texture
    // Multiplying the first stencil by the old pressure decay saves a separate pass.
    u.uDecay.value = warm ? Math.pow(0.991, elapsed * 60) : 0
    for (let i = 0; i < (this.economical ? 3 : 6); i++) {
      this.draw(this.passes.jacobi, this.pressure[1])
      this.pressure.reverse()
      u.uPressure.value = this.pressure[0].texture
      u.uDecay.value = 1
    }
    this.draw(this.passes.gradient, this.velocity[1])
    this.velocity.reverse()
    u.uVelocity.value = this.velocity[0].texture
  }

  render(
    from: THREE.Scene,
    cam: THREE.PerspectiveCamera,
    to: THREE.Scene | null,
    cam2: THREE.PerspectiveCamera | null,
    index: number,
    progress: number,
    time: number,
    origin: THREE.Vector2,
    vignette: number,
  ): void {
    const renderer = this.renderer
    const target = renderer.getRenderTarget()
    const clear = renderer.autoClear
    const u = this.shared
    u.uTime.value = time
    u.uOrigin.value.copy(origin)
    u.uProgress.value = progress
    u.uVignette.value = vignette
    try {
      renderer.autoClear = true
      const next = to && cam2 && index < 3 && progress > 0
      if (!next || progress < 1) {
        renderer.setRenderTarget(this.scenes[0])
        renderer.render(from, cam)
        u.uImage.value = this.scenes[0].texture
      }
      if (next) {
        renderer.setRenderTarget(this.scenes[1])
        renderer.render(to, cam2)
        u.uImage.value = this.scenes[1].texture
      }
      // All remaining passes overwrite their entire target.
      renderer.autoClear = false
      if (next && progress < 1) {
        u.uFrom.value = this.scenes[0].texture
        u.uTo.value = this.scenes[1].texture
        this.draw(this.transitions[index], this.merged)
        u.uImage.value = this.merged.texture
      }
      this.fluid(time)
      this.draw(this.passes.finish, null)
    } finally {
      renderer.autoClear = clear
      if (renderer.getRenderTarget() !== target) renderer.setRenderTarget(target)
    }
  }

  dispose() {
    for (const target of [
      ...this.scenes,
      this.merged,
      ...this.velocity,
      ...this.pressure,
      this.divergence,
    ])
      target.dispose()
    for (const pass of [...this.transitions, ...Object.values(this.passes)]) pass.dispose()
    this.triangle.geometry.dispose()
  }
}
