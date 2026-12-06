// Checks the real files in static/data, as the app loads them, so a rebuild of the catalogue
// cannot quietly move or drop the key a note was left on.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGalaxies, parseStars } from './data.ts';
import { GALAXY_CELL, generatedStarKey } from './generator.ts';
import { formatPlace, parsePlace } from './places.ts';
import { Universe } from './universe.ts';

const dir = new URL('../../../static/data/', import.meta.url);
const bytes = (f: string): ArrayBuffer => new Uint8Array(readFileSync(new URL(f, dir))).buffer;
const json = (f: string): unknown => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));

const stars = parseStars(
	json('meta.json'),
	bytes('stars.f32'),
	bytes('ids.u32'),
	bytes('spect.u8'),
	json('names.json'),
	json('keys.json')
);
const galaxies = parseGalaxies(json('galaxies.json'), bytes('galaxies.f32'));
const universe = () => new Universe(stars, galaxies);
const u = universe();

function indexNamed(name: string): number {
	const n = stars.names.find((s) => s.p === name);
	if (!n) throw new Error(`no star named ${name}`);
	return n.i;
}

describe('real star keys in static/data', () => {
	const keys = Array.from({ length: stars.count }, (_, i) => u.starKey(i));

	// Fails if any real star is drawn without a key: it could not be picked, labelled or noted.
	it('gives every real star a key that parses and formats back', () => {
		const missing = keys.flatMap((k, i) => (k === null ? [i] : []));
		expect(missing).toEqual([]);
		for (const k of keys) {
			const p = parsePlace(k!);
			expect(p?.kind === 'star' || p?.kind === 'starDesignation').toBe(true);
			expect(formatPlace(p!)).toBe(k);
		}
	});

	// Fails if two stars share a key: a note on one would show on the other.
	it('gives no two stars the same key', () => {
		expect(new Set(keys).size).toBe(stars.count);
	});

	// Fails if a key stops resolving to the star it came from.
	it('resolves every key to its own star', () => {
		const f = stars.f32;
		for (let i = 0; i < stars.count; i += 1) {
			const pos = u.resolve(keys[i]!)?.pos;
			expect(pos && [pos.x, pos.y, pos.z]).toEqual([f[i * 5], f[i * 5 + 1], f[i * 5 + 2]]);
		}
	});

	// Fails if existing keys change: star:0 and star:<hip> are already in stored notes.
	it('keeps the Sun at star:0 and HIP stars at star:<hip>', () => {
		expect(u.starKey(stars.sol)).toBe('star:0');
		expect(u.resolve('star:0')?.name).toBe('Sun');
		const vega = indexNamed('Vega');
		expect(u.starKey(vega)).toBe('star:91262');
		expect(u.resolve('star:91262')?.name).toBe('Vega');
	});

	// Fails if Wolf 359 (no HIP number) loses its Gliese key or it points at another star.
	it('keys Wolf 359 by its Gliese number', () => {
		const wolf = indexNamed('Wolf 359');
		expect(stars.hip(wolf)).toBe(0);
		expect(u.starKey(wolf)).toBe('star:gl406');
		const back = u.resolve('star:gl406');
		expect(back?.name).toBe('Wolf 359');
		expect(stars.indexOfDesignation('gl406')).toBe(wolf);
	});
});

describe('the generated sky', () => {
	// Fails if a generated cell depends on anything but its coordinates and the catalogues
	// (cache state, load order, the clock): a note on a generated star would move.
	it('builds the same cell the same way in fresh universes', () => {
		const snapshot = (v: Universe, level: number, cx: number, cy: number, cz: number) => {
			const c = v.starCell(level, cx, cy, cz);
			return {
				count: c.count,
				origin: c.origin.toArray(),
				local: [...c.local],
				absMag: [...c.absMag],
				ci: [...c.ci],
				keys: Array.from({ length: c.count }, (_, i) => generatedStarKey(c, i))
			};
		};
		const a = universe();
		const b = universe();
		// warm b with other cells first, so its caches differ from a's
		b.starCell(1, 3, -2, 40);
		const first = snapshot(a, 0, -8, -60, 115);
		expect(first.count).toBeGreaterThan(0);
		expect(snapshot(b, 0, -8, -60, 115)).toEqual(first);
		// a galaxy cell about 400 Mpc out, beyond the surveys
		const cx = Math.round((400 * 1e6) / GALAXY_CELL);
		const far = (v: Universe) =>
			v.galaxyCell(cx, 1, -2).sprites.map((s) => [s.key, s.name, s.pos.toArray()]);
		expect(far(a).length).toBeGreaterThan(0);
		expect(far(b)).toEqual(far(a));
	});
});
