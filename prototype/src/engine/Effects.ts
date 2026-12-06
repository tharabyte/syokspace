import * as THREE from 'three';

/** How fast the ship looks like it moves in ship-scene units per second (log of real speed, 0..260). */
export function visualSpeed(pcPerSec: number) {
  return pcPerSec > 0 ? THREE.MathUtils.clamp((Math.log10(pcPerSec) + 7) / 6, 0, 1) * 260 : 0;
}

const particleVertex = /* glsl */ `
  attribute float size;
  attribute vec4 tint;
  varying vec4 vTint;
  uniform float uScale;
  void main() {
    vTint = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = tint.a > 0.002 ? clamp(size * uScale / -mv.z, 0.0, 80.0) : 0.0;
  }
`;
const particleFragment = /* glsl */ `
  varying vec4 vTint;
  vec4 premulToLinear(vec4 c) { if (c.a <= 0.0) return c; return vec4(sRGBTransferEOTF(vec4(c.rgb / c.a, 1.0)).rgb * c.a, c.a); }
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float a = pow(1.0 - d, 1.8) * vTint.a;
    gl_FragColor = premulToLinear(vec4(vTint.rgb * a, a));
  }
`;

/**
 * A pool of soft particles in universe-aligned axes around your ship (ship at the origin,
 * ship-scene units). Particles drift backwards past you at your visual speed.
 */
class Pool {
  readonly points: THREE.Points;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly tint: Float32Array;
  readonly size: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly col: Float32Array;
  readonly grow: Float32Array;
  readonly alpha: Float32Array;
  readonly drag: Float32Array;
  private next = 0;
  readonly mat: THREE.ShaderMaterial;

  constructor(readonly n: number, blending: THREE.Blending = THREE.AdditiveBlending) {
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.tint = new Float32Array(n * 4);
    this.size = new Float32Array(n);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1);
    this.col = new Float32Array(n * 3);
    this.grow = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.drag = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 4));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: particleVertex, fragmentShader: particleFragment,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }

  emit(p: THREE.Vector3, v: THREE.Vector3, life: number, size: number, grow: number, color: THREE.Color, alpha: number, drag = 0.6) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.life[i] = life; this.maxLife[i] = life;
    this.size[i] = size; this.grow[i] = grow;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.alpha[i] = alpha; this.drag[i] = drag;
  }

  update(dt: number, flow: THREE.Vector3) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.tint[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-dt * this.drag[i]);
      for (let a = 0; a < 3; a++) {
        this.vel[i * 3 + a] *= k;
        this.pos[i * 3 + a] += (this.vel[i * 3 + a] - flow.getComponent(a)) * dt;
      }
      const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      this.size[i] += this.grow[i] * dt;
      // quick fade in, long fade out
      const fade = Math.min(1, t * 8) * (1 - t) * (1 - t);
      this.tint[i * 4] = this.col[i * 3]; this.tint[i * 4 + 1] = this.col[i * 3 + 1]; this.tint[i * 4 + 2] = this.col[i * 3 + 2];
      this.tint[i * 4 + 3] = this.alpha[i] * fade;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.tint.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
  }
}

/** Dust that hangs in space around you: drifts when you are still, rushes by when you move. */
class Dust {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private drift: Float32Array;
  private tint: Float32Array;
  private R = 140;
  constructor(private n = 520) {
    this.pos = new Float32Array(n * 3);
    this.drift = new Float32Array(n * 3);
    this.tint = new Float32Array(n * 4);
    const size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3().randomDirection().multiplyScalar(this.R * Math.cbrt(Math.random()));
      this.pos.set([p.x, p.y, p.z], i * 3);
      const d = new THREE.Vector3().randomDirection().multiplyScalar(0.3 + Math.random() * 0.9);
      this.drift.set([d.x, d.y, d.z], i * 3);
      const warm = Math.random();
      this.tint.set([0.75 + warm * 0.25, 0.8 + warm * 0.1, 1.0 - warm * 0.15, 0], i * 4);
      size[i] = 0.25 + Math.random() * Math.random() * 1.1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 4));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: particleVertex, fragmentShader: particleFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
  }

  update(dt: number, flow: THREE.Vector3, time: number, lit: number) {
    const R = this.R, fwd = flow.lengthSq() > 1 ? flow.clone().normalize() : null;
    const fast = Math.min(1, flow.length() / 120);
    for (let i = 0; i < this.n; i++) {
      const o = i * 3;
      const sway = Math.sin(time * 0.4 + i) * 0.3;
      this.pos[o] += (this.drift[o] + sway - flow.x) * dt;
      this.pos[o + 1] += (this.drift[o + 1] - flow.y) * dt;
      this.pos[o + 2] += (this.drift[o + 2] - flow.z) * dt;
      const x = this.pos[o], y = this.pos[o + 1], z = this.pos[o + 2];
      const d2 = x * x + y * y + z * z;
      if (d2 > R * R) {
        // re-enter on the far side, ahead of you when moving
        const p = fwd ? fwd.clone().multiplyScalar(R * 0.95).add(new THREE.Vector3().randomDirection().multiplyScalar(R * 0.6)) : new THREE.Vector3(-x, -y, -z).multiplyScalar(0.98);
        this.pos[o] = p.x; this.pos[o + 1] = p.y; this.pos[o + 2] = p.z;
      }
      const d = Math.sqrt(d2);
      // fade at the edge of the bubble and right at the camera; dimmer when rushing past (the streaks take over)
      const edge = THREE.MathUtils.clamp((R - d) / 30, 0, 1);
      const twinkle = 0.75 + 0.25 * Math.sin(time * (1.3 + (i % 7) * 0.3) + i * 1.7);
      this.tint[i * 4 + 3] = edge * twinkle * (0.55 - fast * 0.35) * lit;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.tint.needsUpdate = true;
  }
}

