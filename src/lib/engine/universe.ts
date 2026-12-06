// The universe as data: the real catalogues, the Milky Way model and the seeded generator,
// behind place keys. No rendering here.
import { MathUtils, Vector3 } from 'three';
import { starName, type GalaxyCatalogue, type StarCatalogue } from './data.ts';
import { density, galaxyReach, makeGalaxy, makeMilkyWay, type Galaxy } from './galaxy.ts';
import {
	generateGalaxyCell,
	generateStarCell,
	generatedStarName,
	GALAXY_CELL,
	SURVEY_EDGE,
	type GalaxyCell,
	type GalaxySprite,
	type StarCell
} from './generator.ts';
import { names } from './names.ts';
import { formatPlace, MILKY_WAY_KEY, parsePlace, SUN_KEY, type PlaceKey } from './places.ts';
import { hash } from './rng.ts';
import type { Candidate, Somewhere } from './somewhere.ts';
import {
	isStationKey,
	STATION_ARRIVE_PC,
	STATION_SIZE_PC,
	stationKey,
	stationOffset,
	stationSpin,
	type StationMark,
	type StationPlace
} from './stations.ts';

export interface ResolvedPlace {
	key: PlaceKey;
	kind: 'star' | 'galaxy' | 'station';
	name: string;
	/** from a catalogue (stations: from the app), or generated */
	real: boolean;
	/** pc from the Sun */
	pos: Vector3;
	/** stars: absolute V magnitude; galaxies: absolute K magnitude */
	absMag: number;
	/** stars: B-V colour index */
	ci: number;
	/** galaxies: diameter, pc; stations: their drawn size */
	diameter: number;
}

/** Galaxy names that are only catalogue numbers; such galaxies are labelled only when big on screen. */
export const CATALOGUE_CODE =
	/^(NGC|UGC|UGCA|IC|ESO|PGC|KK|KKH|KKs|KKR|DDO|AGC|LV|dw|HIPASS|HIZSS|SDSS|BTS|LeG|FM|Sc|SMDG|JKB|BK|HS|KDG|MCG|LSBC|CGCG|GR|MESSIER|And\s|Cas\s|d\d|[A-Z]+\d)/;

/** Survey galaxies have no common name: name them by survey and sky position, as astronomers do. */
export function surveyName(x: number, y: number, z: number): string {
	const r = Math.hypot(x, y, z) || 1;
	const X = x / r;
	const Y = -z / r;
	const Z = y / r;
	let ra = (Math.atan2(Y, X) * 12) / Math.PI;
	if (ra < 0) ra += 24;
	const dec = (Math.asin(Z) * 180) / Math.PI;
	const hh = Math.floor(ra);
	const mm = Math.floor((ra - hh) * 60);
	const sd = dec < 0 ? '-' : '+';
	const ad = Math.abs(dec);
	const dd = Math.floor(ad);
	const dm = Math.floor((ad - dd) * 60);
	const p2 = (n: number) => String(n).padStart(2, '0');
	return `2MRS J${p2(hh)}${p2(mm)}${sd}${p2(dd)}${p2(dm)}`;
}

/** A numeric key for a grid cell (no strings in the hot paths). */
function cellKey(x: number, y: number, z: number, span: number): number {
	const h = span / 2;
	return ((x + h) * span + (y + h)) * span + (z + h);
}

const STAR_GRID = 10; // pc
const STAR_SPAN = 4096;
const GALAXY_GRID = 100_000; // pc
const GALAXY_SPAN = 32768;
/** Generated galaxies reach at most this far from their centre (about 3 sigma of their sizes). */
const GEN_GALAXY_REACH = 300_000;
const CACHE_LIMIT = 4000;

export interface GalaxyHere {
	galaxy: Galaxy | null;
	/** stars per pc³ */
	density: number;
}

export interface NearestStar {
	/** catalogue index, -1 when none is near */
	index: number;
	dist: number;
}

export class Universe {
	readonly stars: StarCatalogue;
	readonly cat: GalaxyCatalogue;
	readonly milkyWay: Galaxy;
	private readonly starGrid = new Map<number, number[]>();
	private readonly galaxyGrid = new Map<number, number[]>();
	private readonly realModels = new Map<number, Galaxy>();
	private readonly genModels = new Map<string, Galaxy>();
	private readonly galaxyCells = new Map<string, GalaxyCell>();
	private readonly starCells = new Map<string, StarCell>();
	private readonly scratch: Galaxy[] = [];
	private readonly stationMap = new Map<PlaceKey, StationPlace>();
	/** the stations the sky knows, in the order given */
	readonly stationList: StationPlace[] = [];

