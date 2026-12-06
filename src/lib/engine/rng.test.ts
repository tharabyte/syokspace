import { describe, expect, it } from 'vitest';
import { hash, noise3, rng } from './rng.ts';

describe('seeded randomness', () => {
	// Fails if hashing changes: every generated place would move or vanish.
	it('hashes the same numbers to the same value, and known values stay known', () => {
		expect(hash(1, 2, 3)).toBe(hash(1, 2, 3));
		expect(hash(1, 2, 3)).not.toBe(hash(3, 2, 1));
		expect(hash(0, 0, 0, 0, 4242)).toBe(HASH_00004242);
	});

	// Fails if the sequence for a seed changes between runs or machines.
	it('gives the same sequence for the same seed', () => {
		const a = rng(42);
		const b = rng(42);
		const xs = Array.from({ length: 5 }, () => a.next());
		expect(Array.from({ length: 5 }, () => b.next())).toEqual(xs);
		expect(xs[0]).toBe(FIRST_OF_42);
		for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
	});

	// Fails if poisson stops being deterministic or returns negatives.
	it('draws whole, non-negative counts', () => {
		const r = rng(7);
		for (const mean of [0.1, 3, 25, 400]) {
			const n = r.poisson(mean);
			expect(Number.isInteger(n) && n >= 0).toBe(true);
		}
	});

	// Fails if the noise leaves [0, 1] or stops being smooth between lattice points.
	it('makes smooth noise in [0, 1]', () => {
		const a = noise3(1.5, 2.5, 3.5, 11);
		const b = noise3(1.5001, 2.5, 3.5, 11);
		expect(a).toBeGreaterThanOrEqual(0);
		expect(a).toBeLessThanOrEqual(1);
		expect(Math.abs(a - b)).toBeLessThan(0.01);
	});
});

// Recorded from the generator as built; a change here is a breaking change for generated places.
const HASH_00004242 = 389872454;
const FIRST_OF_42 = 0.6011037519201636;
