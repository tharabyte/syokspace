// Coordinates. Universe positions are parsecs in double precision with the Sun at the origin,
// in three.js axes: x to RA 0 on the celestial equator, y to the north celestial pole, z to RA 270.
// The GPU only ever sees positions relative to the camera.
import { Vector3 } from 'three';

/**
 * Splits doubles into float32 high and low parts. The shader subtracts the camera's high part
 * from the point's, then the low parts: near double precision at any distance from the Sun.
 */
export function splitDouble(
	hi: Float32Array,
	lo: Float32Array,
	i: number,
	x: number,
	y: number,
	z: number
): void {
	const hx = Math.fround(x);
	const hy = Math.fround(y);
	const hz = Math.fround(z);
	hi[i * 3] = hx;
	hi[i * 3 + 1] = hy;
	hi[i * 3 + 2] = hz;
	lo[i * 3] = x - hx;
	lo[i * 3 + 1] = y - hy;
	lo[i * 3 + 2] = z - hz;
}

/** A direction on the sky from right ascension and declination, in degrees. */
export function raDec(raDeg: number, decDeg: number, out = new Vector3()): Vector3 {
	const ra = (raDeg * Math.PI) / 180;
	const dec = (decDeg * Math.PI) / 180;
	return out.set(Math.cos(dec) * Math.cos(ra), Math.sin(dec), -Math.cos(dec) * Math.sin(ra));
}

// J2000 equatorial to galactic rotation (rows), IAU values.
const T = [
	[-0.0548755604, -0.8734370902, -0.4838350155],
	[0.4941094279, -0.44482963, 0.7469822445],
	[-0.867666149, -0.1980763734, 0.4559837762]
];

/** Galactic (x to the galactic centre, y to l = 90°, z to the north galactic pole) to three.js axes. */
export function galToThree(gx: number, gy: number, gz: number, out = new Vector3()): Vector3 {
	const ex = T[0][0] * gx + T[1][0] * gy + T[2][0] * gz;
	const ey = T[0][1] * gx + T[1][1] * gy + T[2][1] * gz;
	const ez = T[0][2] * gx + T[1][2] * gy + T[2][2] * gz;
	return out.set(ex, ez, -ey);
}

/** How bright a star looks from `distPc` away: m = M + 5 log10(d) - 5. */
export function apparentMagnitude(absMag: number, distPc: number): number {
	return absMag + 5 * Math.log10(Math.max(distPc, 1e-9)) - 5;
}

export interface ScreenPoint {
	x: number;
	y: number;
	/** distance from the camera, parsecs */
	d: number;
}

/**
 * Where a universe point lands on screen, in CSS pixels, with the camera at `eye` and `vp` its
 * view-projection matrix (camera at the origin). Returns false behind the camera. Writes `out`.
 */
export function projectToScreen(
	vp: ArrayLike<number>,
	eye: Vector3,
	x: number,
	y: number,
	z: number,
	width: number,
	height: number,
	out: ScreenPoint
): boolean {
	const rx = x - eye.x;
	const ry = y - eye.y;
	const rz = z - eye.z;
	const cw = vp[3] * rx + vp[7] * ry + vp[11] * rz + vp[15];
	if (cw <= 0) return false;
	out.x = (((vp[0] * rx + vp[4] * ry + vp[8] * rz + vp[12]) / cw) * 0.5 + 0.5) * width;
	out.y = ((-(vp[1] * rx + vp[5] * ry + vp[9] * rz + vp[13]) / cw) * 0.5 + 0.5) * height;
	out.d = Math.sqrt(rx * rx + ry * ry + rz * rz);
	return true;
}
