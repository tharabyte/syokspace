// Readers for the files in static/data, built by scripts/data. A format change there updates
// these readers and data.test.ts in the same change.
import { isDesignationId } from './places.ts';
//   stars.f32    float32 x5 per star: x, y, z (parsecs, three.js axes), absolute magnitude, B-V
//   ids.u32      uint32 x2 per star: HIP, HD (0 = none)
//   keys.json    { "<index>": "<designation>" } for every star with no HIP number (not the Sun):
//                its place key is star:<designation> (see places.ts)
//   spect.u8     spectral class: 0..6 = O B A F G K M, 7 white dwarf, 255 unknown
//   names.json   named stars: index, proper name, Bayer/Flamsteed, constellation, magnitude
//   meta.json    star count, the Sun's index, constellations
//   galaxies.f32 float32 x7 per galaxy: x, y, z (pc), diameter (pc), T-type, axis ratio, abs K mag
//   galaxies.json count, how many come from the UNGC, names by index

export interface NamedStar {
	i: number;
	p?: string;
	bf?: string;
	con?: string;
	m: number;
}

export interface StarCatalogue {
	count: number;
	/** index of the Sun */
	sol: number;
	/** x, y, z, absMag, ci per star */
	f32: Float32Array;
	spect: Uint8Array;
	names: NamedStar[];
	byIndex: Map<number, NamedStar>;
	constellations: Map<string, string>;
	hip(i: number): number;
	/** -1 when no star has that HIP number */
	indexOfHip(hip: number): number;
	/** The designation key id of a star with no HIP number (keys.json), e.g. 'gl406'. */
	designation(i: number): string | undefined;
	/** -1 when no star has that designation */
	indexOfDesignation(id: string): number;
}

