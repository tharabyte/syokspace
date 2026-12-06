import { describe, expect, it } from 'vitest';
import { bvToRgb, bvToTemp, tempToRgb, writeTint, type Rgb } from './color.ts';

describe('star colour from temperature', () => {
	// Fails if the B-V to temperature fit changes: the Sun (B-V 0.65) is about 5800 K.
	it('gives the Sun about 5800 K', () => {
		expect(bvToTemp(0.65)).toBeGreaterThan(5600);
		expect(bvToTemp(0.65)).toBeLessThan(6000);
	});

	// Fails if hot stars stop looking blue and cool ones red.
	it('makes hot stars blue and cool stars red', () => {
		const [hr, , hb] = tempToRgb(20000);
		const [cr, , cb] = tempToRgb(3200);
		expect(hb).toBeGreaterThan(hr);
		expect(cr).toBeGreaterThan(cb);
	});

	// Fails if a display tint leaves [0, 1] (NaN or blown-out colours in the buffer).
	it('keeps the soft display tint in range for any colour index', () => {
		for (const bv of [-1, -0.4, 0, 0.65, 1.5, 2, 9]) {
			for (const c of bvToRgb(bv)) {
				expect(c).toBeGreaterThanOrEqual(0);
				expect(c).toBeLessThanOrEqual(1);
			}
		}
	});

	// Fails if the frame loop's scratch array is not written (the ship would keep its old light)
	// or a new array is made instead of the one passed in.
	it('writes into the array it is given', () => {
		const out: Rgb = [9, 9, 9];
		expect(tempToRgb(4000, out)).toBe(out);
		expect(out).toEqual(tempToRgb(4000));
	});

	// Fails if writeTint's shared scratch leaks between stars or drifts from bvToRgb.
	it('writes the same tint bvToRgb gives, star by star', () => {
		const buf = new Float32Array(6);
		writeTint(buf, 0, -0.2);
		writeTint(buf, 1, 1.6);
		expect(Array.from(buf.subarray(0, 3))).toEqual(bvToRgb(-0.2).map(Math.fround));
		expect(Array.from(buf.subarray(3, 6))).toEqual(bvToRgb(1.6).map(Math.fround));
	});
});
