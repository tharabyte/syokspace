import * as THREE from 'three';
import type { StarData } from '../engine/data';
import { prettyBayer } from '../engine/data';
import { density, makeMilkyWay, type Galaxy } from './galaxy';
import { realGalaxy, toGalaxy, type GalaxyCatalog, type GalaxySprite } from './galaxies';
import { hash } from './rng';
import type { StationBody } from '../lib/stations.svelte';
import { exoPlanets, generatedPlanets, solarPlanets, type ExoData, type PlanetBody } from './systems';

export interface StarBody {
  kind: 'star';
  key: string;
  real: boolean;
  name: string;
  pos: THREE.Vector3;
  absMag: number;
  ci: number;
  /** 0..6 = O B A F G K M, 7 white dwarf, 255 unknown */
  cls: number;
  lum: number;
  constellation?: string;
  designation?: string;
  galaxy: string;
  isSun?: boolean;
}

export interface GalaxyBody {
  kind: 'galaxy';
  key: string;
  real: boolean;
  name: string;
  pos: THREE.Vector3;
  diameter: number;
  type: number;
  axisRatio: number;
  absK: number;
}

export type Body = StarBody | GalaxyBody | PlanetBody | StationBody;
export type { PlanetBody };

const NAME_CHARS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function generatedStarName(key: string) {
  let h = hash(...key.split(':').slice(1).map((s) => Number(s) || 0));
  let s = '';
  for (let i = 0; i < 6; i++) { s += NAME_CHARS[h % NAME_CHARS.length]; h = Math.floor(h / NAME_CHARS.length); }
  return `SKS ${s.slice(0, 2)}-${s.slice(2)}`;
}

function classFromMag(M: number, ci: number): number {
  if (ci < -0.2) return M < -3 ? 0 : 1;
  if (ci < 0.15) return 2;
  if (ci < 0.45) return 3;
  if (ci < 0.8) return 4;
  if (ci < 1.35) return 5;
  return 6;
}

export class Universe {
  readonly stars: StarData;
  readonly cat: GalaxyCatalog;
  readonly milkyWay: Galaxy;
  private realGalaxyCache = new Map<number, Galaxy>();
  /** spatial hash of real stars, 10 pc cells */
  private grid = new Map<string, number[]>();
  /** bodies seen recently (generated ones cannot be looked up from data alone) */
  readonly known = new Map<string, Body>();

  constructor(stars: StarData, cat: GalaxyCatalog) {
    this.stars = stars;
    this.cat = cat;
    this.milkyWay = makeMilkyWay();
    const f = stars.f32;
    // HYG puts the Sun 1 AU out (its distance from Earth); the planets orbit the true centre
    f[stars.sol * 5] = f[stars.sol * 5 + 1] = f[stars.sol * 5 + 2] = 0;
    for (let i = 0; i < stars.count; i++) {
      const k = `${Math.floor(f[i * 5] / 10)}:${Math.floor(f[i * 5 + 1] / 10)}:${Math.floor(f[i * 5 + 2] / 10)}`;
      const a = this.grid.get(k);
      if (a) a.push(i); else this.grid.set(k, [i]);
    }
  }

  realStar(i: number): StarBody {
    const d = this.stars;
    const f = d.f32;
    const n = d.byIndex.get(i);
    const isSun = i === d.sol;
    const hip = d.ids[i * 2];
    const bayer = prettyBayer(n?.bf);
    const name = isSun ? 'Sun' : n?.p ?? bayer ?? (hip ? `HIP ${hip}` : `HD ${d.ids[i * 2 + 1]}`);
    const desig = [bayer !== name ? bayer : undefined, hip && `HIP ${hip}` !== name ? `HIP ${hip}` : undefined].filter(Boolean).join(' · ') || undefined;
    const absMag = f[i * 5 + 3];
    return {
      kind: 'star', key: `h:${i}`, real: true, name,
      pos: new THREE.Vector3(f[i * 5], f[i * 5 + 1], f[i * 5 + 2]),
      absMag, ci: f[i * 5 + 4], cls: d.spect[i],
      lum: n?.lum ?? Math.pow(10, (4.83 - absMag) / 2.5),
      constellation: n?.con ? d.constellations[n.con] ?? n.con : undefined,
      designation: desig, galaxy: 'mw', isSun,
    };
  }

