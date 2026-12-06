import { describe, expect, it } from 'vitest';
import { DETAIL_SCALES, Detail, SOFTWARE_FPS, isSoftwareRenderer } from './detail.ts';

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

const LOWEST = DETAIL_SCALES[DETAIL_SCALES.length - 1];

describe('the detail setting', () => {
	// Fails if Low does not drop to the lowest step at once, or the governor still raises it
	// when frames are quick.
	it('Low pins the lowest step, however quick the frames', () => {
		const d = new Detail();
		expect(d.setMode('low')).toBe(LOWEST);
		expect(d.mode).toBe('low');
		expect(frames(d, 5, 60)).toEqual([]);
		expect(d.scale).toBe(LOWEST);
	});

	// Fails if High still lowers detail when frames run slow.
	it('High pins full detail, however slow the frames', () => {
		const d = new Detail();
		frames(d, pixelBound(40), 5);
		expect(d.scale).toBeLessThan(1);
		expect(d.setMode('high')).toBe(1);
		expect(frames(d, 100, 60)).toEqual([]);
		expect(d.scale).toBe(1);
	});

	// Fails if Auto does not hand the choice back to the governor, or setting the same mode
	// reports a change.
	it('Auto hands back to the governor, from where it is', () => {
		const d = new Detail();
		d.setMode('low');
		expect(d.setMode('low')).toBeNull();
		expect(d.setMode('auto')).toBeNull();
		expect(d.scale).toBe(LOWEST);
		// quick frames: the governor climbs back up a step at a time
		expect(frames(d, 5, 7)).toEqual([DETAIL_SCALES[DETAIL_SCALES.length - 2]]);
		d.setMode('high');
		expect(d.setMode('auto')).toBeNull();
		expect(frames(d, pixelBound(40), 2.5)).toEqual([DETAIL_SCALES[1]]);
	});

	// Fails if the frames still count against the setting (the smoothed frame time is reported).
	it('still measures the frames in every mode', () => {
		const d = new Detail();
		d.setMode('high');
		frames(d, 40, 3);
		expect(d.frameMs).toBeGreaterThan(35);
	});
});

describe('a software renderer', () => {
	// Fails if a renderer that draws on the CPU is missed (GitHub's runners, devices without a
	// GPU) or a real GPU is taken for one.
	it('is told by its name', () => {
		for (const name of [
			'Google SwiftShader',
			'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
			'llvmpipe (LLVM 15.0.7, 256 bits)',
			'Mesa OffScreen / softpipe',
			'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
			'Software Rasterizer'
		])
			expect(isSoftwareRenderer(name), name).toBe(true);
		for (const name of [
			'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)',
			'Adreno (TM) 740',
			'Mali-G78',
			'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
			'Apple GPU',
			'',
			null
		])
			expect(isSoftwareRenderer(name), String(name)).toBe(false);
	});

	// Fails if a CPU renderer starts at full detail (the page starves before the governor
	// has seen two seconds of slow frames) or Auto stops being the mode.
	it('starts Auto at the lowest step', () => {
		const d = new Detail({ software: true });
		expect(d.software).toBe(true);
		expect(d.mode).toBe('auto');
		expect(d.scale).toBe(LOWEST);
		expect(new Detail().scale).toBe(1);
	});

	// Fails if frames are not capped on a CPU renderer in Auto and Low (each frame would take
	// the CPU the page needs), or High, or a GPU, is capped.
	it('caps the frame rate in Auto and Low, not in High or on a GPU', () => {
		const d = new Detail({ software: true });
		expect(d.fpsCap).toBe(SOFTWARE_FPS);
		d.setMode('low');
		expect(d.fpsCap).toBe(SOFTWARE_FPS);
		d.setMode('high');
		expect(d.fpsCap).toBeNull();
		expect(new Detail().fpsCap).toBeNull();
		expect(SOFTWARE_FPS).toBeLessThanOrEqual(24);
	});

	// Fails if a capped renderer draws on every display frame, or skips more than the cap asks
	// (a 60 Hz display at a 20 a second cap draws every third frame).
	it('draws only as often as the cap allows', () => {
		const d = new Detail({ software: true });
		const tick = 1000 / 60;
		let drawn = 0;
		for (let i = 0; i < 600; i++) if (d.due(1000 + i * tick)) drawn++;
		expect(drawn).toBe(SOFTWARE_FPS * 10);
		const gpu = new Detail();
		let all = 0;
		for (let i = 0; i < 60; i++) if (gpu.due(1000 + i * tick)) all++;
		expect(all).toBe(60);
	});
});
