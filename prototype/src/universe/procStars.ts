import * as THREE from 'three';
import { density, type Galaxy } from './galaxy';
import { hash, rng } from './rng';

/**
 * Generated stars around the ship, in nested grids. Small cells close by hold
 * ordinary stars; big cells further out hold only the rare bright ones you could
 * actually see from that far. Every cell is generated from its coordinates alone,
 * so it comes back identical whenever you return.
 */
interface Level {
  size: number;
  max: number;
  reach: number; // in cells
  sphere: boolean;
  magBright: number;
  magFaint: number;
  frac: number;
}

const LEVELS: Level[] = [
  { size: 8, max: 500, reach: 2, sphere: false, magBright: 3.5, magFaint: 8, frac: 0.25 },
  { size: 40, max: 1000, reach: 2, sphere: false, magBright: 0.5, magFaint: 3.5, frac: 0.012 },
  { size: 200, max: 1500, reach: 2, sphere: true, magBright: -2.5, magFaint: 0.5, frac: 0.0004 },
  { size: 1000, max: 2500, reach: 2, sphere: true, magBright: -7, magFaint: -2.5, frac: 0.00001 },
];

/** No generated stars this close to the Sun: the real catalogue covers it. */
const REAL_ZONE = 600;
const REAL_FADE = 900;

export interface Cell {
  id: string;
  level: number;
  origin: THREE.Vector3;
  galaxy: Galaxy;
  count: number;
  local: Float32Array; // xyz relative to origin
  absMag: Float32Array;
  ci: Float32Array;
  points: THREE.Points | null;
}

export function procKey(cell: Cell, i: number) {
  return `p:${cell.id}:${i}`;
}

export class ProcStars {
  readonly cells = new Map<string, Cell>();
  private wanted: { id: string; level: number; c: [number, number, number]; d: number }[] = [];
  onAdd: (c: Cell) => void = () => {};
  onRemove: (c: Cell) => void = () => {};

  /** Works out which cells should exist around `pos`; creates a few per call within the time budget. */
  update(pos: THREE.Vector3, galaxies: Galaxy[], budgetMs = 3) {
    const t0 = performance.now();
    const want = new Map<string, { level: number; c: [number, number, number]; d: number }>();
    LEVELS.forEach((L, li) => {
      const bx = Math.floor(pos.x / L.size), by = Math.floor(pos.y / L.size), bz = Math.floor(pos.z / L.size);
      for (let dx = -L.reach; dx <= L.reach; dx++)
        for (let dy = -L.reach; dy <= L.reach; dy++)
          for (let dz = -L.reach; dz <= L.reach; dz++) {
            const cx = bx + dx, cy = by + dy, cz = bz + dz;
            const ccx = (cx + 0.5) * L.size - pos.x, ccy = (cy + 0.5) * L.size - pos.y, ccz = (cz + 0.5) * L.size - pos.z;
            const d = Math.hypot(ccx, ccy, ccz);
            if (L.sphere && d > (L.reach + 0.4) * L.size) continue;
            want.set(`${li}:${cx}:${cy}:${cz}`, { level: li, c: [cx, cy, cz], d: d / L.size });
          }
    });
    for (const [id, cell] of this.cells) {
      if (!want.has(id)) { this.onRemove(cell); this.cells.delete(id); }
    }
    this.wanted = [...want].filter(([id]) => !this.cells.has(id)).map(([id, w]) => ({ id, ...w })).sort((a, b) => a.d - b.d);
    for (const w of this.wanted) {
      if (performance.now() - t0 > budgetMs) break;
      const cell = this.build(w.id, w.level, w.c, galaxies);
      this.cells.set(w.id, cell);
      if (cell.count) this.onAdd(cell);
    }
  }

  get pending() { return this.wanted.length; }

  build(id: string, level: number, [cx, cy, cz]: [number, number, number], galaxies: Galaxy[]): Cell {
    const L = LEVELS[level];
    const origin = new THREE.Vector3(cx * L.size, cy * L.size, cz * L.size);
    const center = origin.clone().addScalar(L.size / 2);
    let best: Galaxy | null = null, bestD = 0;
    for (const g of galaxies) {
      const d = density(g, center);
      if (d > bestD) { bestD = d; best = g; }
    }
    const empty: Cell = { id, level, origin, galaxy: best ?? galaxies[0], count: 0, local: new Float32Array(0), absMag: new Float32Array(0), ci: new Float32Array(0), points: null };
    if (!best || bestD <= 0) return empty;
    let weight = 1;
    if (best.key === 'mw') {
      const fromSun = center.length();
      if (fromSun < REAL_ZONE) return empty;
      weight = THREE.MathUtils.smoothstep(fromSun, REAL_ZONE, REAL_FADE);
    }
    const r = rng(hash(level, cx, cy, cz, 4242));
    const mean = bestD * L.size ** 3 * L.frac * weight;
    const n = Math.min(L.max, r.poisson(mean));
    if (!n) return empty;
    const local = new Float32Array(n * 3), absMag = new Float32Array(n), ci = new Float32Array(n);
    const p = new THREE.Vector3();
    let k = 0;
    for (let i = 0; i < n * 3 && k < n; i++) {
      const x = r.next() * L.size, y = r.next() * L.size, z = r.next() * L.size;
      // follow the density inside big cells, so discs and arms keep their shape
      if (L.size >= 200) {
        p.set(origin.x + x, origin.y + y, origin.z + z);
        if (r.next() * bestD * 1.6 > density(best, p)) continue;
      }
      local[k * 3] = x; local[k * 3 + 1] = y; local[k * 3 + 2] = z;
      const t = r.next();
      const M = L.magFaint - (L.magFaint - L.magBright) * t * t;
      absMag[k] = M;
      ci[k] = starColour(M, r.next(), r.gauss());
      k++;
    }
    return { id, level, origin, galaxy: best, count: k, local: local.subarray(0, k * 3), absMag: absMag.subarray(0, k), ci: ci.subarray(0, k), points: null };
  }
}

/** A plausible B-V colour for a star of this brightness: main sequence, with giants mixed in. */
function starColour(M: number, pick: number, g: number): number {
  if (M < -2.5) return pick < 0.55 ? -0.25 + 0.08 * g : 1.55 + 0.15 * g;
  if (M < 0.5) return pick < 0.45 ? -0.12 + 0.1 * g : 1.15 + 0.2 * g;
  if (M < 3.5 && pick < 0.25) return 1.05 + 0.12 * g;
  return THREE.MathUtils.clamp(0.0 + (M - 1) * 0.19 + 0.06 * g, -0.3, 1.9);
}
