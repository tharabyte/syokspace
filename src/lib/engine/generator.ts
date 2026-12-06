// The generated universe beyond the catalogues. Stars live in nested grids of cells: small cells
// near you hold ordinary stars, big cells further out only the rare bright ones you could see
// from that far. Galaxies beyond the surveys follow a noise-made cosmic web. Every cell is made
// from its coordinates alone, so it is the same for everyone, every time.
// Any change here moves or removes generated places that notes are stored on: a breaking change.
import { MathUtils, Vector3 } from 'three';
import { density, type Galaxy } from './galaxy.ts';
import { formatPlace, type PlaceKey } from './places.ts';
import { hash, noise3, rng } from './rng.ts';

export interface StarLevel {
	/** cell edge, pc */
	size: number;
	/** most stars one cell holds */
	max: number;
	/** cells generated on each side of the one you are in */
	reach: number;
	/** keep only the cells inside a sphere, not the whole cube */
	sphere: boolean;
	magBright: number;
	magFaint: number;
	/** share of all stars bright enough for this level */
	frac: number;
}

export const STAR_LEVELS: readonly StarLevel[] = [
	{ size: 8, max: 500, reach: 2, sphere: false, magBright: 3.5, magFaint: 8, frac: 0.25 },
	{ size: 40, max: 1000, reach: 2, sphere: false, magBright: 0.5, magFaint: 3.5, frac: 0.012 },
	{ size: 200, max: 1500, reach: 2, sphere: true, magBright: -2.5, magFaint: 0.5, frac: 0.0004 },
	{ size: 1000, max: 2500, reach: 2, sphere: true, magBright: -7, magFaint: -2.5, frac: 0.00001 }
];

/** No generated stars this close to the Sun: the real catalogue covers it. */
export const REAL_ZONE = 600;
const REAL_FADE = 900;

export interface StarCell {
	level: number;
	cx: number;
	cy: number;
	cz: number;
	/** corner of the cell, pc */
	origin: Vector3;
	/** key of the galaxy these stars belong to; '' when empty */
	galaxy: string;
	count: number;
	/** x, y, z relative to `origin` */
	local: Float32Array;
	absMag: Float32Array;
	ci: Float32Array;
}

/** The galaxies whose stars could be at a point, the Milky Way first. Must not depend on where you are. */
export type GalaxiesAt = (x: number, y: number, z: number) => readonly Galaxy[];

export function starCellId(level: number, cx: number, cy: number, cz: number): string {
	return `${level}:${cx}:${cy}:${cz}`;
}

export function generatedStarKey(cell: StarCell, i: number): PlaceKey {
	return formatPlace({
		kind: 'genStar',
		level: cell.level,
		cx: cell.cx,
		cy: cell.cy,
		cz: cell.cz,
		i
	});
}

const NAME_CHARS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function code(h: number): string {
	let s = '';
	for (let i = 0; i < 6; i++) {
		s += NAME_CHARS[h % NAME_CHARS.length];
		h = Math.floor(h / NAME_CHARS.length);
	}
	return s;
}

/** A generated star's name, like a catalogue number: "SKS 4F-QW2A". */
export function generatedStarName(level: number, cx: number, cy: number, cz: number, i: number) {
	const s = code(hash(level, cx, cy, cz, i));
	return `SKS ${s.slice(0, 2)}-${s.slice(2)}`;
}

/** A plausible B-V colour for a star this bright: main sequence, with giants mixed in. */
function starColour(M: number, pick: number, g: number): number {
	if (M < -2.5) return pick < 0.55 ? -0.25 + 0.08 * g : 1.55 + 0.15 * g;
	if (M < 0.5) return pick < 0.45 ? -0.12 + 0.1 * g : 1.15 + 0.2 * g;
	if (M < 3.5 && pick < 0.25) return 1.05 + 0.12 * g;
	return MathUtils.clamp(0.0 + (M - 1) * 0.19 + 0.06 * g, -0.3, 1.9);
}

const EMPTY = new Float32Array(0);

