// The effects rendered offline in Chromium, so what is heard is measured, not mocked.
// (Named .svelte.test.ts so it runs in the Chromium project; there is no Svelte here.)
import { describe, expect, it } from 'vitest';
import { webAudioSynth } from './synth.ts';

const RATE = 22050;

/** Loudness (RMS) of `from`..`to` seconds of what was rendered. */
function rms(buffer: AudioBuffer, from: number, to: number): number {
	const d = buffer.getChannelData(0);
	let sum = 0;
	const a = Math.floor(from * RATE);
	const b = Math.floor(to * RATE);
	for (let i = a; i < b; i++) sum += d[i] * d[i];
	return Math.sqrt(sum / Math.max(1, b - a));
}

async function render(seconds: number, play: (s: ReturnType<typeof webAudioSynth>) => void) {
	const ctx = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
	const synth = webAudioSynth(ctx);
	play(synth);
	return ctx.startRendering();
}

describe('the engine hum', () => {
	// Fails if the ship hums at rest.
	it('is silent at rest', async () => {
		const out = await render(2, (s) => s.hum(0, false));
		expect(rms(out, 0.5, 2)).toBeLessThan(1e-4);
	});

	// Fails if the hum does not follow the thrust, or boost adds nothing.
	it('rises with thrust, and more with boost', async () => {
		const half = rms(await render(4, (s) => s.hum(0.5, false)), 3, 4);
		const full = rms(await render(4, (s) => s.hum(1, false)), 3, 4);
		const boosted = rms(await render(4, (s) => s.hum(1, true)), 3, 4);
		expect(half).toBeGreaterThan(1e-3);
		expect(full).toBeGreaterThan(half * 1.5);
		expect(boosted).toBeGreaterThan(full * 1.1);
		// soft: well under full scale
		expect(boosted).toBeLessThan(0.2);
	});

	// Fails if hush() leaves the hum going (off or muted while flying).
	it('falls silent on hush', async () => {
		const out = await render(4, (s) => {
			s.hum(1, true);
			s.hush();
		});
		expect(rms(out, 2, 4)).toBeLessThan(1e-3);
	});
});

describe('one-shots', () => {
	// Fails if arriving makes no sound, or rings on and on.
	it('chimes on arriving, and fades', async () => {
		const out = await render(4, (s) => s.chime());
		expect(rms(out, 0, 0.5)).toBeGreaterThan(5e-3);
		expect(rms(out, 3.5, 4)).toBeLessThan(rms(out, 0, 0.5) / 20);
	});

	// Fails if posting a note makes no sound, or it is louder than the chime.
	it('sparkles when a note is posted, softer than the chime', async () => {
		const sparkle = rms(await render(2, (s) => s.sparkle()), 0, 0.6);
		const chime = rms(await render(2, (s) => s.chime()), 0, 0.6);
		expect(sparkle).toBeGreaterThan(2e-3);
		expect(sparkle).toBeLessThan(chime);
	});
});
