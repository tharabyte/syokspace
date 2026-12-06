import * as THREE from 'three';
import { ALL_SHIPS, GUEST_LIVERY, SHIPS, glowTexture, makeShip, pilotLivery, preloadShips, type ShipInstance, type ShipKind } from './ShipModels';
import { pilotHue } from '../lib/pilot';

/**
 * Sample travellers for the test build. They are not real people: they live in a
 * bubble around your ship (in ship-scene units, about metres) and fly through it.
 * Signed-in pilots fly their own ship with running lights in their colour and carry
 * their handle; guests all fly the same plain courier.
 */

export interface TravellerInfo {
  id: number;
  signedIn: boolean;
  name: string;
  handle: string | null;
  hue: number;
  ship: ShipKind;
  shipName: string;
  heading: string;
}

interface Traveller extends TravellerInfo {
  inst: ShipInstance | null;
  /** position relative to you, universe axes, ship-scene units */
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  speed: number;
  /** tumble after a collision */
  spin: THREE.Vector3;
  /** closest approach so far, for the fly-by sound */
  closest: number;
  passed: boolean;
  cooldown: number;
  label: HTMLDivElement;
  age: number;
  /** a member come to a gathering: stays near the station until it ends */
  gathered?: boolean;
}

const PEOPLE: [string, string][] = [
  ['Aiko Tanaka', 'aiko'], ['Mateus Rocha', 'mateus'], ['Priya Nair', 'priya.n'], ['Jonas Weber', 'jonasw'],
  ['Amara Okafor', 'amara'], ['Lucía Ortega', 'lucia'], ['Farid Haddad', 'farid'], ['Mei Lin', 'meilin'],
  ['Tom Becker', 'tombecker'], ['Sana Qureshi', 'sana'], ['Ilya Petrov', 'ilya'], ['Hana Kim', 'hanak'],
  ['Kofi Mensah', 'kofi'], ['Nadia Rahman', 'nadia'], ['Erik Lund', 'eriklund'], ['Zara Ali', 'zara'],
  ['Wei Zhang', 'weiz'], ['Rosa Silva', 'rosa'], ['Arjun Mehta', 'arjun'], ['Lea Fischer', 'lea'],
];

const BUBBLE = 2200;
const COUNT = 7;

export interface TravellerEvents {
  onPass(pan: number, strength: number): void;
  onHit(strength: number, who: TravellerInfo, pan: number): void;
  onClick(who: TravellerInfo): void;
}

export class Travellers {
  readonly group = new THREE.Group();
  private list: Traveller[] = [];
  private nextId = 1;
  private sparks: Sparks;
  private flashes: { s: THREE.Sprite; life: number }[] = [];
  /** whether new travellers keep arriving */
  enabled = true;
  /** destinations to say they are flying to */
  places: string[] = ['Vega', 'Sirius', 'Betelgeuse', 'Polaris', 'the Andromeda Galaxy', 'Arcturus', 'Rigel', 'Antares', 'the Pleiades', 'the Whirlpool Galaxy', 'Proxima Centauri', 'Deneb', 'the Large Magellanic Cloud', 'nowhere in particular'];

  constructor(scene: THREE.Scene, private labels: HTMLElement, private ev: TravellerEvents) {
    scene.add(this.group);
    this.sparks = new Sparks();
    this.group.add(this.sparks.points);
    preloadShips(ALL_SHIPS);
  }

  /** the traveller you are following: never despawns, wanders gently, flies at a steady cruise */
  followId: number | null = null;
  get(id: number): TravellerInfo | null { return this.list.find((t) => t.id === id) ?? null; }
  /** live state of a traveller, for the autopilot that follows it */
  state(id: number) { const t = this.list.find((x) => x.id === id); return t ? { pos: t.pos, quat: t.quat, speed: t.speed, length: t.inst?.length ?? 10 } : null; }
  /** shift a traveller relative to you (the same as you moving the other way) */
  nudge(id: number, d: THREE.Vector3) { this.list.find((x) => x.id === id)?.pos.add(d); }
  get count() { return this.list.length; }
  get signedIn() { return this.list.filter((t) => t.signedIn).length; }

