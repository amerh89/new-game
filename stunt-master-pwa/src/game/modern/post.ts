import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DOWN = `
  uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst; uniform float uPart; varying vec2 vUv;
  vec3 s(vec2 o){ return min(texture2D(tSrc, min((vUv + o * uTexel / uPart) * uPart, vec2(uPart) - uTexel)).rgb, vec3(24.0)); }
  float w(vec3 c){ return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * uFirst); }
  void main(){
    vec3 a = s(vec2(-1.0,-1.0)), b = s(vec2(1.0,-1.0)), c = s(vec2(-1.0,1.0)), d = s(vec2(1.0,1.0)), e = s(vec2(0.0));
    float wa=w(a), wb=w(b), wc=w(c), wd=w(d), we=w(e)*2.0;
    vec3 r = (a*wa + b*wb + c*wc + d*wd + e*we) / (wa+wb+wc+wd+we);
    if (uFirst > 0.5) { float l = max(r.r, max(r.g, r.b)); r *= smoothstep(0.75, 2.2, l); }
    gl_FragColor = vec4(r, 1.0);
  }`;
const UP = `
  uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
  void main(){
    vec3 r = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      float k = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
      r += texture2D(tSrc, vUv + vec2(float(x), float(y)) * uTexel).rgb * k;
    }
    gl_FragColor = vec4(r / 16.0, 1.0);
  }`;
const FINAL = `
  uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uFlash; uniform vec3 uFlashColor; uniform float uFade; uniform float uTime; uniform vec2 uRes; uniform float uPart;
  varying vec2 vUv;
  vec3 aces(vec3 v){
    const mat3 I = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
    const mat3 O = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
    v = I * v;
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return clamp(O * (a / b), 0.0, 1.0);
  }
  float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main(){
    vec3 c = texture2D(tScene, min(vUv * uPart, vec2(uPart) - uRes)).rgb;
    vec3 bloom = texture2D(tBloom, vUv).rgb;
    c += bloom * 0.34;
    c = aces(c * 1.95);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 0.98);
    c = mix(c, c * vec3(0.90, 0.95, 1.14), (1.0 - smoothstep(0.0, 0.45, l)) * 0.6);     // cool shadows
    c = mix(c, c * vec3(1.05, 1.0, 0.93), smoothstep(0.35, 1.0, l) * 0.7);              // warm lights
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);                                          // gentle contrast
    vec2 q = vUv - 0.5;
    c *= 1.0 - smoothstep(0.18, 0.75, dot(q, q) * 1.5) * 0.42;
    c = mix(c, uFlashColor, uFlash);
    c += (hash(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) * 0.022;
    gl_FragColor = vec4(c * uFade, 1.0);
  }`;

/** Glow, film colour, vignette and a touch of grain. */
export class Film {
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  readonly final: THREE.ShaderMaterial;
  private chain: THREE.WebGLRenderTarget[] = [];

  constructor(flashColor: THREE.Color) {
    const mk = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.down = mk(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uPart: { value: 1 } });
    this.up = mk(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.up.blending = THREE.CustomBlending;
    this.up.blendSrc = THREE.OneFactor;
    this.up.blendDst = THREE.OneFactor;
    this.up.blendEquation = THREE.AddEquation;
    this.up.transparent = true;
    this.final = mk(FINAL, {
      tScene: { value: null }, tBloom: { value: null }, uFlash: { value: 0 }, uFlashColor: { value: flashColor }, uFade: { value: 1 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2() }, uPart: { value: 1 },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize(w: number, h: number): void {
    for (const t of this.chain) t.dispose();
    this.chain = [];
    for (let i = 0; i < 6; i++) {
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
      this.chain.push(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }));
    }
  }

  private pass(gl: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    gl.setRenderTarget(to);
    gl.render(this.scene, this.cam);
  }

  /** `part` is how much of the source picture was drawn, per side. */
  render(gl: THREE.WebGLRenderer, src: THREE.WebGLRenderTarget, part: number, time: number, flash: number, fade: number): void {
    const auto = gl.autoClear;
    gl.autoClear = false;
    let from = src;
    this.chain.forEach((t, i) => {
      this.down.uniforms.tSrc!.value = from.texture;
      (this.down.uniforms.uTexel!.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
      this.down.uniforms.uFirst!.value = i === 0 ? 1 : 0;
      this.down.uniforms.uPart!.value = i === 0 ? part : 1;
      this.pass(gl, this.down, t);
      from = t;
    });
    for (let i = this.chain.length - 1; i > 0; i--) {
      const s = this.chain[i]!;
      this.up.uniforms.tSrc!.value = s.texture;
      (this.up.uniforms.uTexel!.value as THREE.Vector2).set(1 / s.width, 1 / s.height);
      this.pass(gl, this.up, this.chain[i - 1]!);
    }
    const u = this.final.uniforms;
    u.tScene!.value = src.texture;
    u.tBloom!.value = this.chain[0]!.texture;
    u.uPart!.value = part;
    (u.uRes!.value as THREE.Vector2).set(0.75 / src.width, 0.75 / src.height);
    u.uTime!.value = time;
    u.uFlash!.value = flash;
    u.uFade!.value = fade;
    this.pass(gl, this.final, null);
    gl.autoClear = auto;
  }
}
