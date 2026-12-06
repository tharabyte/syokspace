import { describe, expect, it } from 'vitest';
import { makeMilkyWay } from './galaxy.ts';
import {
	generateGalaxyCell,
	generateStarCell,
	generatedStarKey,
	generatedStarName,
	GALAXY_CELL,
	REAL_ZONE,
	STAR_LEVELS
} from './generator.ts';
import { parsePlace } from './places.ts';

const mw = makeMilkyWay('gal:mw', 'Milky Way');
const onlyMilkyWay = () => [mw];

// A level-0 cell about 1 kpc from the Sun towards the galactic centre: inside the Milky Way's
// disc, beyond the real catalogue.
const CELL = { level: 0, cx: -8, cy: -60, cz: 115 } as const;

describe('generated stars', () => {
	// Fails if generation picks up any randomness that is not from the cell's coordinates:
	// a note left on a generated star would be on a different star tomorrow.
	it('makes the same stars from the same cell', () => {
		const a = generateStarCell(CELL.level, CELL.cx, CELL.cy, CELL.cz, onlyMilkyWay);
		const b = generateStarCell(CELL.level, CELL.cx, CELL.cy, CELL.cz, onlyMilkyWay);
		expect(a.count).toBeGreaterThan(0);
		expect(b.count).toBe(a.count);
		expect([...b.local]).toEqual([...a.local]);
		expect([...b.absMag]).toEqual([...a.absMag]);
		expect([...b.ci]).toEqual([...a.ci]);
	});

	// Fails on any change to the generator: every generated place key would point somewhere else.
	// Changing these numbers is a breaking change (raise it).
	it('makes a known first star for a known cell', () => {
		const c = generateStarCell(CELL.level, CELL.cx, CELL.cy, CELL.cz, onlyMilkyWay);
		expect(c.galaxy).toBe('gal:mw');
		expect(c.count).toBe(KNOWN.count);
		expect([c.local[0], c.local[1], c.local[2], c.absMag[0]]).toEqual(KNOWN.first);
		expect(generatedStarName(CELL.level, CELL.cx, CELL.cy, CELL.cz, 0)).toBe(KNOWN.name);
	});

	// Fails if the generator fills the space the real catalogue already covers.
	it('leaves the real neighbourhood of the Sun to the catalogue', () => {
		const size = STAR_LEVELS[0].size;
		const near = generateStarCell(0, 10, 2, -5, onlyMilkyWay);
		expect(Math.hypot(10 * size, 2 * size, 5 * size)).toBeLessThan(REAL_ZONE);
		expect(near.count).toBe(0);
	});

	// Fails if a generated key cannot be parsed back to its cell (flying to it from a note would fail).
	it('keys each star by its cell and index', () => {
		const c = generateStarCell(CELL.level, CELL.cx, CELL.cy, CELL.cz, onlyMilkyWay);
		const key = generatedStarKey(c, 3);
		expect(key).toBe('gen:s0.-8.-60.115.3');
		expect(parsePlace(key)).toEqual({ kind: 'genStar', ...CELL, i: 3 });
	});
});

describe('generated galaxies', () => {
	// Fails if generated galaxies appear inside the real surveys.
	it('leaves the surveyed volume to the real catalogue', () => {
		expect(generateGalaxyCell(0, 0, 0).sprites).toHaveLength(0);
	});

	// Fails if generated galaxies stop being the same for everyone.
	it('makes the same galaxies from the same cell', () => {
		const far = Math.round((400 * 1e6) / GALAXY_CELL);
		const a = generateGalaxyCell(far, 1, -2);
		const b = generateGalaxyCell(far, 1, -2);
		expect(a.sprites.length).toBeGreaterThan(0);
		expect(b.sprites.map((s) => [s.key, s.name, s.pos.x])).toEqual(
			a.sprites.map((s) => [s.key, s.name, s.pos.x])
		);
		expect(parsePlace(a.sprites[0].key)?.kind).toBe('genGalaxy');
	});
});

// Recorded from the generator as built.
const KNOWN = {
	count: 82,
	first: [1.4341970682144165, 3.3690552711486816, 6.310685157775879, 5.240315914154053],
	name: 'SKS QR-9GQ3'
};
