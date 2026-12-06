// Deterministic randomness: the same place in the universe always generates the same stars and
// galaxies, so a note left on a generated star is still there tomorrow, for everyone.

export function hash(...n: number[]): number {
	let h = 0x811c9dc5 ^ n.length;
	for (const v of n) {
		let x = Math.floor(v) | 0;
		x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
		x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
		x ^= x >>> 16;
		h = Math.imul(h ^ x, 0x01000193);
		h ^= h >>> 13;
	}
	return h >>> 0;
}

export interface Rng {
	next(): number;
	range(a: number, b: number): number;
	gauss(): number;
	poisson(mean: number): number;
}

/** mulberry32 */
export function rng(seed: number): Rng {
	let a = seed >>> 0 || 1;
	const next = () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const gauss = () => {
		const u = Math.max(1e-9, next());
		const v = next();
		return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
	};
	return {
		next,
		range: (a0, b0) => a0 + (b0 - a0) * next(),
		gauss,
		poisson: (mean) => {
			if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * gauss()));
			const L = Math.exp(-mean);
			let k = 0;
			let p = 1;
			do {
				k++;
				p *= next();
			} while (p > L);
			return k - 1;
		}
	};
}

/** Smooth 3D value noise in [0, 1]. */
export function noise3(x: number, y: number, z: number, seed = 0): number {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const zi = Math.floor(z);
	const s = (t: number) => t * t * (3 - 2 * t);
	const u = s(x - xi);
	const v = s(y - yi);
	const w = s(z - zi);
	const c = (a: number, b: number, d: number) => hash(xi + a, yi + b, zi + d, seed) / 4294967296;
	const l = (a: number, b: number, t: number) => a + (b - a) * t;
	return l(
		l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
		l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
		w
	);
}
