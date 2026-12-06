import * as THREE from 'three';
import { hash, noise3, rng } from './rng';

/** Distances are parsecs throughout. The Sun is the origin. */

// J2000 equatorial -> galactic rotation (rows), standard IAU values.
const T = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.44482963, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
];
/** Galactic (x to galactic centre, y to l=90°, z to north galactic pole) -> three.js axes. */
export function galToThree(gx: number, gy: number, gz: number, out = new THREE.Vector3()) {
  const ex = T[0][0] * gx + T[1][0] * gy + T[2][0] * gz;
  const ey = T[0][1] * gx + T[1][1] * gy + T[2][1] * gz;
  const ez = T[0][2] * gx + T[1][2] * gy + T[2][2] * gz;
  return out.set(ex, ez, -ey);
}

export interface Galaxy {
  key: string;
  name: string;
  real: boolean;
  source?: string;
  center: THREE.Vector3;
  /** visible radius, pc */
  radius: number;
  /** de Vaucouleurs T-type: <= -2 elliptical, 0..8 spiral, >= 9 irregular */
  type: number;
  axisRatio: number;
  absK: number;
  seed: number;
  normal: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
  arms: number;
  pitch: number;
  armPhase: number;
}

const SUN_R = 8178;

export function makeMilkyWay(): Galaxy {
  const center = galToThree(SUN_R, 0, -20);
  const normal = galToThree(0, 0, 1).normalize();
  const u = center.clone().negate().normalize(); // centre -> Sun
  const v = new THREE.Vector3().crossVectors(normal, u).normalize();
  return {
    key: 'mw', name: 'Milky Way', real: true, source: 'Our galaxy, modelled from its measured structure',
    center, radius: 15000, type: 4, axisRatio: 1, absK: -24, seed: 7,
    normal, u, v, arms: 4, pitch: 12 * Math.PI / 180,
    // arms placed so the Sun sits between the Perseus and Sagittarius arms
    armPhase: -0.5 * (Math.PI / 2),
  };
}

