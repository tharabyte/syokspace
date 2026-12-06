import { describe, expect, it } from 'vitest';
import { parseGalaxies, parseStars } from './data.ts';
import { describePlace, lyBetween, PlaceFinder } from './find.ts';
import { generatedStarKey } from './generator.ts';
import { Universe } from './universe.ts';

/**
 * The Sun, Vega, Altair, two accented names, a star known only by its Bayer letter, and
 * galaxies with names and catalogue numbers.
 */
function fixture() {
	// x, y, z (pc), absolute magnitude, B-V
	const rows = [
		[0, 0, 0, 4.85, 0.65], // 0 Sun
		[7.68, 0, 0, 0.58, 0], // 1 Vega
		[0, 5.13, 0, 2.21, 0.22], // 2 Altair
		[0, 0, 40, 1.0, 1.0], // 3 Bélénos
		[0, 30, 0, 1.0, 1.0], // 4 Mönch
		[3, 3, 3, 1.0, 1.0], // 5 Zeta Sculptoris (no proper name)
		[60, 0, 0, -3, 0.1], // 6 Vegaline (a made-up name holding "vega" at the start)
		[0, 80, 0, -2, 0.1] // 7 Novega (holds "vega" inside)
	];
	const f32 = new Float32Array(rows.flat());
	const ids = new Uint32Array([0, 0, 91262, 0, 97649, 0, 5, 0, 6, 0, 7, 0, 8, 0, 9, 0]);
	const stars = parseStars(
		{
			count: rows.length,
			sol: 0,
			constellations: { Lyr: 'Lyra', Aql: 'Aquila', Scl: 'Sculptor' }
		},
		f32.buffer,
		ids.buffer,
		new Uint8Array(rows.length).buffer,
		[
			{ i: 0, p: 'Sol', m: -26.7 },
			{ i: 1, p: 'Vega', bf: '3Alp Lyr', con: 'Lyr', m: 0.03 },
			{ i: 2, p: 'Altair', bf: '53Alp Aql', con: 'Aql', m: 0.76 },
			{ i: 3, p: 'Bélénos', m: 4 },
			{ i: 4, p: 'Mönch', m: 3 },
			{ i: 5, bf: 'Zet Scl', con: 'Scl', m: 5 },
			{ i: 6, p: 'Vegaline', m: 2 },
			{ i: 7, p: 'Novega', m: 1 }
		],
		{}
	);
	const g = new Float32Array([
		// 0 Andromeda: 778 kpc away
		300000, 400000, -570000, 46000, 3, 0.4, -24.4,
		// 1 And III, a faint dwarf near it
		310000, 400000, -570000, 3000, 10, 0.6, -12,
		// 2 Wolf–Lundmark–Melotte
		900000, 0, 0, 3000, 10, 0.6, -14,
		// 3 a survey galaxy with no name
		-2e7, 1e7, 3e7, 20000, -5, 0.8, -23
	]);
	const cat = parseGalaxies(
		{
			count: 4,
			ungc: 3,
			names: { '0': 'Andromeda Galaxy', '1': 'And III', '2': 'Wolf–Lundmark–Melotte' }
		},
		g.buffer
	);
	return new Universe(stars, cat);
}

describe('describing a place', () => {
	const u = fixture();

	// Fails if a note's place shows the wrong name, kind, constellation or distance.
	it('describes a real star with its constellation and distance', () => {
		const vega = describePlace(u, 'star:91262');
		expect(vega).toMatchObject({
			key: 'star:91262',
			name: 'Vega',
			kind: 'star',
			constellation: 'Lyra'
		});
		expect(vega?.lyFromSun).toBeCloseTo(7.68 * 3.26156, 2);
	});

	// Fails if the Sun is named by its catalogue name ("Sol") instead of how labels show it.
	it('describes the Sun as the labels name it', () => {
		expect(describePlace(u, 'star:0')).toEqual({
			key: 'star:0',
			name: 'Sun',
			kind: 'star',
			constellation: null,
			lyFromSun: 0
		});
	});

	// Fails if galaxies are given a constellation or the wrong kind.
	it('describes real galaxies, the Milky Way included', () => {
		const m31 = describePlace(u, 'gal:0');
		expect(m31).toMatchObject({ name: 'Andromeda Galaxy', kind: 'galaxy', constellation: null });
		expect(m31?.lyFromSun).toBeCloseTo(Math.hypot(300000, 400000, 570000) * 3.26156, -2);
		expect(describePlace(u, 'gal:mw')).toMatchObject({ name: 'Milky Way', kind: 'galaxy' });
	});

	// Fails if generated places are passed off as real ones.
	it('tells generated places from real ones', () => {
		const cell = u.starCell(0, -8, -60, 115);
		const star = describePlace(u, generatedStarKey(cell, 0));
		expect(star?.kind).toBe('generated-star');
		expect(star?.constellation).toBeNull();
		expect(star?.name).toMatch(/^SKS /);
		let galaxyKey: string | null = null;
		for (let cx = 5; cx < 40 && !galaxyKey; cx++) {
			const sprites = u.galaxyCell(cx, 0, 0).sprites;
			if (sprites.length) galaxyKey = sprites[0].key;
		}
		expect(galaxyKey).not.toBeNull();
		expect(describePlace(u, galaxyKey!)?.kind).toBe('generated-galaxy');
	});

	// Fails if a stale or mistyped key from stored data throws instead of saying "unknown".
	it('returns null for keys the sky does not know', () => {
		expect(describePlace(u, 'star:12345')).toBeNull();
		expect(describePlace(u, 'gal:99')).toBeNull();
		expect(describePlace(u, 'st:abc')).toBeNull();
		expect(describePlace(u, 'nonsense')).toBeNull();
	});
});