	constructor(stars: StarCatalogue, cat: GalaxyCatalogue) {
		this.stars = stars;
		this.cat = cat;
		this.milkyWay = makeMilkyWay(MILKY_WAY_KEY, names.milkyWay);
		const f = stars.f32;
		for (let i = 0; i < stars.count; i++) {
			const k = cellKey(
				Math.floor(f[i * 5] / STAR_GRID),
				Math.floor(f[i * 5 + 1] / STAR_GRID),
				Math.floor(f[i * 5 + 2] / STAR_GRID),
				STAR_SPAN
			);
			const list = this.starGrid.get(k);
			if (list) list.push(i);
			else this.starGrid.set(k, [i]);
		}
		const g = cat.f32;
		for (let i = 0; i < cat.count; i++) {
			const reach = galaxyReach(Math.max(800, g[i * 7 + 3] / 2));
			const lo = [0, 1, 2].map((a) => Math.floor((g[i * 7 + a] - reach) / GALAXY_GRID));
			const hi = [0, 1, 2].map((a) => Math.floor((g[i * 7 + a] + reach) / GALAXY_GRID));
			for (let x = lo[0]; x <= hi[0]; x++)
				for (let y = lo[1]; y <= hi[1]; y++)
					for (let z = lo[2]; z <= hi[2]; z++) {
						const k = cellKey(x, y, z, GALAXY_SPAN);
						const list = this.galaxyGrid.get(k);
						if (list) list.push(i);
						else this.galaxyGrid.set(k, [i]);
					}
		}
	}

	// ---------- keys ----------

	/**
	 * A real star's key: star:0 for the Sun, star:<hip>, or star:<designation> for a star with no
	 * HIP number. Null only if the catalogue files give the star no key (they should not).
	 */
	starKey(i: number): PlaceKey | null {
		if (i === this.stars.sol) return SUN_KEY;
		const hip = this.stars.hip(i);
		if (hip) return formatPlace({ kind: 'star', hip });
		const id = this.stars.designation(i);
		return id ? formatPlace({ kind: 'starDesignation', id }) : null;
	}

	/** Whether a real star has a key, without making the key (for loops over every star). */
	hasStarKey(i: number): boolean {
		return i === this.stars.sol || this.stars.hip(i) !== 0 || !!this.stars.designation(i);
	}

	starIndex(hip: number): number {
		return hip === 0 ? this.stars.sol : this.stars.indexOfHip(hip);
	}

	private realStarInfo(key: PlaceKey, i: number): ResolvedPlace {
		const f = this.stars.f32;
		return {
			key,
			kind: 'star',
			name: starName(this.stars, i),
			real: true,
			pos: new Vector3(f[i * 5], f[i * 5 + 1], f[i * 5 + 2]),
			absMag: f[i * 5 + 3],
			ci: f[i * 5 + 4],
			diameter: 0
		};
	}

	realGalaxyName(i: number): string {
		const f = this.cat.f32;
		return this.cat.names.get(i) ?? surveyName(f[i * 7], f[i * 7 + 1], f[i * 7 + 2]);
	}

	/** Everything the engine needs to know about a place, or null if the key names nothing. */
	resolve(key: PlaceKey): ResolvedPlace | null {
		if (isStationKey(key)) {
			const s = this.stationMap.get(key);
			if (!s) return null;
			return {
				key,
				kind: 'station',
				name: s.name,
				real: true,
				pos: s.pos.clone(),
				absMag: 0,
				ci: 0,
				diameter: STATION_SIZE_PC
			};
		}
		const p = parsePlace(key);
		if (!p) return null;
		switch (p.kind) {
			case 'star': {
				const i = this.starIndex(p.hip);
				return i < 0 ? null : this.realStarInfo(key, i);
			}
			case 'starDesignation': {
				const i = this.stars.indexOfDesignation(p.id);
				return i < 0 ? null : this.realStarInfo(key, i);
			}
			case 'milkyway': {
				const g = this.milkyWay;
				return {
					key,
					kind: 'galaxy',
					name: g.name,
					real: true,
					pos: g.center.clone(),
					absMag: g.absK,
					ci: 0,
					diameter: g.radius * 2
				};
			}
			case 'galaxy': {
				if (p.id >= this.cat.count) return null;
				const f = this.cat.f32;
				const k = p.id * 7;
				return {
					key,
					kind: 'galaxy',
					name: this.realGalaxyName(p.id),
					real: true,
					pos: new Vector3(f[k], f[k + 1], f[k + 2]),
					absMag: f[k + 6],
					ci: 0,
					diameter: f[k + 3]
				};
			}
			case 'genStar': {
				const c = this.starCell(p.level, p.cx, p.cy, p.cz);
				if (p.i >= c.count) return null;
				return {
					key,
					kind: 'star',
					name: generatedStarName(p.level, p.cx, p.cy, p.cz, p.i),
					real: false,
					pos: new Vector3(c.local[p.i * 3], c.local[p.i * 3 + 1], c.local[p.i * 3 + 2]).add(
						c.origin
					),
					absMag: c.absMag[p.i],
					ci: c.ci[p.i],
					diameter: 0
				};
			}
			case 'genGalaxy': {
				const s = this.galaxyCell(p.cx, p.cy, p.cz).sprites.find((g) => g.key === key);
				if (!s) return null;
				return {
					key,
					kind: 'galaxy',
					name: s.name,
					real: false,
					pos: s.pos.clone(),
					absMag: s.absK,
					ci: 0,
					diameter: s.diameter
				};
			}
		}
	}