  /** A few already nearby at the start, so you are not alone at home. */
  seedNearby() {
    for (let i = 0; i < 3; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, -0.6 - Math.random()).normalize();
      this.spawn(dir.multiplyScalar(160 + i * 140), 'loiter');
    }
  }

  private spawn(at: THREE.Vector3 | null, mode: 'cross' | 'toward' | 'along' | 'loiter', fwd = new THREE.Vector3(0, 0, -1), who?: { name: string; handle: string; hue: number }) {
    const signedIn = who ? true : Math.random() < 0.6;
    const used = new Set(this.list.map((t) => t.handle));
    const free = PEOPLE.filter(([, h]) => !used.has(h));
    const [name, handle] = who ? [who.name, who.handle] : free[Math.floor(Math.random() * free.length)] ?? PEOPLE[0];
    const ship = ALL_SHIPS[Math.floor(Math.random() * ALL_SHIPS.length)];
    const hue = who ? who.hue : pilotHue(name);
    const pos = at ?? randomOnShell(fwd, BUBBLE * 0.8);
    // heading: across your path, towards a point near you, or the same way as you
    let dirOut: THREE.Vector3;
    const aim = new THREE.Vector3().randomDirection().multiplyScalar(30 + Math.random() * 160);
    if (mode === 'toward') dirOut = aim.sub(pos).normalize();
    else if (mode === 'along') dirOut = fwd.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(0.25)).normalize();
    else if (mode === 'loiter') dirOut = new THREE.Vector3().randomDirection().setY(0).normalize();
    else {
      const side = new THREE.Vector3().randomDirection().cross(pos).normalize();
      dirOut = side.lerp(pos.clone().normalize().negate(), 0.35).normalize();
    }
    const quat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), dirOut, new THREE.Vector3(0, 1, 0)));
    const label = document.createElement('div');
    label.className = 'ship-label';
    label.dataset.kind = signedIn ? 'pilot' : 'guest';
    label.innerHTML = signedIn
      ? `<i style="--h:${hue}"></i><b>@${handle}</b><span>${SHIPS[ship].name}</span>`
      : `<i></i><b>Guest</b><span>${SHIPS[ship].name}</span>`;
    this.labels.appendChild(label);
    const t: Traveller = {
      id: this.nextId++, signedIn, name: signedIn ? name : 'Guest', handle: signedIn ? handle : null, hue,
      ship, shipName: SHIPS[ship].name, heading: this.places[Math.floor(Math.random() * this.places.length)],
      inst: null, pos, quat, speed: mode === 'loiter' ? 4 + Math.random() * 10 : 40 + Math.random() * 150,
      spin: new THREE.Vector3(), closest: Infinity, passed: false, cooldown: 0, label, age: 0,
    };
    if (who) { t.gathered = true; t.speed = 2 + Math.random() * 4; }
    label.addEventListener('click', (e) => { e.stopPropagation(); this.ev.onClick(t); });
    makeShip(ship, signedIn ? pilotLivery(hue) : GUEST_LIVERY).then((inst) => {
      if (!this.list.includes(t)) { inst.dispose(); return; }
      t.inst = inst;
      this.group.add(inst.root);
    });
    this.list.push(t);
  }

  /**
   * Members at a gathering: their ships idle around the station (`around`, relative to you,
   * universe axes, ship-scene units). Whoever is no longer in `people` flies off; an empty list ends it.
   */
  gather(people: { name: string; handle: string; hue: number }[], around: THREE.Vector3 | null, radius = 120) {
    const want = new Set(people.map((p) => p.handle));
    for (const t of [...this.list]) if (t.gathered && (!around || !want.has(t.handle ?? ''))) this.remove(t);
    if (!around) return;
    const have = new Set(this.list.filter((t) => t.gathered).map((t) => t.handle));
    people.forEach((p, i) => {
      if (have.has(p.handle)) return;
      const off = new THREE.Vector3().randomDirection();
      off.y *= 0.4;
      // clear of the hull, a little way out
      off.normalize().multiplyScalar(radius + 30 + ((i * 37) % 140));
      this.spawn(around.clone().add(off), 'loiter', undefined, p);
    });
  }
  /** where the gathered ships are, relative to you */
  get gathered() { return this.list.filter((t) => t.gathered).map((t) => ({ handle: t.handle!, pos: t.pos.clone() })); }

  private remove(t: Traveller) {
    if (t.inst) { this.group.remove(t.inst.root); t.inst.dispose(); }
    t.label.remove();
    this.list.splice(this.list.indexOf(t), 1);
  }

  /**
   * `you`: your ship's orientation in universe axes, your speed in ship-scene units/s,
   * your collision radius, and the rotation from universe axes into the ship scene.
   */
  private time = 0;
  update(dt: number, you: {
    quat: THREE.Quaternion; speed: number; radius: number; view: THREE.Quaternion; hit: (dir: THREE.Vector3, s: number) => void;
    /** stations nearby, to fly around: centres and radii, in the same frame as the ships */
    solids: { c: THREE.Vector3; r: number }[];
    /** how far a ship must move to clear a station's hull, or null */
    hull: (p: THREE.Vector3, r: number) => THREE.Vector3 | null;
  }) {
    this.time += dt;
    const viewInv = you.view.clone().invert();
    this.group.quaternion.copy(viewInv);
    const yourVel = new THREE.Vector3(0, 0, -1).applyQuaternion(you.quat).multiplyScalar(you.speed);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(you.quat);

    if (this.enabled && this.list.length < COUNT && Math.random() < dt * 0.8) {
      const r = Math.random();
      this.spawn(null, r < 0.4 ? 'cross' : r < 0.75 ? 'toward' : 'along', you.speed > 20 ? fwd : new THREE.Vector3().randomDirection());
    }

    for (const t of [...this.list]) {
      t.age += dt;
      t.cooldown = Math.max(0, t.cooldown - dt);
      // tumble from a hit, slowly recovered
      if (t.spin.lengthSq() > 1e-4) {
        t.quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(t.spin.x * dt, t.spin.y * dt, t.spin.z * dt))).normalize();
        t.spin.multiplyScalar(Math.exp(-dt * 0.9));
      }
      if (t.spin.lengthSq() < 0.05) steerAround(t, you.solids, dt);
      const vel = new THREE.Vector3(0, 0, -1).applyQuaternion(t.quat).multiplyScalar(t.speed);
      t.pos.addScaledVector(vel.sub(yourVel), dt);
      // never through a station: pushed back out, with a knock if it came in fast
      const push = you.hull(t.pos, (t.inst?.radius ?? 4) * 0.8);
      if (push) {
        t.pos.add(push);
        if (t.cooldown === 0 && t.speed > 15) {
          const n = push.clone().normalize();
          const strength = THREE.MathUtils.clamp(t.speed / 200, 0.2, 0.8);
          t.spin.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3).multiplyScalar(strength);
          t.speed *= 0.4;
          t.cooldown = 1.2;
          this.spark(t.pos.clone().addScaledVector(n, -(t.inst?.radius ?? 4) * 0.7), n, strength);
        }
      }

      const followed = t.id === this.followId;
      if (followed) {
        // a calm cruise: steady speed, slow wandering turns
        t.speed += (110 - t.speed) * (1 - Math.exp(-dt * 0.4));
        const wander = new THREE.Euler(Math.sin(t.age * 0.13) * 0.05 * dt, Math.sin(t.age * 0.09 + 2) * 0.09 * dt, 0);
        t.quat.multiply(new THREE.Quaternion().setFromEuler(wander)).normalize();
      }
      const d = t.pos.length();
      if (d > BUBBLE && !followed && !t.gathered) { this.remove(t); continue; }

      // collision: spheres a bit smaller than the hulls, so it is a real touch
      const reach = you.radius + (t.inst?.radius ?? 4) * 0.8;
      if (d < reach && t.cooldown === 0 && !followed) {
        const n = t.pos.clone().normalize(); // from you to them
        const closing = Math.max(0, -vel.dot(n) + yourVel.dot(n));
        const strength = THREE.MathUtils.clamp(0.25 + closing / 160, 0.25, 1);
        t.pos.copy(n).multiplyScalar(reach * 1.08);
        t.spin.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 5).multiplyScalar(strength);
        t.speed = t.speed * 0.5 + 25 * strength;
        t.quat.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), n, new THREE.Vector3(0, 1, 0))), 0.5);
        t.cooldown = 1.2;
        you.hit(n.clone().negate().applyQuaternion(you.quat.clone().invert()), strength);
        const contact = n.clone().multiplyScalar(you.radius * 0.9);
        this.sparks.burst(contact, n, strength);
        this.flash(contact, strength);
        this.ev.onHit(strength, t, panOf(contact, you.view));
      }

      // fly-by sound once per pass, at the closest point
      if (d < t.closest) t.closest = d;
      else if (!t.passed && t.closest < 120 && d > t.closest + 4) {
        t.passed = true;
        const rel = Math.abs(t.speed - you.speed) + t.speed * 0.3;
        this.ev.onPass(panOf(t.pos, you.view), THREE.MathUtils.clamp((1 - t.closest / 120) * (0.3 + rel / 200), 0.05, 1));
      }

      if (t.inst) {
        t.inst.root.position.copy(t.pos);
        t.inst.root.quaternion.copy(t.quat);
        const thrust = 0.2 + Math.min(1, t.speed / 120) * 0.6;
        t.inst.update(this.time, thrust, thrust, 0, false);
      }
    }

    this.sparks.update(dt);
    for (const f of [...this.flashes]) {
      f.life -= dt * 3.2;
      if (f.life <= 0) { this.group.remove(f.s); f.s.material.dispose(); this.flashes.splice(this.flashes.indexOf(f), 1); continue; }
      f.s.material.opacity = f.life;
      const s = (1 - f.life) * 14 + 4;
      f.s.scale.set(s, s, 1);
    }
  }

  /** Sparks and a flash where something touched, in this frame (relative to you, universe axes). */
  spark(at: THREE.Vector3, n: THREE.Vector3, strength: number) {
    this.sparks.burst(at, n, strength);
    this.flash(at, strength);
  }

  private flash(at: THREE.Vector3, strength: number) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(0.75, 0.88, 1).multiplyScalar(1 + strength), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    s.position.copy(at);
    this.group.add(s);
    this.flashes.push({ s, life: 1 });
  }

  /** After rendering, when world matrices are current. */
  updateLabels(camera: THREE.Camera, w: number, h: number) {
    const v = new THREE.Vector3();
    for (const t of this.list) {
      const el = t.label;
      if (!t.inst) { el.style.display = 'none'; continue; }
      v.set(0, 0, 0).applyMatrix4(t.inst.root.matrixWorld);
      const dist = v.distanceTo(camera.position);
      v.project(camera);
      const on = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      const fade = THREE.MathUtils.clamp((1500 - dist) / 500, 0, 1) * THREE.MathUtils.clamp((dist - 18) / 20, 0, 1);
      el.classList.toggle('following', t.id === this.followId);
      if (!on || fade < 0.02) { el.style.display = 'none'; continue; }
      el.style.display = '';
      el.style.opacity = fade.toFixed(2);
      const lift = 10 + Math.min(60, (t.inst.length * 0.4 / Math.max(dist, 1)) * h);
      el.style.transform = `translate3d(${Math.round((v.x * 0.5 + 0.5) * w)}px, ${Math.round((-v.y * 0.5 + 0.5) * h - lift)}px, 0) translate(-50%, -100%)`;
    }
  }

  dispose() {
    for (const t of [...this.list]) this.remove(t);
  }
}

