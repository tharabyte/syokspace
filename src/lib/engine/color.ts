// Star colours are physics: computed from temperature, not taken from the design tokens.

/** B-V colour index to temperature in kelvin (Ballesteros 2012). */
export function bvToTemp(bv: number): number {
	const b = Math.min(Math.max(bv, -0.4), 2.0);
	return 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
}

export type Rgb = [r: number, g: number, b: number];

const channel = (v: number) => Math.min(255, Math.max(0, v)) / 255;

/**
 * Black-body colour of a temperature, each channel 0..1 (Tanner Helland's fit). Writes `out`
 * when given, so a caller in the frame loop makes no array.
 */
export function tempToRgb(kelvin: number, out: Rgb = [0, 0, 0]): Rgb {
	const t = kelvin / 100;
	let r: number;
	let g: number;
	let b: number;
	if (t <= 66) {
		r = 255;
		g = 99.4708025861 * Math.log(t) - 161.1195681661;
		b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
	} else {
		r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
		g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
		b = 255;
	}
	out[0] = channel(r);
	out[1] = channel(g);
	out[2] = channel(b);
	return out;
}

/** The tint a star is drawn with: real stars look mostly white to the eye, with a hint of colour. */
export function bvToRgb(bv: number, out: Rgb = [0, 0, 0]): Rgb {
	tempToRgb(bvToTemp(bv), out);
	const k = 0.72;
	out[0] = 1 - k + k * out[0];
	out[1] = 1 - k + k * out[1];
	out[2] = 1 - k + k * out[2];
	return out;
}

const tint: Rgb = [0, 0, 0];

/** Writes the tint into `out` at `i * 3` without making an array. */
export function writeTint(out: Float32Array, i: number, bv: number): void {
	bvToRgb(bv, tint);
	out[i * 3] = tint[0];
	out[i * 3 + 1] = tint[1];
	out[i * 3 + 2] = tint[2];
}