export function makeGalaxy(p: {
  key: string; name: string; real: boolean; source?: string; center: THREE.Vector3; diameter: number; type: number; axisRatio: number; absK: number; seed: number;
}): Galaxy {
  const r = rng(p.seed);
  // Orient the disc so that, seen from Earth, it is as tilted as its measured axis ratio says.
  const los = p.center.lengthSq() > 0 ? p.center.clone().normalize() : new THREE.Vector3(0, 0, 1);
  const tmp = Math.abs(los.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const p1 = new THREE.Vector3().crossVectors(los, tmp).normalize();
  const p2 = new THREE.Vector3().crossVectors(los, p1).normalize();
  const a = r.next() * Math.PI * 2;
  const perp = p1.multiplyScalar(Math.cos(a)).add(p2.multiplyScalar(Math.sin(a)));
  const ba = THREE.MathUtils.clamp(p.axisRatio, 0.1, 1);
  const normal = los.clone().multiplyScalar(ba).addScaledVector(perp, Math.sqrt(1 - ba * ba)).normalize();
  const t2 = Math.abs(normal.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(normal, t2).normalize();
  const v = new THREE.Vector3().crossVectors(normal, u).normalize();
  return {
    key: p.key, name: p.name, real: p.real, source: p.source, center: p.center,
    radius: Math.max(800, p.diameter / 2), type: p.type, axisRatio: ba, absK: p.absK, seed: p.seed,
    normal, u, v,
    arms: p.type >= 9 ? 0 : r.next() < 0.6 ? 2 : r.next() < 0.7 ? 4 : 3,
    pitch: (9 + r.next() * 16) * Math.PI / 180,
    armPhase: r.next() * Math.PI * 2,
  };
}

export function galaxyKind(t: number): 'elliptical' | 'lenticular' | 'spiral' | 'irregular' {
  if (t <= -4) return 'elliptical';
  if (t < 0) return 'lenticular';
  if (t >= 9) return 'irregular';
  return 'spiral';
}

const tmpV = new THREE.Vector3();

/** Raw stellar density shape at a world position (unnormalised). */
function shape(g: Galaxy, p: THREE.Vector3): number {
  tmpV.subVectors(p, g.center);
  const z = tmpV.dot(g.normal);
  const x = tmpV.dot(g.u), y = tmpV.dot(g.v);
  const R = Math.hypot(x, y);
  const Rg = g.radius;
  if (R > Rg * 1.35 || Math.abs(z) > Rg * 0.6) return 0;
  const kind = galaxyKind(g.type);
  if (kind === 'elliptical') {
    const q = 0.75;
    return 6 * Math.exp(-Math.sqrt(R * R + (z / q) * (z / q)) / (0.16 * Rg));
  }
  const h = 0.173 * Rg, zh = (kind === 'irregular' ? 0.06 : 0.02) * Rg;
  let disk = Math.exp(-R / h) * Math.exp(-Math.abs(z) / zh);
  if (g.arms > 0 && kind === 'spiral') disk *= 0.35 + 1.4 * armStrength(g, R, Math.atan2(y, x));
  if (kind === 'irregular') disk *= 0.4 + 1.2 * noise3(x / (0.15 * Rg), y / (0.15 * Rg), z / (0.15 * Rg), g.seed);
  const r = Math.hypot(R, z);
  const bulgeK = kind === 'lenticular' ? 30 : g.type <= 2 ? 20 : g.type <= 5 ? 8 : 2;
  const bulge = bulgeK * Math.exp(-r / (0.04 * Rg));
  return disk + bulge;
}

export function armStrength(g: Galaxy, R: number, theta: number): number {
  if (g.arms <= 0 || R < 1) return 0;
  const w = 0.035 * g.radius;
  const sp = Math.sin(g.pitch), tp = Math.tan(g.pitch);
  const base = Math.log(R / (SUN_R / 15000 * g.radius)) / tp + g.armPhase;
  let best = 0;
  for (let k = 0; k < g.arms; k++) {
    let d = theta - (base + (k * 2 * Math.PI) / g.arms);
    d = ((d % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    const across = R * d * sp;
    best = Math.max(best, Math.exp(-(across * across) / (2 * w * w)));
  }
  return best;
}

let norm = 0;
/** Stars per cubic parsec at a world position. Calibrated to ~0.1 /pc³ at the Sun. */
export function density(g: Galaxy, p: THREE.Vector3): number {
  if (!norm) {
    const mw = makeMilkyWay();
    norm = 0.1 / shape(mw, new THREE.Vector3(0, 0, 0));
  }
  return norm * shape(g, p);
}

export interface GalaxyCloud {
  positions: Float32Array; // relative to galaxy centre, three.js axes
  colors: Float32Array;
  sizes: Float32Array;
  count: number;
}

/**
 * A particle model of a whole galaxy, for seeing it from outside or far inside.
 * Particle colour carries brightness: the bulge is many dim overlapping particles,
 * the old disc a smooth warm glow, the arms young blue light with bright knots.
 */
export function buildCloud(g: Galaxy, count: number): GalaxyCloud {
  const r = rng(hash(g.seed, 991));
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const kind = galaxyKind(g.type);
  const Rg = g.radius;
  const h = 0.2 * Rg;
  const bulgeFrac = kind === 'elliptical' ? 1 : kind === 'lenticular' ? 0.35 : g.type <= 2 ? 0.16 : g.type <= 5 ? 0.09 : 0.03;
  const spiral = kind === 'spiral' && g.arms > 0;
  const v = new THREE.Vector3();
  let n = 0, guard = 0;
  const put = (x: number, y: number, z: number, cr: number, cg: number, cb: number, size: number) => {
    v.copy(g.u).multiplyScalar(x).addScaledVector(g.v, y).addScaledVector(g.normal, z);
    positions[n * 3] = v.x; positions[n * 3 + 1] = v.y; positions[n * 3 + 2] = v.z;
    colors[n * 3] = cr; colors[n * 3 + 1] = cg; colors[n * 3 + 2] = cb;
    sizes[n] = size;
    n++;
  };
  while (n < count && guard++ < count * 60) {
    const pick = r.next();
    if (pick < bulgeFrac) {
      // bulge, or the whole body of an elliptical: smooth, warm, dim per particle
      const scale = kind === 'elliptical' ? 0.18 : 0.06;
      const rad = scale * Rg * -Math.log(Math.max(1e-6, r.next() * r.next()));
      if (rad > Rg * 1.2) continue;
      const a = r.next() * Math.PI * 2, c = r.range(-1, 1), sn = Math.sqrt(1 - c * c);
      const flat = kind === 'elliptical' ? 0.75 : 0.62;
      const k = kind === 'elliptical' ? 0.12 : 0.04;
      const warm = r.next();
      put(rad * sn * Math.cos(a), rad * sn * Math.sin(a), rad * c * flat, k, k * (0.8 + warm * 0.08), k * (0.6 + warm * 0.1), (0.025 + r.next() * 0.03) * Rg);
      continue;
    }
    const R = h * -Math.log(Math.max(1e-6, r.next() * r.next()));
    if (R > Rg * 1.25) continue;
    const th = r.next() * Math.PI * 2;
    const young = spiral ? r.next() < 0.5 : kind === 'irregular' ? r.next() < 0.6 : false;
    if (spiral && young) {
      const arm = armStrength(g, R, th);
      if (r.next() > 0.04 + 0.96 * arm * arm) continue;
    }
    if (kind === 'irregular') {
      const nz = noise3(Math.cos(th) * R / (0.18 * Rg), Math.sin(th) * R / (0.18 * Rg), 0, g.seed);
      if (r.next() > nz * nz * 1.8) continue;
    }
    const zh = (kind === 'irregular' ? 0.06 : young ? 0.015 : 0.024) * Rg * (0.6 + R / Rg);
    const z = zh * (r.next() < 0.5 ? 1 : -1) * -Math.log(Math.max(1e-6, r.next()));
    const x = R * Math.cos(th), y = R * Math.sin(th);
    if (young) {
      const knot = r.next();
      if (knot < 0.035) put(x, y, z, 1.6, 0.6, 0.9, (0.004 + r.next() * 0.004) * Rg); // glowing gas
      else if (knot < 0.14) put(x, y, z, 1.4, 1.55, 1.8, (0.002 + r.next() * 0.003) * Rg); // bright young clusters
      else put(x, y, z, 0.5, 0.58, 0.82, (0.008 + r.next() * 0.01) * Rg);
    } else {
      const k = 0.3;
      put(x, y, z, k, k * 0.9, k * 0.76, (0.014 + r.next() * 0.02) * Rg);
    }
  }
  return { positions, colors, sizes, count: n };
}