	name(key: PlaceKey): string | null {
		return this.resolve(key)?.name ?? null;
	}

	/** How close the autopilot stops: far enough to see the thing whole. */
	arriveDistance(info: ResolvedPlace): number {
		if (info.kind === 'station') return STATION_ARRIVE_PC;
		if (info.kind === 'galaxy') return Math.max(800, info.diameter / 2) * 2.6;
		const lum = Math.pow(10, (4.83 - info.absMag) / 2.5);
		return MathUtils.clamp(0.0035 * Math.pow(Math.max(lum, 0.01), 0.25), 0.0012, 0.08);
	}

	// ---------- stations ----------

	/**
	 * The stations the sky shows, replacing the last set. Each sits beside its place (see
	 * stationOffset); one beside a place the sky does not know, or beside a station, is skipped,
	 * as is a repeated id.
	 */
	setStations(marks: readonly StationMark[]): void {
		this.stationMap.clear();
		this.stationList.length = 0;
		for (const m of marks) {
			const key = stationKey(m.id);
			if (this.stationMap.has(key) || isStationKey(m.beside)) continue;
			const beside = this.resolve(m.beside);
			if (!beside) continue;
			const pos = stationOffset(m.id, this.arriveDistance(beside), new Vector3()).add(beside.pos);
			const s: StationPlace = {
				key,
				id: m.id,
				name: m.name,
				model: m.model,
				hue: m.hue,
				pos,
				beside: beside.key,
				besidePos: beside.pos,
				spin: stationSpin(m.id)
			};
			this.stationMap.set(key, s);
			this.stationList.push(s);
		}
	}

	// ---------- galaxies ----------

	/** The shape model of a real galaxy, by catalogue index. */
	realGalaxy(i: number): Galaxy {
		let g = this.realModels.get(i);
		if (!g) {
			const f = this.cat.f32;
			const k = i * 7;
			g = makeGalaxy({
				key: formatPlace({ kind: 'galaxy', id: i }),
				name: this.realGalaxyName(i),
				real: true,
				center: new Vector3(f[k], f[k + 1], f[k + 2]),
				diameter: f[k + 3],
				type: f[k + 4],
				axisRatio: f[k + 5],
				absK: f[k + 6],
				seed: hash(i, 1)
			});
			this.realModels.set(i, g);
		}
		return g;
	}

	/** The shape model of a generated galaxy. */
	generatedGalaxy(s: GalaxySprite): Galaxy {
		let g = this.genModels.get(s.key);
		if (!g) {
			const p = parsePlace(s.key);
			const seed = p?.kind === 'genGalaxy' ? hash(p.cx, p.cy, p.cz, p.i, 2) : hash(s.pos.x, 2);
			g = makeGalaxy({ ...s, center: s.pos, seed });
			if (this.genModels.size > CACHE_LIMIT * 4) this.genModels.clear();
			this.genModels.set(s.key, g);
		}
		return g;
	}

	galaxyCell(cx: number, cy: number, cz: number): GalaxyCell {
		const id = `${cx}:${cy}:${cz}`;
		let c = this.galaxyCells.get(id);
		if (!c) {
			c = generateGalaxyCell(cx, cy, cz);
			if (this.galaxyCells.size > CACHE_LIMIT) this.galaxyCells.clear();
			this.galaxyCells.set(id, c);
		}
		return c;
	}

	starCell(level: number, cx: number, cy: number, cz: number): StarCell {
		const id = `${level}:${cx}:${cy}:${cz}`;
		let c = this.starCells.get(id);
		if (!c) {
			c = generateStarCell(level, cx, cy, cz, this.galaxiesAt);
			if (this.starCells.size > CACHE_LIMIT) this.starCells.clear();
			this.starCells.set(id, c);
		}
		return c;
	}

