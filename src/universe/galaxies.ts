import * as THREE from 'three';
import { makeGalaxy, type Galaxy } from './galaxy';
import { hash, noise3, rng } from './rng';

export const MPC = 1e6;

export interface GalaxyCatalog {
  count: number;
  /** x, y, z (pc from the Sun), diameter (pc), T-type, axis ratio, absolute K mag */
  f32: Float32Array;
  names: Record<string, string>;
  ungc: number;
}

export async function loadGalaxies(): Promise<GalaxyCatalog> {
  const base = import.meta.env.BASE_URL + 'data/';
  const [buf, meta] = await Promise.all([
    fetch(base + 'galaxies.f32').then((r) => r.arrayBuffer()),
    fetch(base + 'galaxies.json').then((r) => r.json()),
  ]);
  return { count: meta.count, f32: new Float32Array(buf), names: meta.names, ungc: meta.ungc };
}

/** A galaxy as drawn from far away: one soft sprite. */
export interface GalaxySprite {
  key: string;
  pos: THREE.Vector3;
  diameter: number;
  type: number;
  axisRatio: number;
  absK: number;
  name: string;
  real: boolean;
}

/** Survey galaxies have no common name; name them by survey and sky position, like astronomers do. */
export function surveyName(x: number, y: number, z: number) {
  const r = Math.hypot(x, y, z) || 1;
  const X = x / r, Y = -z / r, Z = y / r;
  let ra = Math.atan2(Y, X) * 12 / Math.PI;
  if (ra < 0) ra += 24;
  const dec = Math.asin(Z) * 180 / Math.PI;
  const hh = Math.floor(ra), mm = Math.floor((ra - hh) * 60);
  const sd = dec < 0 ? '-' : '+', ad = Math.abs(dec), dd = Math.floor(ad), dm = Math.floor((ad - dd) * 60);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `2MRS J${p2(hh)}${p2(mm)}${sd}${p2(dd)}${p2(dm)}`;
}

export function realGalaxy(cat: GalaxyCatalog, i: number): GalaxySprite {
  const f = cat.f32;
  const k = i * 7;
  return {
    key: `r:${i}`,
    pos: new THREE.Vector3(f[k], f[k + 1], f[k + 2]),
    diameter: f[k + 3],
    type: f[k + 4],
    axisRatio: f[k + 5],
    absK: f[k + 6],
    name: cat.names[i] ?? surveyName(f[k], f[k + 1], f[k + 2]),
    real: true,
  };
}

export function toGalaxy(s: GalaxySprite): Galaxy {
  return makeGalaxy({
    key: s.key, name: s.name, real: s.real,
    source: s.real ? 'Real position (UNGC / 2MASS Redshift Survey)' : 'Generated',
    center: s.pos, diameter: s.diameter, type: s.type, axisRatio: s.axisRatio, absK: s.absK,
    seed: hash(...s.key.split(':').slice(1).map(Number), s.real ? 1 : 2),
  });
}

/**
 * Generated galaxies beyond the surveys, laid out along a noise-made cosmic web
 * of filaments and voids. Cells are generated from their coordinates alone.
 */
const CELL = 20 * MPC;
const REACH = 3;
const SURVEY_EDGE = 90 * MPC;
const SURVEY_FADE = 170 * MPC;

export interface GalaxyCell {
  id: string;
  origin: THREE.Vector3;
  sprites: GalaxySprite[];
  points: THREE.Points | null;
}

const NAME_CHARS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
function genName(h: number) {
  let s = '';
  for (let i = 0; i < 6; i++) { s += NAME_CHARS[h % NAME_CHARS.length]; h = Math.floor(h / NAME_CHARS.length); }
  return `SKS ${s.slice(0, 3)}-${s.slice(3)}`;
}

export function webDensity(p: THREE.Vector3) {
  const s = 1 / (60 * MPC);
  const n = noise3(p.x * s, p.y * s, p.z * s, 11) * 0.65 + noise3(p.x * s * 2.7, p.y * s * 2.7, p.z * s * 2.7, 12) * 0.35;
  const ridge = 1 - Math.abs(n - 0.5) * 2; // high on the boundaries between noise cells: filaments
  return Math.pow(ridge, 5) * 3.2;
}

export function genGalaxyCell(id: string, cx: number, cy: number, cz: number): GalaxyCell {
  const origin = new THREE.Vector3(cx * CELL, cy * CELL, cz * CELL);
  const center = origin.clone().addScalar(CELL / 2);
  const fromHome = center.length();
  const cell: GalaxyCell = { id, origin, sprites: [], points: null };
  if (fromHome < SURVEY_EDGE) return cell;
  const weight = THREE.MathUtils.smoothstep(fromHome, SURVEY_EDGE, SURVEY_FADE);
  const r = rng(hash(cx, cy, cz, 777));
  const mean = 0.004 * (CELL / MPC) ** 3 * webDensity(center) * weight;
  const n = Math.min(600, r.poisson(mean));
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.set(origin.x + r.next() * CELL, origin.y + r.next() * CELL, origin.z + r.next() * CELL);
    if (r.next() * 3.2 > webDensity(p) + 0.15) continue;
    const t = r.next();
    const type = t < 0.22 ? -5 : t < 0.32 ? -2 : t < 0.9 ? Math.floor(1 + r.next() * 7) : 10;
    cell.sprites.push({
      key: `g:${cx}:${cy}:${cz}:${i}`,
      pos: p.clone(),
      diameter: 1000 * Math.exp(Math.log(18) + 0.55 * r.gauss()),
      type,
      axisRatio: 0.2 + 0.8 * r.next(),
      absK: -22 + 1.4 * r.gauss(),
      name: genName(hash(cx, cy, cz, i)),
      real: false,
    });
  }
  return cell;
}

export class ProcGalaxies {
  readonly cells = new Map<string, GalaxyCell>();
  onAdd: (c: GalaxyCell) => void = () => {};
  onRemove: (c: GalaxyCell) => void = () => {};

  update(pos: THREE.Vector3, budgetMs = 2) {
    const t0 = performance.now();
    const bx = Math.floor(pos.x / CELL), by = Math.floor(pos.y / CELL), bz = Math.floor(pos.z / CELL);
    const want = new Map<string, [number, number, number, number]>();
    for (let dx = -REACH; dx <= REACH; dx++)
      for (let dy = -REACH; dy <= REACH; dy++)
        for (let dz = -REACH; dz <= REACH; dz++) {
          const d = Math.hypot(dx, dy, dz);
          if (d > REACH + 0.5) continue;
          want.set(`${bx + dx}:${by + dy}:${bz + dz}`, [bx + dx, by + dy, bz + dz, d]);
        }
    for (const [id, c] of this.cells) if (!want.has(id)) { this.onRemove(c); this.cells.delete(id); }
    const todo = [...want].filter(([id]) => !this.cells.has(id)).sort((a, b) => a[1][3] - b[1][3]);
    for (const [id, [x, y, z]] of todo) {
      if (performance.now() - t0 > budgetMs) break;
      const c = genGalaxyCell(id, x, y, z);
      this.cells.set(id, c);
      if (c.sprites.length) this.onAdd(c);
    }
  }
}
