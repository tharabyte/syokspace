import { describe, expect, it } from 'vitest';
import { rng } from './rng.ts';
import { pickAmong, pickSomewhere, type Somewhere } from './somewhere.ts';

const pool: Somewhere = {
	stars: [
		{ key: 'star:32349', name: 'Sirius' },
		{ key: 'star:91262', name: 'Vega' },
		{ key: 'star:27989', name: 'Betelgeuse' }
	],
	galaxies: [{ key: 'gal:12', name: 'Andromeda Galaxy' }]
};

describe('take me somewhere', () => {
	// Fails if it can send you to where you already are.
	it('never picks an excluded place', () => {
		const r = rng(5);
		const exclude = new Set(['star:32349', 'gal:12']);
		for (let i = 0; i < 200; i++) {
			const c = pickSomewhere(pool, () => r.next(), exclude);
			expect(c && exclude.has(c.key)).toBe(false);
		}
	});

	// Fails if it stops offering both stars and galaxies.
	it('picks both stars and galaxies', () => {
		const r = rng(9);
		const kinds = new Set<string>();
		for (let i = 0; i < 200; i++)
			kinds.add(pickSomewhere(pool, () => r.next(), new Set())!.key.split(':')[0]);
		expect(kinds).toEqual(new Set(['star', 'gal']));
	});

	// Fails if an empty choice crashes instead of saying there is nothing.
	it('says so when there is nowhere to go', () => {
		expect(pickSomewhere({ stars: [], galaxies: [] }, Math.random, new Set())).toBeNull();
		const all = new Set([...pool.stars, ...pool.galaxies].map((c) => c.key));
		expect(pickSomewhere(pool, Math.random, all)).toBeNull();
	});
});

describe('take me somewhere, from a list', () => {
	const known = new Set(['star:91262', 'star:97649', 'gal:12', 'star:0']);
	const knows = (key: string) => known.has(key);

	// Fails if a key the sky does not know (a station, a stale key) can be picked.
	it('picks only places the sky knows, never an excluded one', () => {
		const r = rng(3);
		const seen = new Set<string>();
		for (let i = 0; i < 200; i++) {
			const key = pickAmong(
				['star:91262', 'st:abc', 'star:97649', 'nonsense', 'gal:12', 'star:0'],
				knows,
				() => r.next(),
				new Set(['star:0'])
			);
			seen.add(key!);
		}
		expect(seen).toEqual(new Set(['star:91262', 'star:97649', 'gal:12']));
	});

	// Fails if a place listed many times (many notes there) is picked more often than the rest.
	it('counts each place once however often it is listed', () => {
		const picks = [0, 0.49, 0.51, 0.99].map((x) =>
			pickAmong(['star:91262', 'star:91262', 'star:91262', 'gal:12'], knows, () => x, new Set())
		);
		expect(picks).toEqual(['star:91262', 'star:91262', 'gal:12', 'gal:12']);
	});

	// Fails if nothing usable crashes instead of saying so (the engine then uses its own pool).
	it('says so when nothing in the list will do', () => {
		expect(pickAmong([], knows, Math.random, new Set())).toBeNull();
		expect(pickAmong(['st:abc'], knows, Math.random, new Set())).toBeNull();
		expect(pickAmong(['star:0'], knows, Math.random, new Set(['star:0']))).toBeNull();
	});
});