  // ---------- planets ----------

  exo: ExoData | null = null;
  /** star key (h:<i> or x:<host>) -> its catalogued planets */
  private exoByStar = new Map<string, { host: number; idxs: number[] }>();
  private systems = new Map<string, PlanetBody[]>();
  private planetIndex = new Map<string, PlanetBody>();

  setExoplanets(exo: ExoData) {
    this.exo = exo;
    const byHost = new Map<number, number[]>();
    exo.planets.forEach((p, i) => { const l = byHost.get(p.h) ?? []; l.push(i); byHost.set(p.h, l); });
    for (const [h, idxs] of byHost) {
      const host = exo.hosts[h];
      this.exoByStar.set(host.star >= 0 ? `h:${host.star}` : `x:${h}`, { host: h, idxs });
      for (const dup of host.also ?? []) this.exoByStar.set(`h:${dup}`, { host: h, idxs });
    }
  }

  /** Host stars from the exoplanet catalogue that are not in HYG. */
  exoHostStar(h: number): StarBody | undefined {
    const host = this.exo?.hosts[h];
    if (!host?.pos) return undefined;
    const t = host.teff ?? 5500;
    const ci = THREE.MathUtils.clamp(0.92 * (5040 / t) - 0.4, -0.3, 2);
    return {
      kind: 'star', key: `x:${h}`, real: true, name: host.name, pos: new THREE.Vector3(...host.pos),
      absMag: host.absMag, ci, cls: t > 30000 ? 0 : t > 10000 ? 1 : t > 7500 ? 2 : t > 6000 ? 3 : t > 5200 ? 4 : t > 3700 ? 5 : 6,
      lum: Math.pow(10, (4.83 - host.absMag) / 2.5), designation: 'Exoplanet host star', galaxy: 'mw',
    };
  }

  hasCatalogued(starKey: string) { return this.exoByStar.has(starKey) || starKey === `h:${this.stars.sol}`; }

  /** The planets of a star: the Solar System, catalogued exoplanets, or a generated system. */
  system(starKey: string): PlanetBody[] {
    let list = this.systems.get(starKey);
    if (list) return list;
    const star = this.body(starKey);
    if (!star || star.kind !== 'star') return [];
    const exo = this.exoByStar.get(starKey);
    if (starKey === `h:${this.stars.sol}`) list = solarPlanets(starKey);
    else if (exo && this.exo) {
      // one system per host, however many catalogue entries point at it
      const host = this.exo.hosts[exo.host];
      const primary = host.star >= 0 ? `h:${host.star}` : `x:${exo.host}`;
      if (primary !== starKey) { list = this.system(primary); this.systems.set(starKey, list); return list; }
      list = exoPlanets(this.exo, exo.host, starKey, star.name, star.pos, exo.idxs);
    }
    else list = generatedPlanets(starKey, star.name, star.pos, star.absMag);
    this.systems.set(starKey, list);
    for (const p of list) this.planetIndex.set(p.key, p);
    return list;
  }

  planet(key: string): PlanetBody | undefined {
    const hit = this.planetIndex.get(key);
    if (hit) return hit;
    const rest = key.slice(3);
    if (rest.startsWith('x:')) {
      const i = +rest.slice(2), p = this.exo?.planets[i];
      if (!p || !this.exo) return undefined;
      const host = this.exo.hosts[p.h];
      this.system(host.star >= 0 ? `h:${host.star}` : `x:${p.h}`);
    } else if (rest.includes('#')) {
      this.system(rest.slice(0, rest.lastIndexOf('#')));
    } else {
      this.system(`h:${this.stars.sol}`);
    }
    return this.planetIndex.get(key);
  }

