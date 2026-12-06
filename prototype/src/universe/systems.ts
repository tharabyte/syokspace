import * as THREE from 'three';
import { PLANETS, DWARFS, AU_PC, KM_PC, MOON, planetPosition, moonOffset, type PlanetDef } from './planets';
import { hash, rng } from './rng';

/**
 * Planetary systems. Three sources, each labelled:
 *  - our Solar System: real positions for today (JPL elements);
 *  - real exoplanets around their real host stars (NASA Exoplanet Archive);
 *  - every other star gets a generated system from its key: same for everyone, always there.
 * Planets are places to fly to; they do not hold notes.
 */

export type PlanetType = 'lava' | 'rocky' | 'desert' | 'ocean' | 'temperate' | 'ice' | 'gas' | 'ice-giant';

export const TYPE_TEXT: Record<PlanetType, string> = {
  lava: 'Lava world', rocky: 'Rocky planet', desert: 'Desert world', ocean: 'Ocean world',
  temperate: 'Temperate world', ice: 'Frozen world', gas: 'Gas giant', 'ice-giant': 'Ice giant',
};

export interface PlanetBody {
  kind: 'planet';
  key: string;
  /** real for the Solar System and catalogued exoplanets */
  real: boolean;
  source: 'solar' | 'exoplanet' | 'generated';
  name: string;
  /** parsecs, three.js axes */
  pos: THREE.Vector3;
  /** radius in parsecs */
  radius: number;
  /** radius in Earth radii */
  earthRadii: number;
  host: string;
  hostName: string;
  /** distance from its star, AU */
  a: number;
  /** orbital period, days */
  period: number | null;
  type: PlanetType;
  /** equilibrium temperature, K */
  temp: number | null;
  massEarth: number | null;
  discovered?: { year: number; method: string };
  def?: PlanetDef;
  seed: number;
  rings: boolean;
  /** tilt of the spin axis, radians */
  tilt: number;
}

export interface ExoData {
  hosts: { name: string; star: number; also?: number[]; pos?: [number, number, number]; teff: number | null; rad: number | null; absMag: number }[];
  planets: { n: string; h: number; a: number | null; r: number | null; p: number | null; e: number | null; t: number | null; m: number | null; y: number | null; d: string }[];
}

