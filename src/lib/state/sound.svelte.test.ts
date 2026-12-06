import { describe, expect, it, vi } from 'vitest';
import type { Synth } from '#lib/audio/synth.ts';
import { memoryStorage } from './device.ts';
import { Mute } from './music.svelte.ts';
import type { SkyEffects } from './sky.svelte.ts';
import { Sound } from './sound.svelte.ts';

function fakeSynth() {
	return {
		hum: vi.fn<Synth['hum']>(),
		chime: vi.fn(),
		sparkle: vi.fn(),
		hush: vi.fn(),
		close: vi.fn()
	} satisfies Synth;
}

function setup(kept: Record<string, string> = {}) {
	const storage = memoryStorage(kept);
	const mute = new Mute({ storage });
	const synths: ReturnType<typeof fakeSynth>[] = [];
	const sound = new Sound({
		storage,
		mute,
		makeSynth: () => {
			const s = fakeSynth();
			synths.push(s);
			return s;
		}
	});
	return { sound, mute, synths, storage };
}

describe('Sound', () => {
	// Fails if the effects start on, or make an audio context before anyone asked for sound.
	it('starts off, and makes no audio until turned on', () => {
		const { sound, synths } = setup();
		expect(sound.on).toBe(false);
		sound.resume();
		sound.hum(1, true);
		sound.arrived();
		sound.posted();
		expect(synths).toHaveLength(0);
	});

	// Fails if turning on does not start the hum where the engine is, or is not remembered.
	it('turned on from a tap, follows the engine at once, and is remembered', () => {
		const { sound, synths, storage } = setup();
		sound.hum(0.7, false);
		sound.toggle();
		expect(sound.on).toBe(true);
		expect(storage.kept['syokspace:sound']).toBe('on');
		expect(synths).toHaveLength(1);
		expect(synths[0].hum).toHaveBeenLastCalledWith(0.7, false);
		sound.hum(1, true);
		expect(synths[0].hum).toHaveBeenLastCalledWith(1, true);
	});

	// Fails if arriving or posting a note plays the wrong effect, or none.
	it('chimes on arriving and sparkles on posting', () => {
		const { sound, synths } = setup();
		sound.toggle();
		sound.arrived();
		sound.posted();
		expect(synths[0].chime).toHaveBeenCalledOnce();
		expect(synths[0].sparkle).toHaveBeenCalledOnce();
	});

	// Fails if a remembered "on" makes sound before a user gesture (browsers refuse it, and it
	// would startle).
	it('remembered on, waits for a gesture before it makes a sound', () => {
		const { sound, synths } = setup({ 'syokspace:sound': 'on' });
		expect(sound.on).toBe(true);
		sound.hum(0.5, false);
		sound.arrived();
		expect(synths).toHaveLength(0);
		sound.resume();
		expect(synths).toHaveLength(1);
		expect(synths[0].hum).toHaveBeenLastCalledWith(0.5, false);
		sound.resume();
		expect(synths).toHaveLength(1);
	});

	// Fails if turning off leaves the hum going, or effects still play, or is not remembered.
	it('turned off, hushes and plays nothing, and remembers', () => {
		const { sound, synths, storage } = setup();
		sound.toggle();
		sound.toggle();
		expect(synths[0].hush).toHaveBeenCalled();
		sound.arrived();
		sound.posted();
		sound.hum(1, false);
		expect(synths[0].chime).not.toHaveBeenCalled();
		expect(synths[0].sparkle).not.toHaveBeenCalled();
		expect(synths[0].hum).toHaveBeenCalledTimes(1);
		expect(storage.kept['syokspace:sound']).toBe('off');
	});

	// Fails if M does not silence the effects, or unmuting does not bring the hum back.
	it('falls silent while muted, and comes back', () => {
		const { sound, mute, synths } = setup();
		sound.toggle();
		sound.hum(0.6, false);
		mute.toggle();
		expect(synths[0].hush).toHaveBeenCalled();
		sound.arrived();
		sound.hum(0.8, false);
		expect(synths[0].chime).not.toHaveBeenCalled();
		mute.toggle();
		expect(synths[0].hum).toHaveBeenLastCalledWith(0.8, false);
	});

	// Fails if a muted page makes an audio context on a tap.
	it('muted, a tap makes no audio', () => {
		const { sound, synths } = setup({ 'syokspace:sound': 'on', 'syokspace:muted': 'on' });
		sound.resume();
		sound.toggle();
		sound.toggle();
		expect(synths).toHaveLength(0);
	});

	// Fails if the page keeps its audio context, or the mute, after it goes.
	it('lets go of the audio and the mute when put away', () => {
		const { sound, mute, synths } = setup();
		sound.toggle();
		sound.dispose();
		expect(synths[0].close).toHaveBeenCalled();
		mute.toggle();
		mute.toggle();
		expect(synths).toHaveLength(1);
		expect(synths[0].hum).toHaveBeenCalledTimes(1);
	});

	// Fails if Sound no longer fits what the sky session tells the effects.
	it('hears the sky', () => {
		const { sound, synths } = setup();
		const effects: SkyEffects = sound;
		sound.toggle();
		effects.hum(0.4, true);
		effects.arrived();
		expect(synths[0].hum).toHaveBeenLastCalledWith(0.4, true);
		expect(synths[0].chime).toHaveBeenCalledOnce();
	});

	// Fails if a browser without Web Audio breaks the page.
	it('stays quiet where there is no Web Audio', () => {
		const sound = new Sound({ storage: memoryStorage(), makeSynth: () => null });
		sound.toggle();
		sound.hum(1, true);
		sound.arrived();
		sound.posted();
		expect(sound.on).toBe(true);
	});
});
