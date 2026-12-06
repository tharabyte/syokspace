import { describe, expect, it } from 'vitest';
import { rng } from './rng.ts';
import { pickSomewhere, type Somewhere } from './somewhere.ts';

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