export function generateStarCell(
	level: number,
	cx: number,
	cy: number,
	cz: number,
	galaxiesAt: GalaxiesAt
): StarCell {
	const L = STAR_LEVELS[level];
	const origin = new Vector3(cx * L.size, cy * L.size, cz * L.size);
	const mx = origin.x + L.size / 2;
	const my = origin.y + L.size / 2;
	const mz = origin.z + L.size / 2;
	const cell: StarCell = {
		level,
		cx,
		cy,
		cz,
		origin,
		galaxy: '',
		count: 0,
		local: EMPTY,
		absMag: EMPTY,
		ci: EMPTY
	};
	let best: Galaxy | null = null;
	let bestD = 0;
	for (const g of galaxiesAt(mx, my, mz)) {
		const d = density(g, mx, my, mz);
		if (d > bestD) {
			bestD = d;
			best = g;
		}
	}
	if (!best || bestD <= 0) return cell;
	let weight = 1;
	if (best.key === 'gal:mw') {
		const fromSun = Math.hypot(mx, my, mz);
		if (fromSun < REAL_ZONE) return cell;
		weight = MathUtils.smoothstep(fromSun, REAL_ZONE, REAL_FADE);
	}
	const r = rng(hash(level, cx, cy, cz, 4242));
	const n = Math.min(L.max, r.poisson(bestD * L.size ** 3 * L.frac * weight));
	if (!n) return cell;
	const local = new Float32Array(n * 3);
	const absMag = new Float32Array(n);
	const ci = new Float32Array(n);
	let k = 0;
	for (let i = 0; i < n * 3 && k < n; i++) {
		const x = r.next() * L.size;
		const y = r.next() * L.size;
		const z = r.next() * L.size;
		// inside big cells, follow the density so discs and arms keep their shape
		if (
			L.size >= 200 &&
			r.next() * bestD * 1.6 > density(best, origin.x + x, origin.y + y, origin.z + z)
		)
			continue;
		local[k * 3] = x;
		local[k * 3 + 1] = y;
		local[k * 3 + 2] = z;
		const t = r.next();
		const M = L.magFaint - (L.magFaint - L.magBright) * t * t;
		absMag[k] = M;
		ci[k] = starColour(M, r.next(), r.gauss());
		k++;
	}
	cell.galaxy = best.key;
	cell.count = k;
	cell.local = local.subarray(0, k * 3);
	cell.absMag = absMag.subarray(0, k);
	cell.ci = ci.subarray(0, k);
	return cell;
}

// ---------- galaxies beyond the surveys ----------

export const MPC = 1e6;
export const GALAXY_CELL = 20 * MPC;
export const GALAXY_REACH = 3;
/** The surveys are complete to about here; generated galaxies fade in beyond it. */
export const SURVEY_EDGE = 90 * MPC;
export const SURVEY_FADE = 170 * MPC;

export interface GalaxySprite {
	key: PlaceKey;
	pos: Vector3;
	diameter: number;
	type: number;
	axisRatio: number;
	absK: number;
	name: string;
	real: boolean;
}

export interface GalaxyCell {
	cx: number;
	cy: number;
	cz: number;
	sprites: GalaxySprite[];
}

export function generatedGalaxyName(cx: number, cy: number, cz: number, i: number): string {
	const s = code(hash(cx, cy, cz, i));
	return `SKS ${s.slice(0, 3)}-${s.slice(3)}`;
}

/** Density of the cosmic web: high along the filaments between noise cells, low in the voids. */
export function webDensity(x: number, y: number, z: number): number {
	const s = 1 / (60 * MPC);
	const n =
		noise3(x * s, y * s, z * s, 11) * 0.65 +
		noise3(x * s * 2.7, y * s * 2.7, z * s * 2.7, 12) * 0.35;
	const ridge = 1 - Math.abs(n - 0.5) * 2;
	return Math.pow(ridge, 5) * 3.2;
}

export function generateGalaxyCell(cx: number, cy: number, cz: number): GalaxyCell {
	const cell: GalaxyCell = { cx, cy, cz, sprites: [] };
	const ox = cx * GALAXY_CELL;
	const oy = cy * GALAXY_CELL;
	const oz = cz * GALAXY_CELL;
	const mx = ox + GALAXY_CELL / 2;
	const my = oy + GALAXY_CELL / 2;
	const mz = oz + GALAXY_CELL / 2;
	const fromHome = Math.hypot(mx, my, mz);
	if (fromHome < SURVEY_EDGE) return cell;
	const weight = MathUtils.smoothstep(fromHome, SURVEY_EDGE, SURVEY_FADE);
	const r = rng(hash(cx, cy, cz, 777));
	const mean = 0.004 * (GALAXY_CELL / MPC) ** 3 * webDensity(mx, my, mz) * weight;
	const n = Math.min(600, r.poisson(mean));
	for (let i = 0; i < n; i++) {
		const x = ox + r.next() * GALAXY_CELL;
		const y = oy + r.next() * GALAXY_CELL;
		const z = oz + r.next() * GALAXY_CELL;
		if (r.next() * 3.2 > webDensity(x, y, z) + 0.15) continue;
		const t = r.next();
		const type = t < 0.22 ? -5 : t < 0.32 ? -2 : t < 0.9 ? Math.floor(1 + r.next() * 7) : 10;
		cell.sprites.push({
			key: formatPlace({ kind: 'genGalaxy', cx, cy, cz, i }),
			pos: new Vector3(x, y, z),
			diameter: 1000 * Math.exp(Math.log(18) + 0.55 * r.gauss()),
			type,
			axisRatio: 0.2 + 0.8 * r.next(),
			absK: -22 + 1.4 * r.gauss(),
			name: generatedGalaxyName(cx, cy, cz, i),
			real: false
		});
	}
	return cell;
}
