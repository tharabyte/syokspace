import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeShip, SHIPS, type Livery, type ShipInstance, type ShipKind } from './ShipModels';
import { ShipFX, visualSpeed } from './Effects';

export class Ship {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly group = new THREE.Group();
  private model = new THREE.Group();
  /** offset from a collision, springs back to zero */
  private knock = new THREE.Vector3();
  private knockVel = new THREE.Vector3();
  private shakeAmt = 0;
  private inst: ShipInstance | null = null;
  private loading = 0;
  kind: ShipKind | null = null;
  /** distance of the chase camera, follows the ship's length */
  private camScale = 1;
  private camScaleTarget = 1;
  private fx: ShipFX;
  private livery: Livery | null = null;
  private time = 0;
  /** 0 when flying, 1 when holding still: drives the idle drift and the steadying puffs */
  private idle = 1;
  /** how hot the nozzles still are: follows thrust up at once, cools slowly when it stops */
  private heat = 0;
  /** the short burst when the engines light */
  private flare = 0;
  private lit = false;
  /** braking jets, 0..1 */
  private retro = 0;
  /** last frame's drift direction, to fire a steadying puff at each turn */
  private lastBob = 0;
  private lastSway = 0;
  private puffs: ('up' | 'down' | 'left' | 'right')[] = [];
  private keyLight = new THREE.DirectionalLight(0xfff1dc, 2.4);
  private streaks: THREE.LineSegments;
  private streakPos: Float32Array;
  ready = false;

  /** Position in the universe, parsecs (double precision). */
  readonly pos = new THREE.Vector3();
  /** Orientation in the universe. Forward is -Z. */
  readonly quat = new THREE.Quaternion();
  /** 0..1, set by the pilot. */
  throttle = 0;
  boost = false;
  /** Actual speed, pc/s. */
  speed = 0;
  /** Pilot input, -1..1 */
  input = { yaw: 0, pitch: 0, roll: 0 };
  private angVel = new THREE.Vector3();
  private bank = 0;
  /** Camera orbit offset from the right mouse button. */
  look = { yaw: 0, pitch: 0, held: false };
  private camQuat = new THREE.Quaternion();

