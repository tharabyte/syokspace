import * as THREE from 'three';

/**
 * The planets, at their real positions for today. Orbits from NASA JPL's approximate
 * Keplerian elements (Standish, valid 1800 to 2050); the Moon from a short lunar series.
 * Planets are places to fly to, not to write on.
 */

export const AU_PC = 4.8481368e-6;
const KM_PC = 1 / 3.0856776e13;
const OBLIQUITY = THREE.MathUtils.degToRad(23.43928);

export interface PlanetDef {
  id: string;
  name: string;
  /** equatorial radius, km */
  radius: number;
  /** axial tilt, degrees */
  tilt: number;
  /** sidereal rotation, hours (negative = backwards) */
  day: number;
  year: string;
  dayText: string;
  moons: string;
  kind: string;
  color: string;
  /** J2000 elements and rates per century: a (AU), e, I, L, long. perihelion, long. node (degrees) */
  el?: [number, number, number, number, number, number];
  rate?: [number, number, number, number, number, number];
  rings?: boolean;
  atmosphere?: string;
  /** a dwarf planet */
  dwarf?: boolean;
  /** stretched shapes (Haumea), relative axes */
  shape?: [number, number, number];
}

export const PLANETS: PlanetDef[] = [
  { id: 'mercury', name: 'Mercury', radius: 2439.7, tilt: 0.03, day: 1407.6, year: '88 days', dayText: '59 Earth days', moons: 'None', kind: 'Rocky planet', color: '#b8aea4',
    el: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], rate: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081] },
  { id: 'venus', name: 'Venus', radius: 6051.8, tilt: 177.4, day: -5832.5, year: '225 days', dayText: '243 Earth days, backwards', moons: 'None', kind: 'Rocky planet, thick clouds', color: '#e8d3a2', atmosphere: '#f3dca8',
    el: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], rate: [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418] },
  { id: 'earth', name: 'Earth', radius: 6371, tilt: 23.44, day: 23.934, year: '365 days', dayText: '24 hours', moons: '1, the Moon', kind: 'Home', color: '#6fa7ff', atmosphere: '#7fb4ff',
    el: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0], rate: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0] },
  { id: 'mars', name: 'Mars', radius: 3389.5, tilt: 25.19, day: 24.623, year: '687 days', dayText: '24 hours 37 min', moons: '2, Phobos and Deimos', kind: 'Rocky planet', color: '#e0805a', atmosphere: '#e0a27f',
    el: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], rate: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343] },
  { id: 'jupiter', name: 'Jupiter', radius: 69911, tilt: 3.13, day: 9.925, year: '11.9 years', dayText: '9 hours 56 min', moons: '95 known', kind: 'Gas giant', color: '#d8b48a',
    el: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], rate: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106] },
  { id: 'saturn', name: 'Saturn', radius: 58232, tilt: 26.73, day: 10.656, year: '29.5 years', dayText: '10 hours 39 min', moons: '274 known', kind: 'Gas giant with rings', color: '#e6d1a0', rings: true,
    el: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], rate: [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794] },
  { id: 'uranus', name: 'Uranus', radius: 25362, tilt: 97.77, day: -17.24, year: '84 years', dayText: '17 hours, on its side', moons: '28 known', kind: 'Ice giant', color: '#a6e1ea',
    el: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503], rate: [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589] },
  { id: 'neptune', name: 'Neptune', radius: 24622, tilt: 28.32, day: 16.11, year: '165 years', dayText: '16 hours', moons: '16 known', kind: 'Ice giant', color: '#6f8cff',
    el: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], rate: [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664] },
];

/** Dwarf planets, from JPL's Small-Body Database (osculating elements, moved to J2000). */
const dwarf = (d: Omit<PlanetDef, 'rate' | 'dwarf' | 'kind'> & { n: number }): PlanetDef =>
  ({ ...d, kind: 'Dwarf planet', dwarf: true, rate: [0, 0, 0, d.n, 0, 0] });
