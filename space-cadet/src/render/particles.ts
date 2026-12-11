import * as THREE from 'three';
import { drawGlowSprite } from './textures';

/** CPU-simulated, GPU-drawn additive particle system (sparks, bursts, trails). */
/** hit sparks are sized in table units; this makes them read clearly on a phone */
const BURST_SIZE = 2.2;

export class Particles {
  readonly cap: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private drag: Float32Array;
  private grav: Float32Array;
  private baseSize: Float32Array;
  private next = 0;
  points: THREE.Points;
  private geo: THREE.BufferGeometry;

  constructor(cap: number, pixelRatio: number) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.baseSize = new Float32Array(cap);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const tex = new THREE.CanvasTexture(drawGlowSprite());
    const mat = new THREE.ShaderMaterial({
      // scale: half the drawing-buffer height in pixels, so sizes are true world units at any lens
      uniforms: { map: { value: tex }, scale: { value: 450 * pixelRatio } },
      vertexShader: /* glsl */ `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying vec3 vColor; varying float vAlpha; uniform float scale;
        void main(){
          vColor = color; vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = min(size * projectionMatrix[1][1] * scale / -mv.z, 160.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; varying vec3 vColor; varying float vAlpha;
        void main(){
          vec4 t = texture2D(map, gl_PointCoord);
          gl_FragColor = vec4(vColor * 2.2 * t.rgb, t.a * vAlpha);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  /** drawing-buffer height in device pixels */
  setViewport(heightPx: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.scale.value = heightPx / 2;
  }

  emit(
    p: THREE.Vector3, v: THREE.Vector3, color: THREE.Color, life: number, size: number,
    drag = 1.5, gravity = 40,
  ) {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.pos[i * 3] = p.x;
    this.pos[i * 3 + 1] = p.y;
    this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x;
    this.vel[i * 3 + 1] = v.y;
    this.vel[i * 3 + 2] = v.z;
    this.col[i * 3] = color.r;
    this.col[i * 3 + 1] = color.g;
    this.col[i * 3 + 2] = color.b;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.baseSize[i] = size;
    this.drag[i] = drag;
    this.grav[i] = gravity;
  }

  private tmpV = new THREE.Vector3();
  burst(p: THREE.Vector3, color: THREE.Color, count: number, speed: number, life = 0.6, size = 0.6, upBias = 0.4, gravity = 40) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI * 0.5 * (1 - upBias) + upBias * 0.6;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.tmpV.set(Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s);
      const c = color.clone().offsetHSL((Math.random() - 0.5) * 0.06, 0, (Math.random() - 0.5) * 0.2);
      this.emit(p, this.tmpV, c, life * (0.5 + Math.random() * 0.8), size * BURST_SIZE * (0.5 + Math.random()), 2.2, gravity);
    }
  }

  update(dt: number) {
    const n = this.cap;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) {
          this.alpha[i] = 0;
          this.size[i] = 0;
        }
        continue;
      }
      this.life[i] -= dt;
      const d = Math.exp(-this.drag[i] * dt);
      const j = i * 3;
      this.vel[j] *= d;
      this.vel[j + 1] = this.vel[j + 1] * d - this.grav[i] * dt;
      this.vel[j + 2] *= d;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0.1) {
        this.pos[j + 1] = 0.1;
        this.vel[j + 1] *= -0.4;
      }
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = t * t;
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * t);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.alpha as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** expanding energy rings / shockwaves */
export class Rings {
  group = new THREE.Group();
  private pool: { mesh: THREE.Mesh; t: number; dur: number; scale: number }[] = [];
  constructor(count = 16) {
    const geo = new THREE.RingGeometry(0.85, 1, 64);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 9;
      this.group.add(mesh);
      this.pool.push({ mesh, t: 0, dur: 1, scale: 1 });
    }
  }
  spawn(p: THREE.Vector3, color: THREE.Color, scale = 8, dur = 0.6) {
    const r = this.pool.find((r) => !r.mesh.visible) ?? this.pool[0];
    r.mesh.position.copy(p);
    r.mesh.position.y += 0.15;
    (r.mesh.material as THREE.MeshBasicMaterial).color.copy(color).multiplyScalar(3);
    r.t = 0;
    r.dur = dur;
    r.scale = scale;
    r.mesh.visible = true;
  }
  update(dt: number) {
    for (const r of this.pool) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - k, 3);
      r.mesh.scale.setScalar(0.5 + e * r.scale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    }
  }
}

/** floating 3D score popups */
export class Popups {
  group = new THREE.Group();
  private pool: { sprite: THREE.Sprite; tex: THREE.CanvasTexture; canvas: HTMLCanvasElement; t: number; vy: number }[] = [];
  constructor(count = 10) {
    for (let i = 0; i < count; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 128;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(12, 3, 1);
      sprite.visible = false;
      sprite.renderOrder = 20;
      this.group.add(sprite);
      this.pool.push({ sprite, tex, canvas, t: 0, vy: 0 });
    }
  }
  spawn(p: THREE.Vector3, text: string, color: string, big = false) {
    const r = this.pool.find((r) => !r.sprite.visible) ?? this.pool.reduce((a, b) => (a.t > b.t ? a : b));
    const g = r.canvas.getContext('2d')!;
    g.clearRect(0, 0, r.canvas.width, r.canvas.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = big ? 64 : 54;
    g.font = `800 ${size}px Orbitron, sans-serif`;
    const w = g.measureText(text).width;
    if (w > 960) {
      size = Math.floor((size * 960) / w);
      g.font = `800 ${size}px Orbitron, sans-serif`;
    }
    g.shadowColor = color;
    g.shadowBlur = 20;
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.strokeText(text, 512, 64);
    g.fillStyle = '#ffffff';
    g.fillText(text, 512, 64);
    r.tex.needsUpdate = true;
    r.sprite.position.copy(p);
    r.sprite.position.y += 4;
    r.sprite.scale.set(big ? 26 : 20, big ? 3.25 : 2.5, 1);
    r.t = 0;
    r.vy = 6;
    r.sprite.visible = true;
    (r.sprite.material as THREE.SpriteMaterial).opacity = 1;
  }
  update(dt: number) {
    for (const r of this.pool) {
      if (!r.sprite.visible) continue;
      r.t += dt;
      r.sprite.position.y += r.vy * dt;
      r.vy *= Math.exp(-dt * 2);
      const k = r.t / 1.3;
      (r.sprite.material as THREE.SpriteMaterial).opacity = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      if (k >= 1) r.sprite.visible = false;
    }
  }
}
