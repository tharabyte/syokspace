import { describe, expect, it } from 'vitest';
import { parseGalaxies, parseStars, prettyBayer, readWithProgress, starName } from './data.ts';

/** Two stars: the Sun (index 0, no HIP) and Sirius (HIP 32349). */
function starFixture() {
	const f32 = new Float32Array([0.000005, 0, 0, 4.85, 0.656, -0.494, -0.758, 2.479, 1.45, 0.009]);
	const ids = new Uint32Array([0, 0, 32349, 48915]);
	const spect = new Uint8Array([4, 2]);
	const meta = { count: 2, sol: 0, constellations: { CMa: 'Canis Major' }, lines: [] };
	const names = [
		{ i: 0, p: 'Sol', m: -26.7 },
		{ i: 1, p: 'Sirius', bf: '9Alp CMa', con: 'CMa', m: -1.44 }
	];
	return { meta, f32: f32.buffer, ids: ids.buffer, spect: spect.buffer, names };
}

describe('the star catalogue', () => {
	// Fails if the stride of stars.f32 changes without the reader (stars land in the wrong place).
	it('reads positions, magnitudes and colours by index', () => {
		const s = starFixture();
		const cat = parseStars(s.meta, s.f32, s.ids, s.spect, s.names);
		expect(cat.count).toBe(2);
		expect(cat.f32[5]).toBeCloseTo(-0.494, 5);
		expect(cat.f32[8]).toBeCloseTo(1.45, 5);
		expect(cat.spect[1]).toBe(2);
	});

	// Fails if HIP numbers are read from the HD column: star:<hip> keys would point at other stars.
	it('maps HIP numbers to stars and back', () => {
		const s = starFixture();
		const cat = parseStars(s.meta, s.f32, s.ids, s.spect, s.names);
		expect(cat.hip(1)).toBe(32349);
		expect(cat.indexOfHip(32349)).toBe(1);
		expect(cat.indexOfHip(48915)).toBe(-1);
	});

	// Fails if the Sun keeps HYG's 1 AU offset (the ship would start beside a Sun that is not at home).
	it('puts the Sun at the origin', () => {
		const s = starFixture();
		const cat = parseStars(s.meta, s.f32, s.ids, s.spect, s.names);
		expect([cat.f32[0], cat.f32[1], cat.f32[2]]).toEqual([0, 0, 0]);
		expect(cat.sol).toBe(0);
	});

	// Fails if a truncated download is drawn as a sky with garbage stars instead of an error.
	it('refuses files that do not match the count', () => {
		const s = starFixture();
		expect(() => parseStars(s.meta, s.f32.slice(0, 20), s.ids, s.spect, s.names)).toThrow(
			/stars\.f32/
		);
		expect(() => parseStars({ count: 'two' }, s.f32, s.ids, s.spect, s.names)).toThrow(
			/meta\.json/
		);
	});

	// Fails if names stop following proper name, then Bayer, then HIP.
	it('names stars as people know them', () => {
		const s = starFixture();
		const cat = parseStars(s.meta, s.f32, s.ids, s.spect, s.names);
		expect(starName(cat, 0)).toBe('Sun');
		expect(starName(cat, 1)).toBe('Sirius');
		expect(prettyBayer('21Alp Ori')).toBe('α Ori');
		expect(prettyBayer('58    Ori')).toBe('58 Ori');
	});
});

describe('the galaxy catalogue', () => {
	// Fails if the 7-float stride of galaxies.f32 changes without the reader.
	it('reads galaxies and their names', () => {
		const f32 = new Float32Array([1, 2, 3, 4000, 5, 0.5, -22, 7, 8, 9, 30000, -5, 0.8, -24]);
		const cat = parseGalaxies(
			{ count: 2, ungc: 1, names: { '1': 'Andromeda Galaxy' } },
			f32.buffer
		);
		expect(cat.count).toBe(2);
		expect(cat.f32[10]).toBe(30000);
		expect(cat.names.get(1)).toBe('Andromeda Galaxy');
		expect(cat.names.has(0)).toBe(false);
	});

	// Fails if a short galaxies.f32 is accepted.
	it('refuses a file that does not match the count', () => {
		expect(() => parseGalaxies({ count: 3, ungc: 0, names: {} }, new ArrayBuffer(28))).toThrow(
			/galaxies\.f32/
		);
	});
});

describe('downloads with progress', () => {
	// Fails if the loader bar stops moving while the catalogue downloads.
	it('reports bytes as they arrive and returns the whole file', async () => {
		const parts = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])];
		const body = new ReadableStream<Uint8Array>({
			start(c) {
				for (const p of parts) c.enqueue(p);
				c.close();
			}
		});
		const seen: number[] = [];
		const buf = await readWithProgress(new Response(body), (n) => seen.push(n));
		expect(seen).toEqual([3, 2]);
		expect([...new Uint8Array(buf)]).toEqual([1, 2, 3, 4, 5]);
	});
});
