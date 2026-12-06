import { describe, expect, it, vi } from 'vitest';
import { MUSIC_GAIN, MUSIC_TRACKS, MUSIC_VOLUME, Music } from './music.svelte.ts';

function fakeTrack(src: string, refuse = false) {
	const track = {
		src,
		volume: 1,
		playing: false,
		ended: undefined as (() => void) | undefined,
		play: vi.fn(() => {
			if (refuse) return Promise.reject(new Error('NotAllowedError'));
			track.playing = true;
			return Promise.resolve();
		}),
		pause: vi.fn(() => {
			track.playing = false;
		}),
		onEnded(run: () => void) {
			track.ended = run;
		}
	};
	return track;
}

function setup(stored: string | null = null, refuse = false) {
	const made: ReturnType<typeof fakeTrack>[] = [];
	const kept = new Map<string, string>();
	if (stored !== null) kept.set('syokspace:music', stored);
	const music = new Music({
		storage: { get: (k) => kept.get(k) ?? null, set: (k, v) => void kept.set(k, v) },
		makeTrack: (src) => {
			const t = fakeTrack(src, refuse);
			made.push(t);
			return t;
		},
		shuffle: (list) => [...list]
	});
	return { music, made, kept };
}

describe('Music', () => {
	it('starts off, and plays nothing until asked', () => {
		const { music, made } = setup();
		expect(music.on).toBe(false);
		music.resume();
		expect(made).toHaveLength(0);
	});

	it('plays quietly when turned on, and remembers it', () => {
		const { music, made, kept } = setup();
		music.toggle();
		expect(music.on).toBe(true);
		expect(made[0].src).toBe(MUSIC_TRACKS[0]);
		expect(made[0].volume).toBeCloseTo(MUSIC_VOLUME * MUSIC_GAIN[MUSIC_TRACKS[0]]);
		expect(made[0].play).toHaveBeenCalledOnce();
		expect(kept.get('syokspace:music')).toBe('on');
	});

	it('goes on to the next track, and round again after the last', () => {
		const { music, made } = setup();
		music.toggle();
		for (let i = 0; i < MUSIC_TRACKS.length; i++) made[i].ended?.();
		expect(made.map((t) => t.src)).toEqual([...MUSIC_TRACKS, MUSIC_TRACKS[0]]);
	});

	it('evens out how loud the tracks are, never past full', () => {
		const { music, made } = setup();
		music.toggle();
		for (let i = 0; i < MUSIC_TRACKS.length - 1; i++) made[i].ended?.();
		const volumes = made.map((t) => t.volume);
		expect(volumes).toEqual(MUSIC_TRACKS.map((src) => Math.min(1, MUSIC_VOLUME * MUSIC_GAIN[src])));
		expect(new Set(volumes).size).toBeGreaterThan(1);
	});

	it('stops when turned off, and remembers that too', () => {
		const { music, made, kept } = setup();
		music.toggle();
		music.toggle();
		expect(music.on).toBe(false);
		expect(made[0].pause).toHaveBeenCalled();
		expect(kept.get('syokspace:music')).toBe('off');
	});

	it('comes back on from last visit, but waits for a tap to make a sound', () => {
		const { music, made } = setup('on');
		expect(music.on).toBe(true);
		expect(made).toHaveLength(0);
		music.resume();
		expect(made[0].play).toHaveBeenCalledOnce();
		music.resume();
		expect(made).toHaveLength(1);
	});

	it('stays on, silent, when the browser will not play yet, and tries again on the next tap', async () => {
		const { music, made } = setup('on', true);
		music.resume();
		await Promise.resolve();
		expect(music.on).toBe(true);
		music.resume();
		expect(made.length).toBeGreaterThanOrEqual(1);
		expect(made.at(-1)?.play).toHaveBeenCalled();
		expect(made[0].play.mock.calls.length + (made[1]?.play.mock.calls.length ?? 0)).toBe(2);
	});

	it('falls quiet when put away', () => {
		const { music, made } = setup();
		music.toggle();
		music.dispose();
		expect(made[0].pause).toHaveBeenCalled();
	});
});
