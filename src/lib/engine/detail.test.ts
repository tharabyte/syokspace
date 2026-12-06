import { describe, expect, it } from 'vitest';
import { DETAIL_SCALES, Detail } from './detail.ts';

/**
 * Feeds frames for `seconds`; each frame lasts `ms`, or what `ms` says for the scale drawn at
 * (a device held back by its pixels gets quicker as the scale drops). Returns each new scale.
 */
function frames(d: Detail, ms: number | ((scale: number) => number), seconds: number): number[] {
	const changes: number[] = [];
	for (let t = 0; t < seconds * 1000;) {
		const length = typeof ms === 'number' ? ms : ms(d.scale);
		t += length;
		const scale = d.frame(length);
		if (scale !== null) changes.push(scale);
	}
	return changes;
}

/** Held back by pixels: frame time goes with the pixels drawn. */
const pixelBound = (full: number) => (scale: number) => full * scale * scale;

describe('Detail', () => {
	it('keeps full detail while frames are quick', () => {
		const d = new Detail();
		expect(frames(d, 16, 10)).toEqual([]);
		expect(d.scale).toBe(1);
	});

	it('lowers detail a step after frames have run slow for a while, and again if still slow', () => {
		const d = new Detail();
		expect(frames(d, pixelBound(40), 2.5)).toEqual([DETAIL_SCALES[1]]);
		expect(frames(d, pixelBound(40), 2.5)).toEqual([DETAIL_SCALES[2]]);
	});

	it('does not lower for one slow frame', () => {
		const d = new Detail();
		frames(d, 16, 1);
		expect(d.frame(200)).toBeNull();
		expect(frames(d, 16, 1)).toEqual([]);
	});

	it('never goes below the lowest step', () => {
		const d = new Detail();
		frames(d, pixelBound(100), 60);
		expect(d.scale).toBe(DETAIL_SCALES.at(-1));
	});

	// Fails if a device that caps its frames (30 a second on low power) is left blurry for nothing.
	it('goes back to full detail when lowering it made frames no quicker, and stays', () => {
		const d = new Detail();
		expect(frames(d, 33, 6)).toEqual([DETAIL_SCALES[1], 1]);
		expect(frames(d, 33, 30)).toEqual([]);
		expect(d.scale).toBe(1);
	});

	// Fails if detail see-saws between a step that is too slow and one that is quick enough.
	it('settles on the step that is quick enough instead of see-sawing', () => {
		const d = new Detail();
		frames(d, pixelBound(40), 30);
		expect(frames(d, pixelBound(40), 30)).toEqual([]);
		expect(d.scale).toBe(DETAIL_SCALES[2]);
	});

	it('raises detail back, slowly, once frames are quick again', () => {
		const d = new Detail();
		frames(d, pixelBound(40), 2.5);
		expect(frames(d, 10, 4)).toEqual([]);
		expect(frames(d, 10, 4)).toEqual([1]);
	});

	it('ignores the long gap of a tab coming back', () => {
		const d = new Detail();
		expect(d.frame(5000)).toBeNull();
		expect(d.frameMs).toBeLessThan(100);
	});
});
