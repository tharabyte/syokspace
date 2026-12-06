import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshBVH, type HitPointInfo } from 'three-mesh-bvh';

/** A station as the engine needs it: where it is and how it looks. */
export interface StationView {
  key: string;
  name: string;
  hue: number;
  /** file name in public/models/stations, without .glb */
  file: string;
  pos: THREE.Vector3;
}

/** How close you stop at a station near the Sun: about 1.2 km. */
export const STATION_ARRIVE = 4e-14;
/**
 * How close you stop at a station at `pos`. Positions are kept in parsecs from the Sun, and a
 * double resolves only about pos × 2e-16: at 100 pc that is some 700 m, more than half a stop.
 * So the stop grows with distance from the Sun, keeping each step a ten-thousandth of it or less.
 * Nobody sees this number: the station is drawn the same size when you arrive, wherever it is.
 */
export function stationArrive(pos: THREE.Vector3): number {
  return Math.max(STATION_ARRIVE, pos.length() * 2e-12);
}
/** in the ship scene: how far away the station sits when you have arrived */
const AT_ARRIVAL = 280;
/** across, in ship-scene units (a ship is about 10) */
const SIZE = 170;

const cache = new Map<string, Promise<THREE.Group>>();
let loader: GLTFLoader | null = null;
function loadModel(file: string): Promise<THREE.Group> {
  let p = cache.get(file);
  if (p) return p;
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  p = loader.loadAsync(`${import.meta.env.BASE_URL}models/stations/${file}.glb`).then((gltf) => {
    const m = gltf.scene;
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3());
    const scale = SIZE / Math.max(size.x, size.y, size.z);
    m.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-scale);
    m.scale.setScalar(scale);
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const mat of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
        if (mat.map) mat.map.anisotropy = 8;
        mat.userData.glows = !!mat.emissiveMap || (mat.emissive && mat.emissive.getHex() !== 0);
      }
    });
    const g = new THREE.Group();
    g.add(m);
    // the sphere around it, for steering clear from afar
    g.userData.radius = size.length() * scale * 0.5;
    return g;
  });
  cache.set(file, p);
  return p;
}

interface Live {
  view: StationView; root: THREE.Group; spin: THREE.Group; loading: boolean; ready: boolean;
  /** bounding sphere radius at full size, in ship-scene units */
  radius: number;
  /** parsecs per drawn unit this frame */
  unit: number;
  meshes: THREE.Mesh[];
}

/** One hull to test against, built the first time a ship comes close; shared by every copy of a model. */
const hulls = new WeakMap<THREE.BufferGeometry, MeshBVH>();
function hullOf(g: THREE.BufferGeometry) {
  let h = hulls.get(g);
  if (!h) { h = new MeshBVH(g); hulls.set(g, h); }
  return h;
}
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), _hit: HitPointInfo = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };

/**
 * Stations, drawn in the ship scene when you are near one: in the direction it really is,
 * at a distance that shrinks as you approach (it never reaches the ship: there is no docking).
 */
export class Stations {
  readonly group = new THREE.Group();
  private live = new Map<string, Live>();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** The stations you can see; any others are taken away. */
  set(list: StationView[]) {
    const keep = new Set(list.map((s) => s.key));
    for (const [k, l] of this.live) if (!keep.has(k)) { this.group.remove(l.root); this.live.delete(k); }
    for (const v of list) {
      const l = this.live.get(v.key);
      if (l) { const changed = l.view.file !== v.file; l.view = v; if (changed) { this.group.remove(l.root); this.live.delete(v.key); } else { this.tint(l); continue; } }
      const root = new THREE.Group(), spin = new THREE.Group();
      root.name = `station:${v.key.slice(3)}`;
      root.visible = false;
      root.add(spin);
      this.group.add(root);
      this.live.set(v.key, { view: v, root, spin, loading: false, ready: false, radius: SIZE * 0.6, unit: 0, meshes: [] });
    }
  }