  constructor(renderer: THREE.WebGLRenderer) {
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.5, 9000);
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.22;
    this.scene.add(this.keyLight, this.keyLight.target);
    this.scene.add(new THREE.HemisphereLight(0x6f86c8, 0x0b0d18, 0.55));
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.1);
    rim.position.set(-4, 3, 8);
    this.scene.add(rim);
    this.group.add(this.model);
    this.scene.add(this.group);

    // speed streaks: faint dust that rushes past when moving fast
    const N = 260;
    this.streakPos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 220, y = (Math.random() - 0.5) * 140, z = (Math.random() - 0.5) * 260;
      this.streakPos.set([x, y, z, x, y, z], i * 6);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.streakPos, 3));
    this.streaks = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xbfd3ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);
    this.fx = new ShipFX(this.scene);
  }

  /** Swap the hull. Signed-in pilots fly their chosen ship in their colour; guests fly the courier. */
  async setShip(kind: ShipKind, livery: Livery) {
    this.livery = livery;
    if (this.kind === kind && this.inst) { this.inst.setLivery(livery); return; }
    const ticket = ++this.loading;
    const inst = await makeShip(kind, livery);
    if (ticket !== this.loading) { inst.dispose(); return; }
    if (this.inst) { this.model.remove(this.inst.root); this.inst.dispose(); }
    this.inst = inst;
    this.kind = kind;
    this.model.add(inst.root);
    // frame the ship by its widest side, so a wide hull doesn't fill the screen
    this.camScaleTarget = Math.max(SHIPS[kind].length, inst.size.x * 0.9) / 10;
    if (!this.ready) this.camScale = this.camScaleTarget;
    this.ready = true;
  }

  get radius() { return this.inst?.radius ?? 5; }
  get length() { return this.inst?.length ?? 10; }

  /** A hit from `dir` (ship-scene units, pointing from the other ship to us), 0..1 strength. */
  hit(dir: THREE.Vector3, strength: number) {
    this.knockVel.addScaledVector(dir, 30 * strength);
    this.shakeAmt = Math.min(1.2, this.shakeAmt + strength);
    this.angVel.x += (Math.random() - 0.5) * 2.4 * strength;
    this.angVel.z += (Math.random() < 0.5 ? -1 : 1) * 3 * strength;
    this.speed *= 0.35;
  }

  /** Point the key light from the brightest nearby star. */
  /** `dir`: from the ship towards the light, in universe axes. */
  setLight(dir: THREE.Vector3, color: THREE.Color, strength: number) {
    this.keyLight.position.copy(dir).applyQuaternion(this.viewQuat.clone().invert()).multiplyScalar(50);
    this.keyLight.color.copy(color);
    this.keyLight.intensity = strength;
  }

  forward(out = new THREE.Vector3()) {
    return out.set(0, 0, -1).applyQuaternion(this.quat);
  }

  /**
   * Flight dynamics. `want` is the speed the pilot or autopilot asks for (pc/s).
   * Speed grows by a fixed factor per second (so leaving a star feels like a
   * launch at any scale) and drops at once when the neighbourhood says slow down.
   */
  update(dt: number, want: number, opts: { floor?: number; rate?: number; brake?: number; face?: THREE.Quaternion | null; thrust: number }) {
    const rate = 1.15;
    const target = new THREE.Vector3(this.input.pitch * rate * 0.85, -this.input.yaw * rate, -this.input.roll * 1.8);
    this.angVel.lerp(target, 1 - Math.exp(-dt * 5));
    if (opts.face) {
      this.quat.slerp(opts.face, 1 - Math.exp(-dt * 2.4));
      this.angVel.multiplyScalar(Math.exp(-dt * 6));
    } else {
      const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.angVel.x * dt, this.angVel.y * dt, this.angVel.z * dt, 'YXZ'));
      this.quat.multiply(dq).normalize();
    }

    const before = this.speed;
    if (want <= 0) {
      this.speed *= Math.exp(-dt * 3.5);
      if (this.speed < 1e-14) this.speed = 0;
    } else if (want < this.speed) {
      this.speed = Math.max(want, this.speed * Math.exp(-dt * (opts.brake ?? 9)));
    } else {
      const base = Math.max(this.speed, opts.floor ?? want * 0.05);
      this.speed = Math.min(want, base * Math.exp((opts.rate ?? 1.6) * dt));
    }
    this.pos.addScaledVector(this.forward(), this.speed * dt);

    // cosmetics: bank into turns
    this.bank += (this.angVel.y * 0.45 - this.bank) * (1 - Math.exp(-dt * 4));
    this.model.rotation.z = this.bank;
    this.model.rotation.x = this.angVel.x * 0.12;

    // engines: push builds quickly and drops faster; the nozzles stay hot for a while and cool
    const want01 = THREE.MathUtils.clamp(opts.thrust, 0, 1);
    this.glowLevel += (want01 - this.glowLevel) * (1 - Math.exp(-dt * (want01 > this.glowLevel ? 5 : 8)));
    if (!this.lit && want01 > 0.12) { this.lit = true; this.flare = 1; }
    else if (this.lit && want01 < 0.03 && this.glowLevel < 0.04) this.lit = false;
    this.flare *= Math.exp(-dt * 7);
    this.heat = Math.max(this.glowLevel, this.heat * Math.exp(-dt * 0.55));

    // braking: when the ship sheds speed fast, cold jets fire from the nose
    const decel = before > 0 && this.speed < before ? Math.log(before / Math.max(this.speed, 1e-30)) / dt : 0;
    // (any speed a pilot can see: from about light speed up)
    const braking = before > 2e-14 ? THREE.MathUtils.clamp((decel - 0.5) / 2.5, 0, 1) : 0;
    this.retro += (braking - this.retro) * (1 - Math.exp(-dt * (braking > this.retro ? 10 : 4)));

    // collision knock: a damped spring back to the centre
    this.knockVel.addScaledVector(this.knock, -dt * 14).multiplyScalar(Math.exp(-dt * 3.5));
    this.knock.addScaledVector(this.knockVel, dt);
    // holding still: a slow drift up and down and side to side; at each turn a small thruster
    // puffs to send it back, so the ship is holding its place rather than bobbing on water
    this.time += dt;
    const still = this.speed < 1e-9 && opts.thrust < 0.05 ? 1 : 0;
    this.idle += (still - this.idle) * (1 - Math.exp(-dt * 1.2));
    const t = this.time, u = this.length / 10;
    this.model.position.copy(this.knock);
    this.model.position.y += Math.sin(t * 0.7) * 0.18 * u * this.idle;
    this.model.position.x += Math.sin(t * 0.31) * 0.08 * u * this.idle;
    this.model.rotation.z += Math.sin(t * 0.5) * 0.022 * this.idle;
    this.model.rotation.x += Math.sin(t * 0.4 + 1) * 0.014 * this.idle;
    const bob = Math.cos(t * 0.7), sway = Math.cos(t * 0.31);
    if (this.idle > 0.7) {
      if (this.lastBob > 0 && bob <= 0) this.puffs.push('up');
      if (this.lastBob < 0 && bob >= 0) this.puffs.push('down');
      if (this.lastSway > 0 && sway <= 0) this.puffs.push('right');
      if (this.lastSway < 0 && sway >= 0) this.puffs.push('left');
    }
    this.lastBob = bob; this.lastSway = sway;
    this.inst?.update(t, this.glowLevel, this.heat, this.flare, this.boost);
    this.shakeAmt *= Math.exp(-dt * 4.5);
    this.camScale += (this.camScaleTarget - this.camScale) * (1 - Math.exp(-dt * 3));
    this.updateStreaks(dt);
    this.updateCamera(dt);
    this.updateFx(dt);
  }

  private updateFx(dt: number) {
    if (!this.inst) return;
    this.group.updateMatrixWorld(true);
    // from the ship's own frame into universe-aligned axes around it
    const toU = this.viewQuat;
    const root = this.inst.root;
    const at = (x: number, y: number, z: number) => root.localToWorld(new THREE.Vector3(x, y, z)).applyQuaternion(toU);
    const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(this.quat);
    const engines = this.inst.engines.map((e) => ({ p: e.at.getWorldPosition(new THREE.Vector3()).applyQuaternion(toU), r: e.r }));
    const S = this.inst.size;
    const back = dir(0, 0, 1);
    const flow = back.clone().multiplyScalar(-visualSpeed(this.speed));
    const color = (this.livery?.engine ?? this.livery?.color ?? new THREE.Color(0.7, 0.8, 1)).clone().lerp(new THREE.Color(0.55, 0.75, 1), 0.35);
    const pxScale = this.size.h / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    const scale = this.length / 10;
    // braking jets sit either side of the nose
    const nx = Math.min(S.x * 0.22, S.z * 0.1);
    const retroAt = this.retro > 0.04 ? [at(-nx, 0, -S.z * 0.36), at(nx, 0, -S.z * 0.36)] : [];
    this.fx.update(dt, { view: toU, engines, back, flow, thrust: this.glowLevel, boost: this.boost, color, scale, pxScale, retroAt, retroDir: dir(0, 0, -1), retro: this.retro });
    // steadying puffs, near the nose or the tail, on the side the drift is heading
    for (const p of this.puffs.splice(0)) {
      if (Math.random() < 0.25) continue;
      const z = (Math.random() < 0.5 ? -1 : 1) * S.z * 0.3;
      const [x, y, dx, dy] = p === 'up' ? [0, S.y * 0.45, 0, 1] : p === 'down' ? [0, -S.y * 0.45, 0, -1] : p === 'right' ? [S.x * 0.45, 0, 1, 0] : [-S.x * 0.45, 0, -1, 0];
      this.fx.puff(at(x, y, z), dir(dx, dy, 0), flow, scale);
    }
  }

  private size = { h: 900 };
  setViewport(h: number) { this.size.h = h; }
  private glowLevel = 0;
  get thrustLevel() { return this.glowLevel; }

  private updateStreaks(dt: number) {
    // visual speed: grows with the log of real speed, so every scale feels like motion
    const v = this.speed > 0 ? THREE.MathUtils.clamp((Math.log10(this.speed) + 7) / 6, 0, 1) : 0;
    const mat = this.streaks.material as THREE.LineBasicMaterial;
    mat.opacity = v * 0.5;
    if (v <= 0) return;
    const move = (40 + 260 * v) * dt;
    const len = 2 + 26 * v * v;
    const a = this.streakPos;
    for (let i = 0; i < a.length; i += 6) {
      let z = a[i + 2] + move;
      if (z > 130) {
        z -= 260;
        a[i] = (Math.random() - 0.5) * 220; a[i + 1] = (Math.random() - 0.5) * 140;
        a[i + 3] = a[i]; a[i + 4] = a[i + 1];
      }
      a[i + 2] = z; a[i + 5] = z - len;
    }
    this.streaks.geometry.attributes.position.needsUpdate = true;
  }

  private updateCamera(dt: number) {
    // Lagging chase camera: follows the ship's orientation softly, with optional orbit.
    this.camQuat.slerp(this.quat, 1 - Math.exp(-dt * 5));
    if (!this.look.held) {
      this.look.yaw *= Math.exp(-dt * 3);
      this.look.pitch *= Math.exp(-dt * 3);
    }
    const orbit = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.look.pitch, this.look.yaw, 0, 'YXZ'));
    const q = this.camQuat.clone().multiply(orbit);
    // the ship mesh lives in the camera-aligned frame: rotate it by the difference
    const rel = this.camQuat.clone().invert().multiply(this.quat);
    this.group.quaternion.copy(orbit.clone().invert().multiply(rel));
    // pulled well back so the ship sits small in the frame; bigger hulls, further back
    const k = (this.camera.aspect < 1 ? 1.55 : 1) * this.camScale;
    const sh = this.shakeAmt * this.shakeAmt * 0.9 * k;
    const jx = sh ? (Math.random() - 0.5) * sh : 0, jy = sh ? (Math.random() - 0.5) * sh : 0;
    this.camera.position.set(jx, 7.6 * k + jy, 36 * k);
    this.camera.quaternion.identity();
    this.camera.lookAt(jx * 0.5, 6.2 * k + jy * 0.5, -12 * k);
    this.camera.updateMatrixWorld();
    this.viewQuat.copy(q);
  }

  /** Orientation the universe should be seen with (camera orientation in universe space). */
  readonly viewQuat = new THREE.Quaternion();
  /** Extra tilt of the chase camera, so the universe camera matches the ship camera exactly. */
  get cameraTilt() { return this.camera.quaternion; }

  resize(aspect: number, fov: number) {
    this.camera.aspect = aspect;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
}
