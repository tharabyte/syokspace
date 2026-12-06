import { describe, expect, it, vi } from 'vitest';
import { memoryStorage } from './device.ts';
import {
	MUSIC_CREDITS,
	MUSIC_GAIN,
	MUSIC_TRACKS,
	MUSIC_VOLUME,
	Music,
	Mute,
	type Track
} from './music.svelte.ts';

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

function setup(stored: string | null = null, refuse = false, mute?: Mute) {
	const made: ReturnType<typeof fakeTrack>[] = [];
	const kept = new Map<string, string>();
	if (stored !== null) kept.set('syokspace:music', stored);
	const music = new Music({
		storage: { get: (k) => kept.get(k) ?? null, set: (k, v) => void kept.set(k, v) },
		makeTrack: (src): Track => {
			const t = fakeTrack(src, refuse);
			made.push(t);
			return t;
		},
		shuffle: (list) => [...list],
		mute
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

describe('what is playing', () => {
	// Fails if a track's credit is missing or wrong (docs/credits/music.md is the source).
	it('names the title and author of each track, as credited', () => {
		expect(MUSIC_CREDITS).toEqual({
			'/audio/drift.m4a': { title: 'Calm Ambient 1 (Synthwave 4k)', author: 'The Cynic Project' },
			'/audio/contemplation.m4a': { title: 'Contemplation', author: 'joth' },
			'/audio/lifewave.m4a': { title: 'Calm Ambient 3 (Lifewave 2k)', author: 'The Cynic Project' },
			'/audio/somnium.m4a': { title: 'Somnium', author: 'Adiutorium' }
		});
	});

	// Fails if the title and author do not follow the track that plays (or would play next).
	it('names the current track, and follows it on', () => {
		const { music, made } = setup();
		expect(music.title).toBe('Contemplation');
		expect(music.author).toBe('joth');
		music.toggle();
		made[0].ended?.();
		expect(music.title).toBe('Calm Ambient 1 (Synthwave 4k)');
		expect(music.author).toBe('The Cynic Project');
	});

	// Fails if Next does not stop this track and play the next one, or does not wrap round.
	it('next() plays the next track at once', () => {
		const { music, made } = setup();
		music.toggle();
		music.next();
		expect(made[0].pause).toHaveBeenCalled();
		expect(made[1].src).toBe(MUSIC_TRACKS[1]);
		expect(made[1].play).toHaveBeenCalledOnce();
		expect(music.title).toBe(MUSIC_CREDITS[MUSIC_TRACKS[1]].title);
		// the old track ending late changes nothing
		made[0].ended?.();
		expect(made).toHaveLength(2);
		for (let i = 0; i < MUSIC_TRACKS.length - 1; i++) music.next();
		expect(made.at(-1)?.src).toBe(MUSIC_TRACKS[0]);
	});

	// Fails if Next makes a sound while music is off.
	it('next() while off only moves on, silently', () => {
		const { music, made } = setup();
		music.next();
		expect(made).toHaveLength(0);
		expect(music.title).toBe(MUSIC_CREDITS[MUSIC_TRACKS[1]].title);
	});
});

describe('Mute', () => {
	// Fails if the mute starts on, or is not remembered on this device.
	it('starts off, and remembers when turned on', () => {
		const store = memoryStorage();
		const mute = new Mute({ storage: store });
		expect(mute.muted).toBe(false);
		mute.toggle();
		expect(mute.muted).toBe(true);
		expect(store.kept['syokspace:muted']).toBe('on');
		expect(new Mute({ storage: store }).muted).toBe(true);
		mute.toggle();
		expect(store.kept['syokspace:muted']).toBe('off');
	});

	// Fails if M does not silence music that is playing, or unmuting does not bring it back.
	it('silences the music and brings it back, without turning it off', () => {
		const mute = new Mute({ storage: memoryStorage() });
		const { music, made } = setup(null, false, mute);
		music.toggle();
		mute.toggle();
		expect(made[0].pause).toHaveBeenCalled();
		expect(music.on).toBe(true);
		mute.toggle();
		expect(made).toHaveLength(1);
		expect(made[0].play).toHaveBeenCalledTimes(2);
	});

	// Fails if muted music plays when turned on, on a tap, or on Next.
	it('keeps the music silent while muted', () => {
		const mute = new Mute({ storage: memoryStorage({ 'syokspace:muted': 'on' }) });
		const { music, made } = setup('on', false, mute);
		music.resume();
		music.next();
		music.toggle();
		music.toggle();
		expect(made.every((t) => t.play.mock.calls.length === 0)).toBe(true);
	});

	// Fails if a music player that has gone still listens to the mute.
	it('lets go of the mute when put away', () => {
		const mute = new Mute({ storage: memoryStorage() });
		const { music, made } = setup('on', false, mute);
		music.dispose();
		mute.toggle();
		mute.toggle();
		expect(made).toHaveLength(0);
	});
});