  private tint(l: Live) {
    const c = new THREE.Color().setHSL(l.view.hue / 360, 0.8, 0.6);
    l.spin.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const mat of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
        if (!mat.userData.glows) continue;
        mat.emissive.copy(c);
        mat.emissiveIntensity = 1.6;
      }
    });
  }

  /** Where a drawn station sits relative to you (universe axes, ship-scene units), or null when it is not drawn. */
  offset(key: string): THREE.Vector3 | null {
    const l = this.live.get(key);
    return l && l.root.visible ? l.root.position.clone() : null;
  }

  /** `ship`: where you are in the universe (pc); `view`: the ship camera's orientation. */
  update(dt: number, ship: THREE.Vector3, view: THREE.Quaternion) {
    this.group.quaternion.copy(view).invert();
    for (const l of this.live.values()) {
      const d = l.view.pos.distanceTo(ship);
      const k = d / stationArrive(l.view.pos);
      // drawn from 40 arrival distances in, growing in as you come closer
      const show = k < 40;
      l.root.visible = show && l.ready;
      if (!show) continue;
      if (!l.loading) {
        l.loading = true;
        loadModel(l.view.file).then((g) => {
          // each station gets its own materials so its lights carry its own colour
          const m = g.clone(true);
          m.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map((x) => x.clone()) : mesh.material.clone();
          });
          l.spin.add(m);
          l.radius = g.userData.radius ?? l.radius;
          m.traverse((o) => { if ((o as THREE.Mesh).isMesh) l.meshes.push(o as THREE.Mesh); });
          this.tint(l);
          l.ready = true;
        }).catch(() => {});
      }
      const dir = l.view.pos.clone().sub(ship);
      if (dir.lengthSq() === 0) dir.set(0, 0, -1);
      dir.normalize();
      // true perspective: it looks AT_ARRIVAL away when you arrive and its size follows 1/distance.
      // Close in it is drawn true to size, so ships can touch it; beyond 3000 units it is drawn
      // at 3000, scaled to look the same.
      const real = Math.max(k * AT_ARRIVAL, 1e-6);
      const at = THREE.MathUtils.clamp(real, 1, 3000);
      // a gentle fade in at the edge of where it is drawn, so it does not pop
      const appear = THREE.MathUtils.smoothstep(40 - k, 0, 6);
      l.root.position.copy(dir).multiplyScalar(at);
      l.root.scale.setScalar(Math.min(at / real, 2.5) * appear);
      l.spin.rotation.y += dt * 0.025;
      l.unit = d / at;
      l.root.updateMatrixWorld(true);
    }
  }

  /** Parsecs per ship-scene unit at a station, when it is drawn true to size. */
  unit(key: string): number {
    const l = this.live.get(key);
    return l ? stationArrive(l.view.pos) / AT_ARRIVAL : 0;
  }

  /** Drawn stations as spheres (centre relative to you, universe axes, ship-scene units). */
  spheres(): { key: string; c: THREE.Vector3; r: number; unit: number }[] {
    const out = [];
    for (const [key, l] of this.live) if (l.root.visible) out.push({ key, c: l.root.position, r: l.radius * l.root.scale.x, unit: l.unit });
    return out;
  }

  /** A drawn station's sphere radius in ship-scene units, or null. */
  radius(key: string): number | null {
    const l = this.live.get(key);
    return l && l.root.visible ? l.radius * l.root.scale.x : null;
  }

  /** From `p` (relative to you, universe axes, ship-scene units) to the nearest hull of that station. */
  clearance(key: string, p: THREE.Vector3): number {
    const l = this.live.get(key);
    if (!l || !l.root.visible) return Infinity;
    return this.nearest(l, p, Infinity)?.d ?? Infinity;
  }

  /** the closest hull point to `p` within `within`, all in group space */
  private nearest(l: Live, p: THREE.Vector3, within: number): { d: number; at: THREE.Vector3 } | null {
    if (p.distanceTo(l.root.position) > l.radius * l.root.scale.x + within) return null;
    const toGroup = _inv.copy(this.group.matrixWorld).invert();
    let best: { d: number; at: THREE.Vector3 } | null = null;
    for (const mesh of l.meshes) {
      const rel = _m.multiplyMatrices(toGroup, mesh.matrixWorld);
      const s = new THREE.Vector3().setFromMatrixScale(rel).x;
      const local = _p.copy(p).applyMatrix4(rel.clone().invert());
      const lim = Math.min(within, best ? best.d : Infinity) / s;
      if (!hullOf(mesh.geometry).closestPointToPoint(local, _hit, 0, lim)) continue;
      const at = _hit.point.clone().applyMatrix4(rel);
      const d = at.distanceTo(p);
      if (!best || d < best.d) best = { d, at };
    }
    return best;
  }

  /** the first hull a straight move from `a` to `b` touches (group space), as a fraction of the move */
  private sweep(l: Live, a: THREE.Vector3, b: THREE.Vector3): { t: number; normal: THREE.Vector3 } | null {
    const len = a.distanceTo(b);
    if (len < 1e-9) return null;
    const toGroup = _inv.copy(this.group.matrixWorld).invert();
    let best: { t: number; normal: THREE.Vector3 } | null = null;
    for (const mesh of l.meshes) {
      const rel = _m.multiplyMatrices(toGroup, mesh.matrixWorld);
      const back = rel.clone().invert();
      const ray = new THREE.Ray(a.clone().applyMatrix4(back), b.clone().applyMatrix4(back).sub(a.clone().applyMatrix4(back)).normalize());
      const far = b.clone().applyMatrix4(back).distanceTo(ray.origin);
      const hit = hullOf(mesh.geometry).raycastFirst(ray, THREE.DoubleSide, 0, far);
      if (!hit) continue;
      const t = hit.point.clone().applyMatrix4(rel).distanceTo(a) / len;
      if (best && t >= best.t) continue;
      const n = (hit.face?.normal ?? new THREE.Vector3()).clone().transformDirection(rel);
      const dir = b.clone().sub(a).normalize();
      if (n.lengthSq() < 0.5) n.copy(dir).negate();
      else if (n.dot(dir) > 0) n.negate();
      best = { t, normal: n };
    }
    return best;
  }

  /** How far to move a ship at `p` with radius `r` (relative to you, universe axes, ship-scene units) to clear every hull, or null. */
  pushOut(p: THREE.Vector3, r: number): THREE.Vector3 | null {
    let push: THREE.Vector3 | null = null;
    for (const l of this.live.values()) {
      if (!l.root.visible || !l.meshes.length) continue;
      const n = this.nearest(l, p, r);
      if (!n || n.d >= r) continue;
      const out = p.clone().sub(n.at);
      if (out.lengthSq() < 1e-12) out.copy(p).sub(l.root.position);
      (push ??= new THREE.Vector3()).addScaledVector(out.normalize(), r - n.d);
    }
    return push;
  }

  /**
   * Keep a ship of radius `r` (ship-scene units) outside every hull. `prev` and `pos` are where you
   * were and are (parsecs); `pos` is moved back out if the move went into a hull. Returns the push
   * direction (universe axes) and how hard you ran into it, or null.
   */
  keepOut(prev: THREE.Vector3, pos: THREE.Vector3, r: number): { normal: THREE.Vector3; into: number } | null {
    let res: { normal: THREE.Vector3; into: number } | null = null;
    for (const l of this.live.values()) {
      if (!l.root.visible || !l.meshes.length || l.root.scale.x < 0.99 || l.root.scale.x > 1.01) continue;
      const unit = stationArrive(l.view.pos) / AT_ARRIVAL;
      // in this station's frame: where you are now and the move that got you here
      const c = l.view.pos.clone().sub(pos).divideScalar(unit);
      const offset = c.clone().sub(l.root.position); // drawn position is from the start of the frame
      const now = new THREE.Vector3().sub(offset);
      const was = prev.clone().sub(pos).divideScalar(unit).sub(offset);
      if (Math.min(now.distanceTo(l.root.position), was.distanceTo(l.root.position)) > l.radius + r + was.distanceTo(now)) continue;
      let at = now.clone();
      let normal: THREE.Vector3 | null = null;
      const hit = this.sweep(l, was, now);
      if (hit) {
        at = was.clone().lerp(now, hit.t).addScaledVector(hit.normal, r);
        normal = hit.normal;
      }
      // then push clear of anything closer than r
      for (let i = 0; i < 3; i++) {
        const n = this.nearest(l, at, r);
        if (!n || n.d >= r) break;
        const out = at.clone().sub(n.at);
        if (out.lengthSq() < 1e-12) out.copy(at).sub(l.root.position);
        out.normalize();
        at.copy(n.at).addScaledVector(out, r * 1.001);
        normal = out;
      }
      if (!normal) continue;
      const moved = at.clone().sub(now);
      pos.addScaledVector(moved, unit);
      l.root.position.sub(moved);
      l.root.updateMatrixWorld(true);
      const into = Math.max(0, -now.clone().sub(was).dot(normal));
      if (!res || into > res.into) res = { normal: normal.clone(), into };
    }
    return res;
  }
}