/** Everything that makes your ship feel alive: exhaust, braking jets, steadying puffs, dust. */
export class ShipFX {
  readonly group = new THREE.Group();
  private exhaust = new Pool(900);
  /** cold gas: braking jets and the small steadying puffs */
  private jets = new Pool(420);
  private dust = new Dust();
  private emitAcc = 0;
  private retroAcc = 0;
  private time = 0;
  private tmp = new THREE.Vector3();
  private gas = new THREE.Color(0.82, 0.89, 1);
  private white = new THREE.Color(1, 1, 1);

  constructor(scene: THREE.Scene) {
    this.group.add(this.dust.points, this.exhaust.points, this.jets.points);
    scene.add(this.group);
  }

  /** A short burst of cold gas from a small thruster at `at`, blowing along `dir` (universe-aligned). */
  puff(at: THREE.Vector3, dir: THREE.Vector3, flow: THREE.Vector3, scale: number) {
    // a bright pinpoint at the nozzle, then a quick jet of gas that spreads and fades
    this.jets.emit(at, flow, 0.16, 0.9 * scale, 1.5 * scale, this.white, 1, 0);
    const n = 12 + Math.floor(Math.random() * 6);
    for (let k = 0; k < n; k++) {
      const v = dir.clone().multiplyScalar((6 + Math.random() * 8) * scale)
        .add(new THREE.Vector3().randomDirection().multiplyScalar(1.2 * scale)).add(flow);
      this.jets.emit(at, v, 0.3 + Math.random() * 0.35, 0.6 * scale, 4 * scale, this.gas, 0.95, 2.4);
    }
  }

  /**
   * `engines`: nozzles in universe-aligned axes around the ship, with their radius. `back`: the
   * ship's backward direction. `flow`: your velocity in ship-scene units (things drift past
   * opposite to it). `retro`: braking jets near the nose, firing along `retroDir` at `retro` 0..1.
   */
  update(dt: number, o: {
    view: THREE.Quaternion; engines: { p: THREE.Vector3; r: number }[]; back: THREE.Vector3;
    flow: THREE.Vector3; thrust: number; boost: boolean; color: THREE.Color; scale: number; pxScale: number;
    retroAt: THREE.Vector3[]; retroDir: THREE.Vector3; retro: number;
  }) {
    this.time += dt;
    this.group.quaternion.copy(o.view).invert();
    for (const m of [this.exhaust.mat, this.jets.mat, this.dust.points.material as THREE.ShaderMaterial]) m.uniforms.uScale.value = o.pxScale;

    // exhaust: only while the engines push; nothing streams from a cold engine
    const push = o.thrust * (o.boost ? 1.5 : 1);
    if (push > 0.03 && o.engines.length) {
      this.emitAcc += push * 150 * o.engines.length * dt;
      const hot = new THREE.Color().copy(o.color).lerp(new THREE.Color(1, 1, 1), 0.5);
      while (this.emitAcc >= 1) {
        this.emitAcc -= 1;
        const e = o.engines[Math.floor(Math.random() * o.engines.length)];
        const p = this.tmp.copy(e.p).add(new THREE.Vector3().randomDirection().multiplyScalar(e.r * 0.5));
        // exhaust leaves the nozzle backwards, and carries some of your velocity so it hangs behind
        const v = o.back.clone().multiplyScalar((10 + push * 46) * o.scale)
          .add(new THREE.Vector3().randomDirection().multiplyScalar(0.9 * o.scale)).add(o.flow.clone().multiplyScalar(0.4));
        // keep the plume close behind the ship: at speed it streams past, so it lives shorter
        const rel = Math.max(1, v.clone().sub(o.flow).length());
        const life = Math.min(0.35 + push * 0.6 + Math.random() * 0.25, (14 * o.scale) / rel);
        // spread emission over the frame so a slow frame doesn't leave clumps
        p.addScaledVector(v.clone().sub(o.flow), Math.random() * dt);
        this.exhaust.emit(p, v, life, e.r * (1.8 + push * 1.5), e.r * (2.5 + push * 3.5), Math.random() < 0.3 ? hot : o.color, 0.3 + push * 0.5, 1.2);
      }
    } else this.emitAcc = 0;

    // braking: cold jets from the nose, blowing forward
    if (o.retro > 0.04 && o.retroAt.length) {
      this.retroAcc += o.retro * 110 * o.retroAt.length * dt;
      while (this.retroAcc >= 1) {
        this.retroAcc -= 1;
        const at = o.retroAt[Math.floor(Math.random() * o.retroAt.length)];
        const v = o.retroDir.clone().multiplyScalar((12 + o.retro * 16) * o.scale)
          .add(new THREE.Vector3().randomDirection().multiplyScalar(1.4 * o.scale)).add(o.flow);
        const p = this.tmp.copy(at).addScaledVector(v.clone().sub(o.flow), Math.random() * dt);
        this.jets.emit(p, v, 0.3 + Math.random() * 0.25, 0.6 * o.scale, 4 * o.scale, this.gas, 0.5 + o.retro * 0.5, 2.2);
      }
      // the jets' nozzles glow while they fire
      for (const at of o.retroAt) if (Math.random() < o.retro) this.jets.emit(at, o.flow, 0.1, 0.8 * o.scale, 0, this.white, 0.8 + o.retro * 0.2, 0);
    } else this.retroAcc = 0;

    this.exhaust.update(dt, o.flow);
    this.jets.update(dt, o.flow);
    this.dust.update(dt, o.flow, this.time, 1);
  }
}