describe('how far a place is', () => {
	const u = fixture();
	const PC = 3.26156;

	// Fails if the distance is measured from the Sun instead of from the ship, or left in parsecs.
	it('gives light years from where you are to a place', () => {
		expect(lyBetween(u, { x: 0, y: 0, z: 0 }, 'star:91262')).toBeCloseTo(7.68 * PC, 3);
		expect(lyBetween(u, { x: 7.68, y: 5.13, z: 0 }, 'star:97649')).toBeCloseTo(7.68 * PC, 3);
		expect(lyBetween(u, { x: 7.68, y: 0, z: 0 }, 'star:91262')).toBeCloseTo(0, 5);
	});

	// Fails if a galaxy's distance loses precision far from home (positions are doubles).
	it('measures galaxies too', () => {
		const from = { x: 300000, y: 400000, z: -570000 + 1 };
		expect(lyBetween(u, from, 'gal:0')).toBeCloseTo(PC, 3);
	});

	// Fails if a key the sky does not know gives a number instead of null.
	it('returns null for a key the sky does not know', () => {
		expect(lyBetween(u, { x: 0, y: 0, z: 0 }, 'star:12345')).toBeNull();
		expect(lyBetween(u, { x: 0, y: 0, z: 0 }, 'st:abc')).toBeNull();
	});
});

describe('finding places by name', () => {
	const u = fixture();
	const finder = new PlaceFinder(u);
	const names = (q: string, limit?: number) => finder.find(q, limit).map((p) => p.name);

	// Fails if a blank search lists the whole sky.
	it('finds nothing for a blank query', () => {
		expect(finder.find('')).toEqual([]);
		expect(finder.find('   ')).toEqual([]);
	});

	// Fails if names that start with the query do not come before names that only contain it,
	// or if brightness stops ordering each group.
	it('puts names starting with the query first, brighter first within each', () => {
		expect(names('vega')).toEqual(['Vega', 'Vegaline', 'Novega']);
		expect(names('and')).toEqual(['Andromeda Galaxy', 'And III']);
		expect(names('mark')).toEqual(['Wolf–Lundmark–Melotte']);
	});

	// Fails if typing without accents or in another case misses a name.
	it('ignores case and accents', () => {
		expect(names('BELENOS')).toEqual(['Bélénos']);
		expect(names('monch')).toEqual(['Mönch']);
		expect(names('Mönch')).toEqual(['Mönch']);
		expect(names('wolf-lundmark')).toEqual(['Wolf–Lundmark–Melotte']);
	});

	// Fails if the Sun is only findable as "Sol", or stars without a proper name crowd the list.
	it('finds named stars and galaxies only, as labels name them', () => {
		expect(names('sun')).toEqual(['Sun']);
		expect(names('zet')).toEqual([]);
		expect(names('milky')).toEqual(['Milky Way']);
		const vega = finder.find('vega')[0];
		expect(vega).toMatchObject({ key: 'star:91262', kind: 'star', constellation: 'Lyra' });
	});

	// Fails if the limit is ignored (the search sheet would overflow).
	it('returns at most the limit, 8 by default', () => {
		expect(names('a', 2)).toHaveLength(2);
		expect(names('a').length).toBeLessThanOrEqual(8);
		expect(names('a', 0)).toEqual([]);
	});
});