export const DWARFS: PlanetDef[] = [
  dwarf({ id: 'ceres', name: 'Ceres', radius: 469.7, tilt: 4, day: 9.074, year: '4.6 years', dayText: '9 hours', moons: 'None', color: '#a89f94',
    el: [2.765552595, 0.079692295, 10.588027802, 158.745564, 153.542841, 80.24862682], n: 7827.47006 }),
  dwarf({ id: 'pluto', name: 'Pluto', radius: 1188.3, tilt: 122.5, day: -153.29, year: '248 years', dayText: '6.4 Earth days, backwards', moons: '5, the largest Charon', color: '#d9c2a6',
    el: [39.588629385, 0.251837878, 17.14771141, 238.771893, 224.001386, 110.29238405], n: 144.523543 }),
  dwarf({ id: 'eris', name: 'Eris', radius: 1163, tilt: 0, day: 378.9, year: '559 years', dayText: '15.8 Earth days', moons: '1, Dysnomia', color: '#e8e6e2',
    el: [67.933946879, 0.438238535, 43.925827948, 21.578056, 186.799694, 36.00477044], n: 64.29305 }),
  dwarf({ id: 'haumea', name: 'Haumea', radius: 798, tilt: 0, day: 3.915, year: '284 years', dayText: '3 hours 55 min, egg-shaped from the spin', moons: "2, Hi'iaka and Namaka", color: '#e6e6ea',
    el: [43.060290237, 0.194443015, 28.20847393, 192.007688, 2.476603, 121.78605613], n: 127.40277, shape: [1.32, 1.05, 0.67] }),
  dwarf({ id: 'makemake', name: 'Makemake', radius: 715, tilt: 0, day: 22.83, year: '306 years', dayText: '23 hours', moons: '1, MK2', color: '#c98d6a',
    el: [45.570933173, 0.158888995, 29.027856037, 155.390329, 16.387107, 79.29483382], n: 117.020626 }),
];

export const MOON: PlanetDef = { id: 'moon', name: 'Moon', radius: 1737.4, tilt: 6.68, day: 655.7, year: '27.3 days around Earth', dayText: '29.5 Earth days', moons: '', kind: "Earth's moon", color: '#cfcac2' };

export interface PlanetBody {
  kind: 'planet';
  key: string;
  real: true;
  name: string;
  /** parsecs, three.js axes */
  pos: THREE.Vector3;
  /** radius in parsecs */
  radius: number;
  def: PlanetDef;
}

/** Ecliptic (x, y, z) in AU to three.js axes in parsecs: equatorial (x, z, -y). */
function eclipticToThree(x: number, y: number, z: number, scale: number) {
  const ye = y * Math.cos(OBLIQUITY) - z * Math.sin(OBLIQUITY);
  const ze = y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY);
  return new THREE.Vector3(x * scale, ze * scale, -ye * scale);
}

function kepler(M: number, e: number) {
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}

/** Heliocentric position in parsecs for a date. */
export function planetPosition(p: PlanetDef, date: Date) {
  const T = (date.getTime() / 86400000 + 2440587.5 - 2451545.0) / 36525;
  const [a, e, I, L, wbar, node] = p.el!.map((v, i) => v + p.rate![i] * T);
  const rad = THREE.MathUtils.degToRad;
  const w = rad(wbar - node), O = rad(node), inc = rad(I);
  let M = rad(L - wbar);
  M = ((M + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  const E = kepler(M, e);
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(inc), sI = Math.sin(inc);
  const x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  const y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  const z = sw * sI * xp + cw * sI * yp;
  return eclipticToThree(x, y, z, AU_PC);
}

/** The Moon relative to Earth, in parsecs (low-precision lunar theory, good to a degree or so). */
export function moonOffset(date: Date) {
  const d = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const rad = THREE.MathUtils.degToRad;
  const L = rad(218.316 + 13.176396 * d), M = rad(134.963 + 13.064993 * d), F = rad(93.272 + 13.22935 * d);
  const lon = L + rad(6.289) * Math.sin(M), lat = rad(5.128) * Math.sin(F);
  const dist = 385001 - 20905 * Math.cos(M);
  const x = dist * Math.cos(lat) * Math.cos(lon), y = dist * Math.cos(lat) * Math.sin(lon), z = dist * Math.sin(lat);
  return eclipticToThree(x, y, z, KM_PC);
}

export { KM_PC };
