import * as T from 'three'
import { studio } from './story/sculpture'

// Each page has two paths. Transport the cross-section along the interpolated
// centreline so highlights, hairlines and moving orders always stay together.
const spine = `
  uniform float uTime, uAspect, uLead, uCrowd, uTurn;
  uniform vec2 uAim;
  uniform float uMix[5];
  varying vec3 vTint;
  const float tau = 6.283185307;
  vec3 path(float s, float side) {
    float x = 2.*s-1., a=uAspect, t=uTime, p=tau*s;
    // The branch conditions are uniform across the draw. Only the two
    // participating curves need to be evaluated during a normal transition.
    vec3 v=vec3(0.);
    // Flash & Harbor. The current leader comes forward at the crossing.
    if (uMix[0]>0.) {
      float phase = x*4.52 - t*.42 + .28*sin(3.*x+t*.33);
      v=uMix[0]*vec3(x*1.09*a,
         side*(.38+.11*uCrowd)*sin(phase)+.13*cos(phase*1.44+t*.31)+side*.095*uLead,
         side*(.5*cos(phase)+.21*uLead));
    }
    // Lab. Twinned price paths wind around the same horizontal axis.
    if (uMix[1]>0.) {
      float h=x*9.65+t*.69;
      float r=.47+.12*cos(x*4.+t*.41);
      v+=uMix[1]*vec3(1.04*a*x,side*r*sin(h)+x*.16,side*r*cos(h));
    }
    // Evidence. An interlocking pair of receipt links.
    if (uMix[2]>0.) {
      float q=p+side*.19*sin(t*.31);
      v+=uMix[2]*vec3(a*(side*.306+.458*cos(q)),
         .58*sin(q)+side*.26*cos(q)+side*.035,.61*side*sin(q-.38));
    }
    // History. Ordered samples sweep from left to right as a rolling envelope.
    if (uMix[3]>0.) {
      float k=x*7.1-t*.49;
      float peaks=.5+.5*cos(k+.33*side);
      v+=uMix[3]*vec3(a*x*1.035,
         -.32+.80*peaks*peaks*peaks+side*.14+.18*sin(x*3.+t*.46),.38*side+.3*sin(k));
    }
    // Method. Both streams follow the same commit, decision and replay loop.
    if (uMix[4]>0.) {
      v+=uMix[4]*vec3(.80*a*sin(p)+side*.05,
         .486*sin(p*2.)+.11*side+.128*sin(p+t*.4),.46*cos(p)+side*.105);
    }
    if (uTurn>0.) {
      v.y+=uTurn*.26*side*cos(p)*sin(3.14*(1.-abs(x)));
      v.z+=uTurn*.42*cos(p*2.);
    }
    return v;
  }
  void section(float u, float side, out vec3 pt, out vec3 ax, out vec3 ay, out float rad) {
    float t=uTime;
    pt=path(u,side);
    vec3 tangent=normalize(path(u+.0015,side)-path(u-.0015,side)+vec3(.00001));
    vec3 y=normalize(cross(vec3(0.,0.,1.),tangent)+vec3(0.,.0001,0.));
    vec3 z=normalize(cross(tangent,y));
    // Bounded roll keeps a late switch to History from unwinding all the
    // revolutions made since the dashboard opened.
    float fold=1.34*sin(t*.29)+u*tau*(2.-uMix[2])+.82*sin(u*tau-t*.34)+side*.83;
    fold+=uAim.y*.8 + uTurn*side*1.1 + uMix[3]*(1.5-fold+.28*sin(u*tau+t*.3));
    ax=cos(fold)*y+sin(fold)*z;
    ay=-sin(fold)*y+cos(fold)*z;
    float w=.26+.047*uCrowd-.077*uMix[1]-.091*uMix[2]+.19*uMix[3]-.095*uMix[4];
    rad=w*(.88+.12*cos(u*tau*3.-t*.63)+.12*side*uLead)*(1.+.23*uTurn);
    float open=uMix[0]+uMix[1]+uMix[3];
    // Taper the two ends while a wave closes into a loop or opens again.
    rad*=mix(1.,smoothstep(0.,.13,min(u,1.-u)),4.*open*(1.-open));
    vTint=side>0.?vec3(1.,.735,.525):vec3(.595,.8,1.);
    vTint*=1.+.12*uLead*side;
  }
`

const face = `
  varying vec3 vNormal,vEye;
  varying vec2 vTex;
  void main() {
    vec3 p,ax,ay; float r;
    float u=position.x, a=position.y, side=position.z;
    section(u,side,p,ax,ay,r);
    float thickness=.27;
    vec3 offset=cos(a)*ax+thickness*sin(a)*ay;
    vNormal=normalMatrix*normalize(thickness*cos(a)*ax+sin(a)*ay);
    vec4 point=modelViewMatrix*vec4(p+r*offset,1.);
    vEye=-point.xyz;
    gl_Position=projectionMatrix*point;
    vTex=vec2(u,a);
  }
`
const finish = `
  varying vec3 vTint,vNormal,vEye;
  varying vec2 vTex;
  uniform float uTime;
  uniform float uMix[5];
  void main() {
    vec3 n=normalize(vNormal);
    if(!gl_FrontFacing)n=-n;
    vec3 ink=metal(n,normalize(vEye),vTint);
    float grain=cos(vTex.y)*20.;
    float aa=1.-smoothstep(.18,1.5,fwidth(grain));
    float stripe=smoothstep(.25,.48,abs(fract(grain)-.5));
    float edge=smoothstep(.92,.999,abs(cos(vTex.y)));
    float scale=fract(vTex.x*56.-uTime*.5);
    float ticks=1.-smoothstep(.025,.085,abs(scale-.5));
    float shine=pow(.5+.5*sin(vTex.x*12.566-uTime*1.4),10.);
    vec3 color=mix(.064*vTint+.055,vec3(.13,.143,.15),shine*.4);
    color+=ink*(.61+.36*shine)*(1.-.72*aa*stripe);
    color+=vTint*(.22*edge+.09*aa*stripe+.19*shine);
    color+=vTint*ticks*(.23*uMix[1]+.36*uMix[3]);
    gl_FragColor=vec4(color,1.);
  }
`