  generatedStar(key: string, pos: THREE.Vector3, absMag: number, ci: number, galaxy: Galaxy): StarBody {
    const known = this.known.get(key);
    if (known?.kind === 'star') return known;
    const b: StarBody = {
      kind: 'star', key, real: false, name: generatedStarName(key), pos: pos.clone(), absMag, ci,
      cls: classFromMag(absMag, ci), lum: Math.pow(10, (4.83 - absMag) / 2.5), galaxy: galaxy.key,
    };
    this.known.set(key, b);
    return b;
  }

  galaxyBody(s: GalaxySprite): GalaxyBody {
    return { kind: 'galaxy', key: s.key, real: s.real, name: s.name, pos: s.pos, diameter: s.diameter, type: s.type, axisRatio: s.axisRatio, absK: s.absK };
  }

  milkyWayBody(): GalaxyBody {
    const g = this.milkyWay;
    return { kind: 'galaxy', key: 'mw', real: true, name: 'Milky Way', pos: g.center, diameter: g.radius * 2, type: 4, axisRatio: 1, absK: -24 };
  }

  /** Resolve a key back to a body: real stars and galaxies from data, generated ones from memory. */
  body(key: string): Body | undefined {
    if (key.startsWith('h:')) return this.realStar(+key.slice(2));
    if (key.startsWith('pl:')) return this.planet(key);
    if (key.startsWith('x:')) return this.exoHostStar(+key.slice(2));
    if (key === 'mw') return this.milkyWayBody();
    if (key.startsWith('r:')) return this.galaxyBody(realGalaxy(this.cat, +key.slice(2)));
    return this.known.get(key);
  }

  galaxyFor(key: string): Galaxy | undefined {
    if (key === 'mw') return this.milkyWay;
    if (key.startsWith('r:')) {
      const i = +key.slice(2);
      let g = this.realGalaxyCache.get(i);
      if (!g) { g = toGalaxy(realGalaxy(this.cat, i)); this.realGalaxyCache.set(i, g); }
      return g;
    }
    return undefined;
  }

  /** Real galaxies whose extent the position is near; used for density and nearby clouds. */
  realGalaxiesNear(pos: THREE.Vector3, factor: number): Galaxy[] {
    const out: Galaxy[] = [];
    const f = this.cat.f32;
    for (let i = 0; i < this.cat.count; i++) {
      const k = i * 7;
      const dx = f[k] - pos.x, dy = f[k + 1] - pos.y, dz = f[k + 2] - pos.z;
      const r = f[k + 3] / 2;
      const lim = Math.max(r, 800) * factor;
      if (dx * dx + dy * dy + dz * dz < lim * lim) out.push(this.galaxyFor(`r:${i}`)!);
    }
    return out;
  }

  gridCell(x: number, y: number, z: number) {
    return this.grid.get(`${x}:${y}:${z}`);
  }

  /** Distance to the nearest real star, or Infinity outside the catalogue. */
  nearestRealStar(pos: THREE.Vector3, skip?: number): number {
    if (pos.length() > 3000) return Infinity;
    const f = this.stars.f32;
    const bx = Math.floor(pos.x / 10), by = Math.floor(pos.y / 10), bz = Math.floor(pos.z / 10);
    let best = Infinity;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const a = this.grid.get(`${bx + dx}:${by + dy}:${bz + dz}`);
          if (!a) continue;
          for (const i of a) {
            if (i === skip) continue;
            const d = Math.hypot(f[i * 5] - pos.x, f[i * 5 + 1] - pos.y, f[i * 5 + 2] - pos.z);
            if (d < best) best = d;
          }
        }
    return best;
  }

  /** Typical spacing between stars here, from whichever galaxy is densest at this point. */
  starSpacing(pos: THREE.Vector3, near: Galaxy[]): number {
    let n = density(this.milkyWay, pos);
    for (const g of near) n = Math.max(n, density(g, pos));
    return n > 1e-9 ? 0.55 * Math.pow(n, -1 / 3) : Infinity;
  }
}
