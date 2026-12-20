import * as T from 'three'

// A ribbon of orders. Surface, outlying strands and travelling execution lights
// sample one parametric shape, so they stay registered as the camera moves.
const shape = `
  uniform float uTime, uWidth;

  const float tau=6.283185307;
  vec3 band(float s,float a,float spread) {
    float t=uTime*.29;
    float p=s*tau;
    float m=p+t*.35;
    float fold=1.5*p+t+.46*sin(2.*p-t*.4)+.65;
    float radius=(.75+.23*cos(3.*p+t*.57)) * spread;
    vec2 section=radius*vec2(cos(a),.29*sin(a));
    vec2 crossSection=mat2(cos(fold),sin(fold),-sin(fold),cos(fold))*section;
    float scallop=.16*cos(3.*m+.6)+.15*sin(2.*m-.35);
    float radial=scallop+crossSection.x;
    float elevation=.54*sin(p*2.-t*.44-.9) + .32*cos(3.*m) + crossSection.y;
    vec3 orbit=vec3(
      (uWidth+radial)*cos(p),
      (2.51+radial)*sin(p)+.16*cos(p+t*.7),
      elevation
    );
    #ifdef FLOW
       float x=2.*s-1.;
       float f=x*4.6+t;
       orbit=vec3(x*(uWidth+1.),sin(f)*.54-.14*cos(2.*f)+crossSection.x*1.1,
           .42*sin(x*3.+t*.7)+crossSection.y);
    #endif
    return orbit;
  }
`

// Analytic softboxes produce silver, smoke and champagne reflections. There is
// no environment map, network texture or dependency on the device's camera.
export const studio = `
  float boxLight(float p,float center,float size,float feather) {
    return 1.0-smoothstep(size,size+feather,abs(p-center));
  }
  vec3 metal(vec3 n,vec3 eye,vec3 tint) {
    vec3 r=reflect(-eye,n);
    float rim=pow(1.-abs(dot(eye,n)),3.);
    float h=r.y+.25*r.x+.12*r.z;
    float glow=boxLight(h,.42,.055,.42)*.64+boxLight(h,.9,.04,.15)*.82;
    glow+=boxLight(r.x-.37*r.z,-.77,.014,.18)*(.26+.24*r.y);
    glow+=boxLight(h,-.69,.02,.13)*.48 + boxLight(h,-.38,.003,.035)*.68;
    glow+=boxLight(r.x+.64*r.y,.58,.005,.055)*.32;
    glow*=.82+.18*r.z;
    vec3 cold=vec3(.79,.84,.94);
    vec3 color=mix(cold,tint,.58+.4*r.x) * (.014+glow*glow);
    return color + rim * (vec3(.40)+tint*.36);
  }`
export function metalPlate(tint: string) {
  return new T.ShaderMaterial({
    uniforms: { uTint: { value: new T.Color(tint) } },
    vertexShader: `
    varying vec3 vNormal,vEye;
    void main(){
      vNormal=normalMatrix * normal;
      vec4 v=modelViewMatrix * vec4(position,1.);
      vEye=-v.xyz;
      gl_Position=projectionMatrix * v;
    }`,
    fragmentShader:
      studio +
      `
    uniform vec3 uTint;
    varying vec3 vNormal,vEye;
    void main(){ vec3 n=normalize(vNormal);
      gl_FragColor=vec4(.045*uTint+metal(n,normalize(vEye),uTint),1.);
    }`,
  })
}