function randomOnShell(fwd: THREE.Vector3, r: number) {
  // mostly ahead of you, so they come into view
  const d = new THREE.Vector3().randomDirection().multiplyScalar(0.8).add(fwd.clone().multiplyScalar(1.1)).normalize();
  return d.multiplyScalar(r * (0.75 + Math.random() * 0.25));
}

/** Turn a ship gently away from any station on its line, to pass just outside it. */
function steerAround(t: Traveller, solids: { c: THREE.Vector3; r: number }[], dt: number) {
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(t.quat);
  for (const o of solids) {
    const w = o.c.clone().sub(t.pos);
    const along = w.dot(fwd);
    if (along <= 0 || along > o.r * 3 + t.speed * 3) continue;
    const perp = fwd.clone().multiplyScalar(along).sub(w); // from the centre to its line
    const clear = o.r * 1.15 + 15;
    if (perp.length() >= clear) continue;
    if (perp.lengthSq() < 1e-6) perp.set(0, 1, 0);
    const aim = o.c.clone().addScaledVector(perp.normalize(), clear * 1.3).sub(t.pos).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), aim, new THREE.Vector3(0, 1, 0)));
    t.quat.slerp(q, 1 - Math.exp(-dt * 2.5));
    return;
  }
}

/** -1 (left) .. 1 (right) as heard from the camera. */
export function panOf(p: THREE.Vector3, view: THREE.Quaternion) {
  const local = p.clone().applyQuaternion(view.clone().invert());
  return THREE.MathUtils.clamp(local.x / (Math.abs(local.z) + Math.abs(local.x) + 1), -1, 1);
}

