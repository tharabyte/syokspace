// Places for the screens: what a key names (describePlace) and places found by name (PlaceFinder).
// Plain data out, never three.js objects.
import type { PlaceInfo } from './api.ts';
import { starName } from './data.ts';
import { MILKY_WAY_KEY, parsePlace, type PlaceKey } from './places.ts';
import { lyFromPc } from './units.ts';
import type { Universe } from './universe.ts';

/** How many places findPlaces gives when not told. */
export const FIND_LIMIT = 8;
/**
 * Galaxies are measured in K light, stars in V; a galaxy looks about this much fainter to the
 * eye than its K magnitude says, so the two can be ranked together.
 */
const GALAXY_V_MINUS_K = 3;
/** The Milky Way fills the sky from home: ranked just after the Sun. */
const MILKY_WAY_MAG = -20;

/** A name or query for matching: no accents, lower case, one kind of dash, single spaces. */
export function foldName(s: string): string {
	return s
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[‐-―−]/g, '-')
		.replace(/\s+/g, ' ');
}

/** The catalogue index of a real star key, or -1. */
function starIndex(u: Universe, key: PlaceKey): number {
	const p = parsePlace(key);
	if (p?.kind === 'star') return u.starIndex(p.hip);
	if (p?.kind === 'starDesignation') return u.stars.indexOfDesignation(p.id);
	return -1;
}

/** What the sky knows about a place, or null for a key it does not know. */
export function describePlace(u: Universe, key: PlaceKey): PlaceInfo | null {
	const r = u.resolve(key);
	if (!r) return null;
	let constellation: string | null = null;
	if (r.real && r.kind === 'star') {
		const con = u.stars.byIndex.get(starIndex(u, key))?.con;
		constellation = (con && u.stars.constellations.get(con)) || null;
	}
	return {
		key,
		name: r.name,
		kind: r.real ? r.kind : r.kind === 'star' ? 'generated-star' : 'generated-galaxy',
		constellation,
		lyFromSun: lyFromPc(r.pos.length())
	};
}

/** Light years from a point (parsecs, as the ship's position) to a place, or null for a key the sky does not know. */
export function lyBetween(
	u: Universe,
	from: { x: number; y: number; z: number },
	key: PlaceKey
): number | null {
	const pos = u.resolve(key)?.pos;
	if (!pos) return null;
	return lyFromPc(Math.hypot(pos.x - from.x, pos.y - from.y, pos.z - from.z));
}

interface Entry {
	key: PlaceKey;
	folded: string;
	/** how bright it looks from the Sun, magnitude: lower is brighter */
	mag: number;
	info: PlaceInfo | null;
}

/**
 * Finds named real stars and galaxies by name. The names are folded and sorted by brightness
 * once; each search is one pass over about 1400 short strings, fast enough for every keystroke.
 */
export class PlaceFinder {
	private readonly entries: Entry[] = [];
	private readonly starts: Entry[] = [];
	private readonly contains: Entry[] = [];

	constructor(private readonly u: Universe) {
		const add = (key: PlaceKey | null, name: string, mag: number) => {
			if (key) this.entries.push({ key, folded: foldName(name), mag, info: null });
		};
		for (const n of u.stars.names) if (n.p) add(u.starKey(n.i), starName(u.stars, n.i), n.m);
		const f = u.cat.f32;
		for (const [i, name] of u.cat.names) {
			const k = i * 7;
			const d = Math.max(Math.hypot(f[k], f[k + 1], f[k + 2]), 10);
			add(`gal:${i}`, name, f[k + 6] + 5 * Math.log10(d) - 5 + GALAXY_V_MINUS_K);
		}
		add(MILKY_WAY_KEY, u.milkyWay.name, MILKY_WAY_MAG);
		this.entries.sort((a, b) => a.mag - b.mag);
	}

	find(query: string, limit = FIND_LIMIT): PlaceInfo[] {
		const q = foldName(query).trim();
		const max = Math.floor(limit);
		if (!q || !(max > 0)) return [];
		const starts = this.starts;
		const contains = this.contains;
		starts.length = 0;
		contains.length = 0;
		for (let j = 0; j < this.entries.length && starts.length < max; j++) {
			const e = this.entries[j];
			const at = e.folded.indexOf(q);
			if (at === 0) starts.push(e);
			else if (at > 0 && contains.length < max) contains.push(e);
		}
		const out: PlaceInfo[] = [];
		for (const list of [starts, contains])
			for (let j = 0; j < list.length && out.length < max; j++) {
				const e = list[j];
				e.info ??= describePlace(this.u, e.key);
				if (e.info) out.push({ ...e.info });
			}
		starts.length = 0;
		contains.length = 0;
		this.findStations(q, max, out);
		return out;
	}

	/** Stations whose name holds `q` (folded), after the sky's places: starting with it first. */
	private findStations(q: string, max: number, out: PlaceInfo[]) {
		const list = this.u.stationList;
		if (out.length >= max || !list.length) return;
		const later: PlaceInfo[] = [];
		for (const s of list) {
			const at = foldName(s.name).indexOf(q);
			if (at < 0) continue;
			const info = describePlace(this.u, s.key);
			if (!info) continue;
			if (at === 0) out.push(info);
			else later.push(info);
			if (out.length >= max) return;
		}
		for (let j = 0; j < later.length && out.length < max; j++) out.push(later[j]);
	}
}
