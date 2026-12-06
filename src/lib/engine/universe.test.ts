import { describe, expect, it } from 'vitest';
import { parseGalaxies, parseStars } from './data.ts';
import { generatedStarKey } from './generator.ts';
import { Universe, surveyName } from './universe.ts';

/** The Sun, Sirius (HIP 32349), Wolf 359 (no HIP) and two galaxies. */
function fixture() {
	const f32 = new Float32Array([
		0.000005, 0, 0, 4.85, 0.656, -0.494, -0.758, 2.479, 1.45, 0.009, 2.2, 0.9, -0.6, 16.6, 2.0
	]);
	const ids = new Uint32Array([0, 0, 32349, 48915, 0, 0]);
	const stars = parseStars(
		{ count: 3, sol: 0, constellations: {} },
		f32.buffer,
		ids.buffer,
		new Uint8Array([4, 2, 6]).buffer,
		[
			{ i: 0, p: 'Sol', m: -26.7 },
			{ i: 1, p: 'Sirius', m: -1.44 },
			{ i: 2, p: 'Wolf 359', m: 13.5 }
		],
		{ '2': 'gl406' }
	);
	const g = new Float32Array([
		// Andromeda: 778 kpc away, 46 kpc across
		300000, 400000, -570000, 46000, 3, 0.4, -24.4,
		// an unnamed survey galaxy
		-2e7, 1e7, 3e7, 20000, -5, 0.8, -23
	]);
	const cat = parseGalaxies({ count: 2, ungc: 1, names: { '0': 'Andromeda Galaxy' } }, g.buffer);
	return new Universe(stars, cat);
}

describe('the universe behind place keys', () => {
	const u = fixture();

	// Fails if star keys stop resolving to the star a note was left on.
	it('resolves real stars by HIP, and the Sun', () => {
		const sirius = u.resolve('star:32349');
		expect(sirius?.name).toBe('Sirius');
		expect(sirius?.pos.x).toBeCloseTo(-0.494, 5);
		expect(u.resolve('star:0')?.name).toBe('Sun');
		expect(u.resolve('star:0')?.pos.length()).toBe(0);
		expect(u.resolve('star:999')).toBeNull();
		expect(u.starKey(1)).toBe('star:32349');
		expect(u.starKey(0)).toBe('star:0');
	});

	// Fails if stars without a HIP number lose their catalogue key: they could not be picked,
	// labelled or carry notes.
	it('keys stars without a HIP number by their catalogue designation', () => {
		expect(u.starKey(2)).toBe('star:gl406');
		const wolf = u.resolve('star:gl406');
		expect(wolf?.name).toBe('Wolf 359');
		expect(wolf?.real).toBe(true);
		expect(wolf?.pos.x).toBeCloseTo(2.2, 5);
		expect(u.resolve('star:gl407')).toBeNull();
		expect(u.hasStarKey(2)).toBe(true);
	});

	// Fails if galaxies lose their names or survey galaxies their sky-position names.
	it('resolves galaxies and names unnamed ones by sky position', () => {
		expect(u.resolve('gal:0')?.name).toBe('Andromeda Galaxy');
		expect(u.name('gal:1')).toBe(surveyName(-2e7, 1e7, 3e7));
		expect(u.name('gal:1')).toMatch(/^2MRS J\d{4}[+-]\d{4}$/);
		expect(u.resolve('gal:2')).toBeNull();
		expect(u.resolve('gal:mw')?.name).toBe('Milky Way');
	});

	// Fails if a generated star cannot be found again from its key alone (a note on it would be lost).
	it('finds a generated star again from its key', () => {
		const cell = u.starCell(0, -8, -60, 115);
		expect(cell.count).toBeGreaterThan(5);
		const key = generatedStarKey(cell, 5);
		const fresh = fixture().resolve(key);
		expect(fresh?.kind).toBe('star');
		expect(fresh?.real).toBe(false);
		expect(fresh?.pos.x).toBeCloseTo(cell.origin.x + cell.local[15], 9);
		expect(fresh?.name).toMatch(/^SKS /);
		expect(u.resolve(generatedStarKey(cell, cell.count))).toBeNull();
	});

	// Fails if the autopilot stops too close to see a galaxy whole, or flies into a star.
	it('stops far enough away to see the place', () => {
		const andromeda = u.resolve('gal:0')!;
		expect(u.arriveDistance(andromeda)).toBeCloseTo(23000 * 2.6, 3);
		const sun = u.resolve('star:0')!;
		const d = u.arriveDistance(sun);
		expect(d).toBeGreaterThan(0.0012);
		expect(d).toBeLessThan(0.08);
	});

	// Fails if the nearest-star search misses stars in neighbouring grid cells.
	it('finds the nearest real star', () => {
		const out = { index: -1, dist: 0 };
		u.nearestRealStar(-0.4, -0.7, 2.6, out);
		expect(out.index).toBe(1);
		expect(out.dist).toBeLessThan(0.2);
		u.nearestRealStar(500, 500, 500, out);
		expect(out.index).toBe(-1);
	});

	// Fails if the Sun's own galaxy is not the Milky Way, or Andromeda's space is not Andromeda.
	it('knows which galaxy a point is in', () => {
		expect(u.galaxyHere(0, 0, 0).galaxy?.key).toBe('gal:mw');
		expect(u.galaxyHere(300000, 400000, -570000).galaxy?.key).toBe('gal:0');
		expect(u.galaxyHere(1e9, 0, 0).galaxy).toBeNull();
	});

	// Fails if galaxyHere ignores the object it is given (the frame loop reuses one) or keeps a
	// stale galaxy in it after the ship leaves.
	it('writes where you are into a reused object', () => {
		const out = { galaxy: null, density: 0 } as ReturnType<Universe['galaxyHere']>;
		expect(u.galaxyHere(0, 0, 0, out)).toBe(out);
		expect(out.galaxy?.key).toBe('gal:mw');
		expect(out.density).toBeGreaterThan(0);
		u.galaxyHere(1e9, 0, 0, out);
		expect(out.galaxy).toBeNull();
		expect(out.density).toBe(0);
	});

	// Fails if "take me somewhere" offers catalogue numbers or the Sun.
	it('offers named stars and well-known galaxies to fly to', () => {
		const pool = u.somewhere();
		expect(pool.stars.map((s) => s.key)).toEqual(['star:32349', 'star:gl406']);
		expect(pool.galaxies.map((g) => g.name)).toEqual(['Andromeda Galaxy']);
	});
});