const wisps = `
  varying float vAlpha;
  void main(){
    float id=position.y, side=position.z;
    float u=position.x;
    #ifdef TRACER
       u=fract(u+uTime*(.049+.019*sin(id)));
    #endif
    vec3 p,ax,ay; float r;
    section(u,side,p,ax,ay,r);
    float f=fract(id*.1812);
    float spread=1.01+.92*f*f;
    vec3 point=p+r*spread*(cos(id)*ax+.48*sin(id)*ay);
    float power=pow(.5+.5*sin(u*tau*3.+id*2.4-uTime*1.06),4.);
    vAlpha=(.105+.58*power)*(1.-.69*f);
    #ifdef TRACER
       point+=r*.68*vec3(cos(id*.21),sin(id*2.),cos(id*.45));
       vAlpha=(.34+.66*power)*smoothstep(.0,.055,r);
       vAlpha*=1.-smoothstep(.47+.53*uCrowd,.55+.53*uCrowd,f);
       gl_PointSize=(1.6+5.*power)*(.64+.74*f);
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
  }
`
const hairline = `
  varying vec3 vTint;
  varying float vAlpha;
  void main(){
    float light=vAlpha;
    #ifdef TRACER
      vec2 d=gl_PointCoord*2.-1.;
      light*=exp(-4.*dot(d,d))*.8+exp(-17.*dot(d,d));
    #endif
    gl_FragColor=vec4(vTint,light);
  }
`

function geometry(compact: boolean) {
  const steps = compact ? 84 : 128,
    edges = compact ? 14 : 18
  const vertices: number[] = [],
    faces: number[] = [],
    lines: number[] = [],
    segments: number[] = [],
    lights: number[] = []
  for (const side of [1, -1]) {
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j < edges; j++) {
        const a = vertices.length / 3,
          b = j === edges - 1 ? a + 1 - edges : a + 1
        vertices.push(i / steps, (Math.PI * 2 * j) / edges, side)
        if (i < steps) faces.push(a, b, a + edges, b, b + edges, a + edges)
      }
    }
    // Share endpoints between successive segments so the animated section
    // and its tangent are evaluated once per point on each fine strand.
    for (let i = 0; i < (compact ? 18 : 30); i++) {
      const seed = (i + 1) * 2.39996
      const samples = compact ? 56 : 88
      for (let j = 0; j <= samples; j++) {
        const index = lines.length / 3
        lines.push(j / samples, seed, side)
        if (j) segments.push(index - 1, index)
      }
    }
    for (let i = 0; i < (compact ? 145 : 350); i++)
      lights.push((i * 0.61803) % 1, 2.39996 * i, side)
  }
  const buffer = (points: number[]) =>
    new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3))
  return [buffer(vertices).setIndex(faces), buffer(lines).setIndex(segments), buffer(lights)]
}

export function ribbon(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  renderer.setClearColor(0, 0)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera((2 * Math.atan(1 / 6) * 180) / Math.PI, 1, 0.1, 20)
  camera.position.z = 6
  const uniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uCrowd: { value: 0 },
    uLead: { value: 0 },
    uAim: { value: new T.Vector2() },
    uTurn: { value: 0 },
    uMix: { value: new Float32Array(5) },
  }
  const [strip, wires, particles] = geometry(canvas.clientWidth < 420)
  const surface = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: spine + face,
    fragmentShader: studio + finish,
  })
  const wire = (points: boolean) =>
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      defines: points ? { TRACER: 1 } : {},
      vertexShader: spine + wisps,
      fragmentShader: hairline,
    })
  const items = [
    new T.Mesh(strip, surface),
    new T.LineSegments(wires, wire(false)),
    new T.Points(particles, wire(true)),
  ]
  for (const obj of items) {
    obj.frustumCulled = false
    scene.add(obj)
  }
  return {
    resize(w: number, h: number, ratio: number) {
      camera.aspect = w / h
      uniforms.uAspect.value = camera.aspect
      camera.updateProjectionMatrix()
      renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false)
    },
    draw(t: number, lead: number, crowd: number, x: number, y: number, mix: number[]) {
      uniforms.uTime.value = t
      uniforms.uCrowd.value = crowd
      uniforms.uLead.value = lead
      uniforms.uAim.value.set(x, y)
      uniforms.uMix.value.set(mix)
      uniforms.uTurn.value = 1 - Math.max(...mix)
      scene.rotation.set(
        y * 0.2 + 0.07 * Math.cos(t * 0.29),
        (x * 0.35) / Math.max(1, camera.aspect * 0.56),
        (0.07 * x) / camera.aspect,
      )
      renderer.render(scene, camera)
    },
    dispose() {
      for (const obj of items) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
      renderer.dispose()
      if (!gl.isContextLost()) renderer.forceContextLoss()
    },
  }
}
