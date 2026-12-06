import { Color, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DOT_GAP, DOT_SPACING, LinkLayer, linkDots } from './links.ts';

const W = 400;
const H = 400;

/** A camera at the origin looking down -z, as the engine's universe camera is. */
function viewProjection(): number[] {
	const cam = new PerspectiveCamera(60, W / H, 1e-6, 1e12);
	cam.updateMatrixWorld();
	return new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
}

/** Screen x of a point at the camera's height, `z` in front, as the camera projects it. */
function screenX(vp: number[], x: number, z: number) {
	const cw = vp[3] * x + vp[11] * z + vp[15];
	return (((vp[0] * x + vp[8] * z + vp[12]) / cw) * 0.5 + 0.5) * W;
}

function dots(eye: Vector3, a: number[], b: number[], room = 4096) {
	const out = new Float32Array(room * 3);
	const n = linkDots(viewProjection(), eye, new Float64Array([...a, ...b]), 0, W, H, out, 0, room);
	const list: { x: number; y: number; alpha: number }[] = [];
	for (let k = 0; k < n; k++)
		list.push({ x: out[k * 3], y: out[k * 3 + 1], alpha: out[k * 3 + 2] });
	return list;
}

const origin = new Vector3();

describe('link dots', () => {
	// Fails if dots are not evenly spaced along the line on screen, or crowd the stars they join.
	it('spaces dots evenly on screen and keeps clear of both ends', () => {
		const vp = viewProjection();
		const d = dots(origin, [-1, 0, -10], [1, 0, -10]);
		const ax = screenX(vp, -1, -10);
		const bx = screenX(vp, 1, -10);
		expect(d.length).toBeGreaterThan(5);
		for (const p of d) {
			expect(p.y).toBeCloseTo(H / 2, 3);
			expect(p.x - ax).toBeGreaterThanOrEqual(DOT_GAP - 1e-6);
			expect(bx - p.x).toBeGreaterThanOrEqual(DOT_GAP - 1e-6);
			expect(p.alpha).toBeGreaterThan(0);
			expect(p.alpha).toBeLessThanOrEqual(1);
		}
		for (let k = 1; k < d.length; k++) expect(d[k].x - d[k - 1].x).toBeCloseTo(DOT_SPACING, 3);
		expect(d.length).toBeCloseTo((bx - ax - 2 * DOT_GAP) / DOT_SPACING, -0.5);
	});

	// Fails if a line with one end behind you is drawn through the camera (wrapped to the other
	// side of the screen) or runs on forever past the edge.
	it('cuts a line where it passes behind the camera, and at the screen edge', () => {
		const vp = viewProjection();
		const d = dots(origin, [1, 0, -10], [1, 0, 10]);
		const ax = screenX(vp, 1, -10);
		expect(d.length).toBeGreaterThan(5);
		for (const p of d) {
			expect(p.x).toBeGreaterThan(ax);
			expect(p.x).toBeLessThan(W + 40);
		}
		expect(dots(origin, [1, 0, 10], [-1, 0, 5])).toEqual([]);
	});

	// Fails if lines out of view or shrunk to a point still draw dots.
	it('draws nothing off screen or when the ends meet on screen', () => {
		expect(dots(origin, [-100, 0, -10], [-90, 0, -10])).toEqual([]);
		expect(dots(origin, [0.001, 0, -1e6], [0, 0.001, -1e6])).toEqual([]);
	});

	// Fails if dots are counted from where the line enters the screen: they would crawl along the
	// line as you fly. Counted from an end, they stay put on it.
	it('counts dots from an end of the line, even when both ends are off screen', () => {
		const vp = viewProjection();
		const ax = screenX(vp, -50, -10);
		for (const eye of [origin, new Vector3(0.13, 0, 0), new Vector3(-0.71, 0, 0)]) {
			const d = dots(eye, [-50, 0, -10], [80, 0, -10]);
			expect(d.length).toBeGreaterThan(20);
			const shift = screenX(vp, -50 - eye.x, -10) - ax;
			for (const p of d) {
				const steps = (p.x - (ax + shift)) / DOT_SPACING;
				expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-3);
			}
		}
	});

	// Fails if the line is worked out in single precision: far from the Sun it would shake or vanish.
	it('holds steady hundreds of millions of light years from the Sun', () => {
		const far = new Vector3(1.2e8, -2.3e8, 3.1e8);
		const near = dots(origin, [-1, 0.5, -10], [1, -0.3, -10]);
		const there = dots(
			far,
			[far.x - 1, far.y + 0.5, far.z - 10],
			[far.x + 1, far.y - 0.3, far.z - 10]
		);
		expect(there.length).toBe(near.length);
		there.forEach((p, k) => {
			expect(p.x).toBeCloseTo(near[k].x, 2);
			expect(p.y).toBeCloseTo(near[k].y, 2);
		});
	});

	// Fails if a long line writes past the room it was given.
	it('writes no more dots than there is room for', () => {
		expect(dots(origin, [-1, 0, -10], [1, 0, -10], 4)).toHaveLength(4);
	});
});

const places: Record<string, Vector3> = {
	'star:0': new Vector3(0, 0, -10),
	'star:91262': new Vector3(2, 0, -10),
	'star:97649': new Vector3(0, 2, -10)
};
const resolve = (key: string) => places[key] ?? null;

function layer() {
	return new LinkLayer(new Color(0x6fcdee), { value: 1 });
}

describe('the link layer', () => {
	// Fails if unknown places, a place linked to itself or the same pair twice get drawn.
	it('keeps only lines between two different known places, once each', () => {
		const l = layer();
		l.set(
			[
				{ from: 'star:0', to: 'star:91262' },
				{ from: 'star:91262', to: 'star:0' },
				{ from: 'star:0', to: 'star:0' },
				{ from: 'star:0', to: 'star:404' },
				{ from: 'star:91262', to: 'star:97649' }
			],
			resolve
		);
		expect(l.lineCount).toBe(2);
	});

	// Fails if a new set adds to the old one instead of replacing it, or [] leaves lines behind.
	it('replaces the last set, and an empty set clears it', () => {
		const l = layer();
		l.set([{ from: 'star:0', to: 'star:91262' }], resolve);
		l.update(viewProjection(), origin, W, H);
		expect(l.points.visible).toBe(true);
		expect(l.points.geometry.drawRange.count).toBeGreaterThan(0);
		l.set([{ from: 'star:91262', to: 'star:97649' }], resolve);
		expect(l.lineCount).toBe(1);
		l.set([], resolve);
		l.update(viewProjection(), origin, W, H);
		expect(l.lineCount).toBe(0);
		expect(l.points.visible).toBe(false);
	});

	// Fails if the dots are worked out once and not again as the ship moves.
	it('moves the dots with the camera', () => {
		const l = layer();
		l.set([{ from: 'star:0', to: 'star:91262' }], resolve);
		l.update(viewProjection(), origin, W, H);
		const first = l.points.geometry.getAttribute('position').getX(0);
		l.update(viewProjection(), new Vector3(0.5, 0, 0), W, H);
		expect(l.points.geometry.getAttribute('position').getX(0)).not.toBeCloseTo(first, 1);
	});

	// Fails if the GPU buffers outlive the engine.
	it('frees its geometry and material on dispose', () => {
		const l = layer();
		l.set([{ from: 'star:0', to: 'star:91262' }], resolve);
		const geo = vi.fn();
		const mat = vi.fn();
		l.points.geometry.addEventListener('dispose', geo);
		l.material.addEventListener('dispose', mat);
		l.dispose();
		expect(geo).toHaveBeenCalled();
		expect(mat).toHaveBeenCalled();
	});
});