export function sculpture(parent: T.Group, flowing: boolean, phone: boolean) {
  const uniforms = { uTime: { value: 0 }, uWidth: { value: 3.6 } }
  const defines = flowing ? { FLOW: 1 } : {}
  const slices = phone ? 160 : 256
  const body = new T.PlaneGeometry(1, 1, slices, phone ? 28 : 40)
  const material = new T.ShaderMaterial({
    uniforms,
    defines,
    side: T.DoubleSide,
    vertexShader:
      shape +
      `
   varying vec3 vN, vEye;
   varying vec2 vUv;
   void main(){
    float u=uv.x;
    float a=uv.y*tau;
    vec3 p=band(u,a,1.);
    vec3 du=band(u+.0007,a,1.)-band(u-.0007,a,1.);
    vec3 da=band(u,a+.006,1.)-band(u,a-.006,1.);
    vN=normalMatrix * normalize(cross(du,da));
    vec4 pos=modelViewMatrix*vec4(p,1.);
    vEye=-pos.xyz;
    vUv=uv;
    gl_Position=projectionMatrix*pos;
   }`,
    fragmentShader:
      studio +
      `
   varying vec3 vN,vEye;
   varying vec2 vUv;
   uniform float uTime;
   void main() {
     vec3 n=normalize(vN), eye=normalize(vEye);
     float groove=vUv.y*92.;
     float track=fract(groove);
     float aa=clamp(1.-fwidth(groove)*1.45,0.,1.);
     float cuts=1.-smoothstep(.04,.29,abs(track-.5));
     float front=sin(vUv.x*12.566+.4*uTime);
     vec3 tint=mix(vec3(.75,.86,.97),vec3(1.,.79,.64),smoothstep(-.42,.55,front));
     vec3 color=metal(n,eye,tint);
     color*=1.-aa*cuts*.75;
     color+=.14*aa*boxLight(track,.28,.014,.095)*tint;
     float printLine=abs(fract(vUv.y*8.)-.5);
     color+=tint*(1.-smoothstep(.001,.022,printLine))*.32;
     gl_FragColor=vec4(color*.95,1.);
   }`,
  })
  const surface = new T.Mesh(body, material)
  surface.frustumCulled = false
  parent.add(surface)
  const coordinates: number[] = []
  const count = phone ? 38 : 68
  const rad = phone ? 96 : 156
  const indices: number[] = []
  for (let i = 0; i < count; i++) {
    const phase = i * 2.39996
    const spread = 1.06 + 0.48 * Math.pow(i / count, 1.4) + 0.1 * Math.cos(phase)
    for (let j = 0; j <= rad; j++) {
      const vertex = coordinates.length / 3
      coordinates.push(j / rad, phase, spread)
      if (j > 0) indices.push(vertex - 1, vertex)
    }
  }
  const lines = new T.BufferGeometry()
  lines.setIndex(indices)
  lines.setAttribute('position', new T.Float32BufferAttribute(coordinates, 3))
  const wire = new T.ShaderMaterial({
    uniforms,
    defines,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader:
      shape +
      `
   varying vec4 vColor;
   void main(){
     float u=position.x;
     float a=position.y;
     vec3 p=band(u,a,position.z);
     float power=.5+.5*sin(a*6.+u*19.-uTime*.64);
     float light=pow(power,5.);
     vColor=vec4(mix(vec3(.65,.80,1.),vec3(1.,.73,.53),.5+.5*sin(a)),(.06+.51*light)*(.96-.45*(position.z-1.)));
     gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   }`,
    fragmentShader: `varying vec4 vColor; void main(){gl_FragColor=vColor;}`,
  })
  const filaments = new T.LineSegments(lines, wire)
  filaments.frustumCulled = false
  parent.add(filaments)
  const seeds: number[] = []
  for (let i = 0; i < (phone ? 460 : 1080); i++)
    seeds.push(i * 0.618034, i * 2.39996, 1.12 + (0.82 * ((i * 71) % 107)) / 107)
  const dots = new T.BufferGeometry()
  dots.setAttribute('position', new T.Float32BufferAttribute(seeds, 3))
  const lights = new T.ShaderMaterial({
    uniforms,
    defines,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader:
      shape +
      `
    varying vec3 vColor;
    void main(){
      float id=position.y;
      float u=fract(position.x+uTime*(.022+.01*sin(id)));
      float weight=fract(id*.79);
      vec3 p=band(u,id,position.z);
      vec4 next=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*next;
      gl_PointSize=clamp((1.4+pow(weight,8.)*8.)*9./(-next.z),1.,16.);
      vColor=mix(vec3(.68,.81,1.),vec3(1.,.72,.48),.5+.5*cos(id*3.1))*(.34+weight*weight);
    }`,
    fragmentShader: `varying vec3 vColor;
  void main(){
    float d=length(gl_PointCoord-.5)*2.;
    gl_FragColor=vec4(vColor,exp(-4.*d*d)*.42+exp(-22.*d*d));
  }`,
  })
  const tracer = new T.Points(dots, lights)
  tracer.frustumCulled = false
  parent.add(tracer)
  return (time: number, width: number) => {
    uniforms.uTime.value = time
    uniforms.uWidth.value = width
  }
}
