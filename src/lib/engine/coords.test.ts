import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
	apparentMagnitude,
	galToThree,
	projectToScreen,
	raDec,
	splitDouble,
	type ScreenPoint
} from './coords.ts';

/** What the vertex shader does: float32 subtraction of the high parts, then the low parts. */
function gpuRelative(hi: Float32Array, lo: Float32Array, camHi: Float32Array, camLo: Float32Array) {
	const f = Math.fround;
	return [0, 1, 2].map((k) => f(f(hi[k] - camHi[k]) + f(lo[k] - camLo[k])));
}

describe('relative-to-eye positions', () => {
	// Fails if positions go to the GPU as plain float32: a star 1 AU from a ship 900 million ly
	// out would sit at the ship's position or jump about.
	it('keeps a star 1 AU away steady when both are far from the Sun', () => {
		const far = 2.76e8; // parsecs, about 900 million ly
		const au = 4.848e-6; // parsecs
		const hi = new Float32Array(3);
		const lo = new Float32Array(3);
		const camHi = new Float32Array(3);
		const camLo = new Float32Array(3);
		splitDouble(hi, lo, 0, far + au, far, -far);
		splitDouble(camHi, camLo, 0, far, far, -far);
		const rel = gpuRelative(hi, lo, camHi, camLo);
		const tenthAu = au / 10;
		expect(Math.abs(rel[0] - au)).toBeLessThan(tenthAu);
		expect(Math.abs(rel[1])).toBeLessThan(tenthAu);
		expect(Math.abs(rel[2])).toBeLessThan(tenthAu);
		// the plain float32 way loses it entirely
		expect(Math.abs(Math.fround(far + au) - Math.fround(far) - au)).toBeGreaterThan(tenthAu);
	});

	// Fails if the high and low parts no longer add up to the double.
	it('splits a double into parts that add back up', () => {
		const hi = new Float32Array(6);
		const lo = new Float32Array(6);
		splitDouble(hi, lo, 1, 123456789.123456, -0.000001234, 42);
		expect(hi[3] + lo[3]).toBeCloseTo(123456789.123456, 5);
		expect(hi[4] + lo[4]).toBeCloseTo(-0.000001234, 12);
		expect(hi[5]).toBe(42);
		expect(lo[5]).toBe(0);
	});
});

describe('sky directions', () => {
	// Fails if the equatorial axes are swapped: the photo of the Milky Way and the stars would disagree.
	it('puts the north celestial pole up and RA 0 along +x', () => {
		expect(raDec(0, 90).y).toBeCloseTo(1, 9);
		const v = raDec(0, 0);
		expect(v.x).toBeCloseTo(1, 9);
		expect(v.y).toBeCloseTo(0, 9);
		expect(v.z).toBeCloseTo(0, 9);
		expect(raDec(90, 0).z).toBeCloseTo(-1, 9);
	});

	// Fails if the galactic rotation is wrong: the galactic centre must lie in Sagittarius
	// (RA 266.4°, Dec -28.9°).
	it('points the galactic centre at Sagittarius', () => {
		const gc = galToThree(1, 0, 0).normalize();
		const sgr = raDec(266.405, -28.936);
		expect(gc.dot(sgr)).toBeGreaterThan(0.99999);
	});
});

describe('apparent magnitude', () => {
	// Fails if brightness stops falling off with distance as m = M + 5 log10(d) - 5.
	it('is the absolute magnitude at 10 parsecs and 5 fainter at 100', () => {
		expect(apparentMagnitude(4.83, 10)).toBeCloseTo(4.83, 9);
		expect(apparentMagnitude(4.83, 100)).toBeCloseTo(9.83, 9);
	});
});

describe('projection to the screen', () => {
	const cam = new PerspectiveCamera(60, 2, 1e-6, 1e12);
	cam.updateMatrixWorld();
	const vp = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
	const out: ScreenPoint = { x: 0, y: 0, d: 0 };

	// Fails if picking and labels stop matching where the star is drawn.
	it('puts a point straight ahead in the middle of the screen', () => {
		const ship = new Vector3(1e6, 2e6, 3e6);
		expect(projectToScreen(vp.elements, ship, 1e6, 2e6, 3e6 - 5, 800, 400, out)).toBe(true);
		expect(out.x).toBeCloseTo(400, 6);
		expect(out.y).toBeCloseTo(200, 6);
		expect(out.d).toBeCloseTo(5, 6);
	});

	// Fails if things behind the camera get labels mirrored onto the screen.
	it('reports a point behind the camera as off screen', () => {
		expect(projectToScreen(vp.elements, new Vector3(), 0, 0, 5, 800, 400, out)).toBe(false);
	});
});