export interface GalaxyCatalogue {
	count: number;
	/** x, y, z, diameter, T-type, axis ratio, absK per galaxy */
	f32: Float32Array;
	/** the first `ungc` galaxies have measured distances (UNGC); the rest come from 2MRS */
	ungc: number;
	names: Map<number, string>;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const optString = (v: unknown) => (typeof v === 'string' ? v : undefined);

function expectBytes(name: string, buf: ArrayBuffer, bytes: number) {
	if (buf.byteLength !== bytes)
		throw new Error(`${name} has ${buf.byteLength} bytes; expected ${bytes}.`);
}

export function parseStars(
	meta: unknown,
	f32: ArrayBuffer,
	ids: ArrayBuffer,
	spect: ArrayBuffer,
	names: unknown,
	keys: unknown
): StarCatalogue {
	if (!isRecord(meta) || !isCount(meta.count) || !isCount(meta.sol) || meta.sol >= meta.count)
		throw new Error('meta.json is not a star catalogue description.');
	const count = meta.count;
	expectBytes('stars.f32', f32, count * 5 * 4);
	expectBytes('ids.u32', ids, count * 2 * 4);
	expectBytes('spect.u8', spect, count);
	if (!Array.isArray(names)) throw new Error('names.json is not a list.');
	if (!isRecord(keys)) throw new Error('keys.json is not a map of star keys.');

	const pos = new Float32Array(f32);
	// HYG puts the Sun 1 AU out (its distance from Earth); home is the Sun itself
	pos[meta.sol * 5] = pos[meta.sol * 5 + 1] = pos[meta.sol * 5 + 2] = 0;
	const id = new Uint32Array(ids);
	const hipIndex = new Map<number, number>();
	for (let i = 0; i < count; i++) if (id[i * 2]) hipIndex.set(id[i * 2], i);
	// only stars that have no other key; a designation given twice keeps its first star
	const desig = new Map<number, string>();
	const desigIndex = new Map<string, number>();
	for (const [k, v] of Object.entries(keys)) {
		const i = Number(k);
		if (!isCount(i) || i >= count || i === meta.sol || id[i * 2]) continue;
		if (typeof v !== 'string' || !isDesignationId(v) || desigIndex.has(v)) continue;
		desig.set(i, v);
		desigIndex.set(v, i);
	}

	const list: NamedStar[] = [];
	for (const n of names as unknown[]) {
		if (!isRecord(n) || !isCount(n.i) || n.i >= count || typeof n.m !== 'number') continue;
		list.push({ i: n.i, p: optString(n.p), bf: optString(n.bf), con: optString(n.con), m: n.m });
	}
	const constellations = new Map<string, string>();
	if (isRecord(meta.constellations))
		for (const [k, v] of Object.entries(meta.constellations))
			if (typeof v === 'string') constellations.set(k, v);

	return {
		count,
		sol: meta.sol,
		f32: pos,
		spect: new Uint8Array(spect),
		names: list,
		byIndex: new Map(list.map((n) => [n.i, n])),
		constellations,
		hip: (i) => id[i * 2] ?? 0,
		indexOfHip: (hip) => hipIndex.get(hip) ?? -1,
		designation: (i) => desig.get(i),
		indexOfDesignation: (d) => desigIndex.get(d) ?? -1
	};
}

export function parseGalaxies(json: unknown, f32: ArrayBuffer): GalaxyCatalogue {
	if (!isRecord(json) || !isCount(json.count) || !isCount(json.ungc))
		throw new Error('galaxies.json is not a galaxy catalogue description.');
	expectBytes('galaxies.f32', f32, json.count * 7 * 4);
	const names = new Map<number, string>();
	if (isRecord(json.names))
		for (const [k, v] of Object.entries(json.names)) {
			const i = Number(k);
			if (typeof v === 'string' && isCount(i) && i < json.count) names.set(i, v);
		}
	return { count: json.count, f32: new Float32Array(f32), ungc: json.ungc, names };
}

const GREEK: Record<string, string> = {
	Alp: 'α',
	Bet: 'β',
	Gam: 'γ',
	Del: 'δ',
	Eps: 'ε',
	Zet: 'ζ',
	Eta: 'η',
	The: 'θ',
	Iot: 'ι',
	Kap: 'κ',
	Lam: 'λ',
	Mu: 'μ',
	Nu: 'ν',
	Xi: 'ξ',
	Omi: 'ο',
	Pi: 'π',
	Rho: 'ρ',
	Sig: 'σ',
	Tau: 'τ',
	Ups: 'υ',
	Phi: 'φ',
	Chi: 'χ',
	Psi: 'ψ',
	Ome: 'ω'
};

/** "21Alp Ori" -> "α Ori"; "58    Ori" -> "58 Ori" */
export function prettyBayer(bf?: string): string | undefined {
	if (!bf) return undefined;
	const m = bf.trim().match(/^(\d+)?\s*([A-Z][a-z]{1,2})?(\d)?\s+([A-Z][A-Za-z]{2})$/);
	if (!m) return bf.replace(/\s+/g, ' ');
	const [, flam, greek, sup, con] = m;
	if (greek && GREEK[greek]) return `${GREEK[greek]}${sup ?? ''} ${con}`;
	return flam ? `${flam} ${con}` : bf.replace(/\s+/g, ' ');
}

const DESIGNATION_PREFIX: Record<string, string> = {
	gl: 'Gl',
	gj: 'GJ',
	nn: 'NN',
	wo: 'Wo',
	hd: 'HD',
	hyg: 'HYG'
};

/** A designation key id as astronomers write it: 'gl412.1a' -> 'Gl 412.1A'. */
export function designationName(id: string): string {
	const m = id.match(/^([a-z]+)(.*)$/);
	if (!m) return id;
	return `${DESIGNATION_PREFIX[m[1]] ?? m[1].toUpperCase()} ${m[2].toUpperCase()}`;
}

/** A real star's name: proper name, then Bayer or Flamsteed, then its catalogue number. */
export function starName(cat: StarCatalogue, i: number): string {
	if (i === cat.sol) return SUN_NAME;
	const n = cat.byIndex.get(i);
	const hip = cat.hip(i);
	const d = cat.designation(i);
	return (
		n?.p ?? prettyBayer(n?.bf) ?? (hip ? `HIP ${hip}` : d ? designationName(d) : 'Uncharted star')
	);
}

export const SUN_NAME = 'Sun';

/** Reads a response body chunk by chunk, telling `onBytes` how much arrived each time. */
export async function readWithProgress(
	res: Response,
	onBytes: (n: number) => void
): Promise<ArrayBuffer> {
	if (!res.body) {
		const buf = await res.arrayBuffer();
		onBytes(buf.byteLength);
		return buf;
	}
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		total += value.length;
		onBytes(value.length);
	}
	const out = new Uint8Array(total);
	let o = 0;
	for (const c of chunks) {
		out.set(c, o);
		o += c.length;
	}
	return out.buffer;
}

async function get(url: string): Promise<Response> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Could not load ${url} (${res.status}).`);
	return res;
}

const join = (base: string, file: string) => `${base.replace(/\/+$/, '')}/${file}`;

/** Downloads the star catalogue, reporting 0..1 as the bytes arrive. */
export async function loadStars(
	base: string,
	onProgress: (fraction: number) => void
): Promise<StarCatalogue> {
	const meta: unknown = await (await get(join(base, 'meta.json'))).json();
	const count = isRecord(meta) && isCount(meta.count) ? meta.count : 0;
	// keys.json is small (about 20 bytes a star without a HIP number) and not counted
	const expected = Math.max(1, count * (20 + 8 + 1));
	let got = 0;
	const tick = (n: number) => {
		got += n;
		onProgress(Math.min(1, got / expected));
	};
	const bin = async (file: string) => readWithProgress(await get(join(base, file)), tick);
	const json = (file: string) => get(join(base, file)).then((r) => r.json() as Promise<unknown>);
	const [f32, ids, spect, names, keys] = await Promise.all([
		bin('stars.f32'),
		bin('ids.u32'),
		bin('spect.u8'),
		json('names.json'),
		json('keys.json')
	]);
	return parseStars(meta, f32, ids, spect, names, keys);
}

export async function loadGalaxies(base: string): Promise<GalaxyCatalogue> {
	const [buf, json] = await Promise.all([
		get(join(base, 'galaxies.f32')).then((r) => r.arrayBuffer()),
		get(join(base, 'galaxies.json')).then((r) => r.json() as Promise<unknown>)
	]);
	return parseGalaxies(json, buf);
}

export { join as joinUrl };