class Sparks {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private N = 240;
  private next = 0;
  constructor() {
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.life = new Float32Array(this.N);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('life', new THREE.BufferAttribute(this.life, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: `attribute float life; varying float vL;
        void main(){ vL = life; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = life > 0.0 ? (2.0 + 5.0*life) * 60.0 / -mv.z : 0.0; }`,
      fragmentShader: `varying float vL;
        vec4 premulToLinear(vec4 c) { if (c.a <= 0.0) return c; return vec4(sRGBTransferEOTF(vec4(c.rgb / c.a, 1.0)).rgb * c.a, c.a); }
  void main(){ float d = length(gl_PointCoord-0.5); if (d>0.5) discard; float a = smoothstep(0.5,0.0,d)*vL;
          gl_FragColor = premulToLinear(vec4(mix(vec3(1.0,0.45,0.15), vec3(1.0,0.95,0.8), vL)*a*2.0, a)); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
  }
  burst(at: THREE.Vector3, n: THREE.Vector3, strength: number) {
    const count = Math.round(40 + 80 * strength);
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (this.next + 1) % this.N;
      const dir = new THREE.Vector3().randomDirection().addScaledVector(n, -0.6).normalize();
      const sp = (8 + Math.random() * 30) * (0.6 + strength);
      this.pos.set([at.x, at.y, at.z], i * 3);
      this.vel.set([dir.x * sp, dir.y * sp, dir.z * sp], i * 3);
      this.life[i] = 0.6 + Math.random() * 0.4;
    }
  }
  update(dt: number) {
    let any = false;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] = Math.max(0, this.life[i] - dt * 1.1);
      for (let a = 0; a < 3; a++) { this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt; this.vel[i * 3 + a] *= Math.exp(-dt * 1.5); }
    }
    if (any) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.life.needsUpdate = true;
    }
  }
}