	/**
	 * The galaxies whose stars could be at a point: the Milky Way, real galaxies whose reach covers
	 * it, and generated ones beyond the surveys. Depends only on the point, so generated stars are
	 * the same wherever you look at them from. The returned list is reused by the next call.
	 */
	readonly galaxiesAt = (x: number, y: number, z: number): readonly Galaxy[] => {
		const out = this.scratch;
		out.length = 0;
		out.push(this.milkyWay);
		const f = this.cat.f32;
		const list = this.galaxyGrid.get(
			cellKey(
				Math.floor(x / GALAXY_GRID),
				Math.floor(y / GALAXY_GRID),
				Math.floor(z / GALAXY_GRID),
				GALAXY_SPAN
			)
		);
		if (list)
			for (let j = 0; j < list.length; j++) {
				const i = list[j];
				const k = i * 7;
				const reach = galaxyReach(Math.max(800, f[k + 3] / 2));
				const dx = f[k] - x;
				const dy = f[k + 1] - y;
				const dz = f[k + 2] - z;
				if (dx * dx + dy * dy + dz * dz < reach * reach) out.push(this.realGalaxy(i));
			}
		if (Math.hypot(x, y, z) > SURVEY_EDGE - 2 * GALAXY_CELL) {
			const R = GEN_GALAXY_REACH;
			const x0 = Math.floor((x - R) / GALAXY_CELL);
			const x1 = Math.floor((x + R) / GALAXY_CELL);
			const y0 = Math.floor((y - R) / GALAXY_CELL);
			const y1 = Math.floor((y + R) / GALAXY_CELL);
			const z0 = Math.floor((z - R) / GALAXY_CELL);
			const z1 = Math.floor((z + R) / GALAXY_CELL);
			for (let cx = x0; cx <= x1; cx++)
				for (let cy = y0; cy <= y1; cy++)
					for (let cz = z0; cz <= z1; cz++) {
						const sprites = this.galaxyCell(cx, cy, cz).sprites;
						for (let j = 0; j < sprites.length; j++) {
							const s = sprites[j];
							const reach = galaxyReach(Math.max(800, s.diameter / 2));
							if (s.pos.distanceToSquared(this.tmp.set(x, y, z)) < reach * reach)
								out.push(this.generatedGalaxy(s));
						}
					}
		}
		return out;
	};
	private readonly tmp = new Vector3();

	/**
	 * The galaxy you are in, if any, and how dense its stars are there (per pc³). Writes `out`
	 * when given, so the frame loop makes no object.
	 */
	galaxyHere(
		x: number,
		y: number,
		z: number,
		out: GalaxyHere = { galaxy: null, density: 0 }
	): GalaxyHere {
		let best: Galaxy | null = null;
		let bestD = 1e-6;
		const list = this.galaxiesAt(x, y, z);
		for (let j = 0; j < list.length; j++) {
			const g = list[j];
			const d = density(g, x, y, z);
			if (d > bestD) {
				bestD = d;
				best = g;
			}
		}
		out.galaxy = best;
		out.density = best ? bestD : 0;
		return out;
	}

	// ---------- stars ----------

	/** The nearest real star within about 10 pc, written into `out`. */
	nearestRealStar(x: number, y: number, z: number, out: NearestStar): NearestStar {
		out.index = -1;
		out.dist = Infinity;
		if (Math.hypot(x, y, z) > 3200) return out;
		const f = this.stars.f32;
		const bx = Math.floor(x / STAR_GRID);
		const by = Math.floor(y / STAR_GRID);
		const bz = Math.floor(z / STAR_GRID);
		for (let dx = -1; dx <= 1; dx++)
			for (let dy = -1; dy <= 1; dy++)
				for (let dz = -1; dz <= 1; dz++) {
					const list = this.starGrid.get(cellKey(bx + dx, by + dy, bz + dz, STAR_SPAN));
					if (!list) continue;
					for (let j = 0; j < list.length; j++) {
						const i = list[j];
						const d = Math.hypot(f[i * 5] - x, f[i * 5 + 1] - y, f[i * 5 + 2] - z);
						if (d < out.dist) {
							out.dist = d;
							out.index = i;
						}
					}
				}
		return out;
	}

	/** Places worth flying to: named stars and galaxies people know by name. */
	somewhere(): Somewhere {
		const stars: Candidate[] = [];
		for (const n of this.stars.names) {
			const key = n.p && n.i !== this.stars.sol ? this.starKey(n.i) : null;
			if (key && n.p) stars.push({ key, name: n.p });
		}
		const galaxies: Candidate[] = [];
		for (const [i, name] of this.cat.names)
			if (!CATALOGUE_CODE.test(name)) galaxies.push({ key: `gal:${i}`, name });
		return { stars, galaxies };
	}
}