export async function loadExoplanets(): Promise<ExoData> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/exoplanets.json`);
  return r.json();
}

const EARTH_KM = 6371;
const LETTERS = 'bcdefghijk';

function classify(tempK: number, re: number): PlanetType {
  if (re >= 6) return 'gas';
  if (re >= 2.6) return tempK < 120 ? 'ice-giant' : re > 4 ? 'gas' : 'ice-giant';
  if (tempK > 900) return 'lava';
  if (tempK > 380) return 'desert';
  if (tempK > 240) return re > 1.3 ? 'ocean' : 'temperate';
  if (tempK > 150) return 'rocky';
  return 'ice';
}

/** A tilted orbit plane per system, and a phase per planet, both from seeds. */
function orbitPoint(seed: number, aAU: number, phase: number) {
  const r = rng(seed);
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(r.range(-1.2, 1.2), r.range(0, Math.PI * 2), r.range(-0.4, 0.4)));
  const ang = phase * Math.PI * 2;
  return new THREE.Vector3(Math.cos(ang) * aAU, 0, Math.sin(ang) * aAU).applyQuaternion(tilt).multiplyScalar(AU_PC);
}

/** How far through its year a planet is today (stable for everyone). */
function phaseToday(periodDays: number, seed: number) {
  const days = Date.now() / 86400000;
  return ((days / periodDays + (seed % 1000) / 1000) % 1 + 1) % 1;
}

export function solarPlanets(sunKey: string, date = new Date()): PlanetBody[] {
  const mk = (p: PlanetDef, pos: THREE.Vector3, a: number, period: number | null): PlanetBody => ({
    kind: 'planet', key: `pl:${p.id}`, real: true, source: 'solar', name: p.name, pos, radius: p.radius * KM_PC, earthRadii: p.radius / EARTH_KM,
    host: p.id === 'moon' ? 'pl:earth' : sunKey, hostName: p.id === 'moon' ? 'Earth' : 'Sun', a, period, type: p.dwarf && p.id !== 'ceres' ? 'ice' : 'rocky', temp: null, massEarth: null,
    def: p, seed: hash(p.id.length, p.radius), rings: !!p.rings, tilt: THREE.MathUtils.degToRad(p.tilt),
  });
  const list = [...PLANETS, ...DWARFS].map((p) => mk(p, planetPosition(p, date), p.el![0], null));
  const earth = list.find((b) => b.def!.id === 'earth')!;
  list.push(mk(MOON, earth.pos.clone().add(moonOffset(date)), 0.00257, 27.32));
  return list;
}

export function exoPlanets(exo: ExoData, hostIdx: number, hostKey: string, hostName: string, hostPos: THREE.Vector3, idxs: number[]): PlanetBody[] {
  const host = exo.hosts[hostIdx];
  const lum = Math.pow(10, (4.83 - host.absMag) / 2.5);
  const sysSeed = hash(hostIdx, 77);
  return idxs.map((i) => {
    const p = exo.planets[i];
    const period = p.p ?? null;
    const a = p.a ?? (period ? Math.cbrt(Math.pow(period / 365.25, 2)) : 0.1);
    const re = p.r ?? (p.m ? Math.min(13, Math.pow(p.m, p.m > 120 ? 0.01 : 0.55)) : 1.5);
    const temp = p.t ?? 278 * Math.pow(lum, 0.25) / Math.sqrt(a);
    const seed = hash(i, 911);
    return {
      kind: 'planet', key: `pl:x:${i}`, real: true, source: 'exoplanet', name: p.n,
      pos: hostPos.clone().add(orbitPoint(sysSeed, a, phaseToday(period ?? 365, seed))),
      radius: re * EARTH_KM * KM_PC, earthRadii: re, host: hostKey, hostName, a, period, type: classify(temp, re), temp, massEarth: p.m,
      discovered: p.y ? { year: p.y, method: p.d } : undefined, seed, rings: re > 7 && seed % 3 === 0, tilt: (seed % 100) / 100 * 0.6,
    };
  });
}

/** A generated system for a star: 0 to 8 planets, laid out by the star's brightness. */
export function generatedPlanets(starKey: string, starName: string, starPos: THREE.Vector3, absMag: number): PlanetBody[] {
  const seed = hash(...[...starKey].map((c) => c.charCodeAt(0)));
  const r = rng(seed);
  const lum = Math.pow(10, (4.83 - absMag) / 2.5);
  // very bright, short-lived stars rarely keep planets; most others have a few
  const n = lum > 5000 ? (r.next() < 0.3 ? 1 : 0) : Math.min(8, r.poisson(lum > 50 ? 2.2 : 3.6));
  const list: PlanetBody[] = [];
  const habitable = Math.sqrt(Math.max(lum, 1e-4));
  let a = habitable * r.range(0.08, 0.3);
  for (let k = 0; k < n; k++) {
    a *= r.range(1.45, 2.1);
    const temp = 278 * Math.pow(lum, 0.25) / Math.sqrt(a);
    const giantChance = a > habitable * 2.5 ? 0.6 : a > habitable ? 0.2 : 0.06;
    const re = r.next() < giantChance ? (r.next() < 0.55 ? r.range(7, 12.5) : r.range(3, 4.4)) : r.range(0.35, 1.9);
    const period = 365.25 * Math.sqrt(Math.pow(a, 3) / Math.max(lum, 0.01) ** 0.75);
    const pseed = hash(seed, k + 1);
    list.push({
      kind: 'planet', key: `pl:${starKey}#${k}`, real: false, source: 'generated', name: `${starName} ${LETTERS[k]}`,
      pos: starPos.clone().add(orbitPoint(seed, a, phaseToday(period, pseed))),
      radius: re * EARTH_KM * KM_PC, earthRadii: re, host: starKey, hostName: starName, a, period, type: classify(temp, re), temp, massEarth: null,
      seed: pseed, rings: re > 6 && r.next() < 0.35, tilt: r.range(0, 0.5),
    });
  }
  return list;
}
