// Places are keys, never coordinates, in stored data.
//   star:<hip>                      a real star by its Hipparcos number; star:0 is the Sun
//   star:<designation>              a real star with no HIP number, by the next catalogue name
//                                   HYG carries for it: Gliese/CNS (gl406, gj1002, nn3005,
//                                   wo9066), then HD (hd12345), then the HYG id (hyg118210)
//   gal:<id> | gal:mw               a real galaxy by its catalogue index, or the Milky Way
//   gen:s<level>.<cx>.<cy>.<cz>.<i> a generated star: its cell and its place in the cell
//   gen:g<cx>.<cy>.<cz>.<i>         a generated galaxy, the same way
// A generated key holds everything needed to make the place again, so it is the same for
// everyone. Changing the generator changes every generated place: a breaking change.

export type PlaceKey = string;

export type Place =
	| { kind: 'star'; hip: number }
	| { kind: 'starDesignation'; id: string }
	| { kind: 'milkyway' }
	| { kind: 'galaxy'; id: number }
	| { kind: 'genStar'; level: number; cx: number; cy: number; cz: number; i: number }
	| { kind: 'genGalaxy'; cx: number; cy: number; cz: number; i: number };

export const SUN_KEY: PlaceKey = 'star:0';
export const MILKY_WAY_KEY: PlaceKey = 'gal:mw';
/** Levels of the generated star grid (see generator.ts). */
export const GEN_LEVELS = 4;

const COUNT = /^(0|[1-9]\d{0,9})$/;
/** A designation key id: a catalogue prefix and its number, lowercase, no spaces. */
const DESIGNATION = /^(?:(?:gl|gj|nn|wo)\d[0-9a-z.]{0,15}|(?:hd|hyg)[1-9]\d{0,9})$/;
const GLIESE = /^(gl|gj|nn|wo)\d/;

/**
 * A Gliese/CNS designation as a key id ('Gl 412.1 A' -> 'gl412.1a'), or null when it is not one.
 * The data build (scripts/data/build-data.mjs) uses this same function.
 */
export function designationId(name: string): string | null {
	const id = name.toLowerCase().replace(/\s+/g, '');
	return GLIESE.test(id) && DESIGNATION.test(id) ? id : null;
}

/** Whether a string is a designation key id (the part after `star:`). */
export function isDesignationId(id: string): boolean {
	return DESIGNATION.test(id);
}
const INT = /^(0|-?[1-9]\d{0,9})$/;

function count(s: string | undefined): number | null {
	return s !== undefined && COUNT.test(s) ? Number(s) : null;
}

function ints(s: string, n: number): number[] | null {
	const parts = s.split('.');
	if (parts.length !== n || !parts.every((p) => INT.test(p))) return null;
	return parts.map(Number);
}

export function parsePlace(key: string): Place | null {
	const colon = key.indexOf(':');
	if (colon < 0) return null;
	const head = key.slice(0, colon);
	const rest = key.slice(colon + 1);
	if (head === 'star') {
		const hip = count(rest);
		if (hip !== null) return { kind: 'star', hip };
		return DESIGNATION.test(rest) ? { kind: 'starDesignation', id: rest } : null;
	}
	if (head === 'gal') {
		if (rest === 'mw') return { kind: 'milkyway' };
		const id = count(rest);
		return id === null ? null : { kind: 'galaxy', id };
	}
	if (head !== 'gen') return null;
	if (rest.startsWith('s')) {
		const n = ints(rest.slice(1), 5);
		if (!n || n[0] < 0 || n[0] >= GEN_LEVELS || n[4] < 0) return null;
		return { kind: 'genStar', level: n[0], cx: n[1], cy: n[2], cz: n[3], i: n[4] };
	}
	if (rest.startsWith('g')) {
		const n = ints(rest.slice(1), 4);
		if (!n || n[3] < 0) return null;
		return { kind: 'genGalaxy', cx: n[0], cy: n[1], cz: n[2], i: n[3] };
	}
	return null;
}

export function formatPlace(p: Place): PlaceKey {
	switch (p.kind) {
		case 'star':
			return `star:${p.hip}`;
		case 'starDesignation':
			return `star:${p.id}`;
		case 'milkyway':
			return MILKY_WAY_KEY;
		case 'galaxy':
			return `gal:${p.id}`;
		case 'genStar':
			return `gen:s${p.level}.${p.cx}.${p.cy}.${p.cz}.${p.i}`;
		case 'genGalaxy':
			return `gen:g${p.cx}.${p.cy}.${p.cz}.${p.i}`;
	}
}
