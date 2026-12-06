// Music (You, Settings, and the Sound button): calm tracks bundled in
// static/audio, played quietly one after another. Off at first; the choice is
// remembered on this device. Browsers make no sound before a tap, so a
// remembered "on" waits for resume(), called from the next tap (Start flying).
// Mute (M) silences music and the sound effects together, without turning
// either off, and is remembered on this device too.
import { deviceStorage, type DeviceStorage } from './device.ts';

/** The tracks, as served from static/audio. */
export const MUSIC_TRACKS = [
	'/audio/contemplation.m4a',
	'/audio/drift.m4a',
	'/audio/lifewave.m4a',
	'/audio/somnium.m4a'
] as const;
/** Quiet, under the sky. */
export const MUSIC_VOLUME = 0.35;
/** Evens out how loud the tracks are (from the test build); the volume is MUSIC_VOLUME times this. */
export const MUSIC_GAIN: Record<(typeof MUSIC_TRACKS)[number], number> = {
	'/audio/contemplation.m4a': 1.8,
	'/audio/drift.m4a': 0.8,
	'/audio/lifewave.m4a': 0.85,
	'/audio/somnium.m4a': 0.55
};

/** Each track's title and author, as credited in docs/credits/music.md. */
export const MUSIC_CREDITS: Record<
	(typeof MUSIC_TRACKS)[number],
	{ title: string; author: string }
> = {
	'/audio/contemplation.m4a': { title: 'Contemplation', author: 'joth' },
	'/audio/drift.m4a': { title: 'Calm Ambient 1 (Synthwave 4k)', author: 'The Cynic Project' },
	'/audio/lifewave.m4a': { title: 'Calm Ambient 3 (Lifewave 2k)', author: 'The Cynic Project' },
	'/audio/somnium.m4a': { title: 'Somnium', author: 'Adiutorium' }
};

const KEY = 'syokspace:music';
const MUTE_KEY = 'syokspace:muted';

/**
 * Mute (M): silences music and sound effects together and is remembered on this device. Music
 * and Sound each take the one Mute and listen to it; unmuting is a key press or a tap, so they
 * may sound again at once.
 */
export class Mute {
	muted = $state(false);

	#store: DeviceStorage;
	#listeners: ((muted: boolean) => void)[] = [];

	constructor(options: { storage?: DeviceStorage } = {}) {
		this.#store = options.storage ?? deviceStorage;
		this.muted = this.#store.get(MUTE_KEY) === 'on';
	}

	/** From M or a tap: mutes, or unmutes. */
	toggle(): void {
		this.muted = !this.muted;
		this.#store.set(MUTE_KEY, this.muted ? 'on' : 'off');
		for (const fn of [...this.#listeners]) fn(this.muted);
	}

	/** Hears each change; returns a function that stops listening. */
	listen(fn: (muted: boolean) => void): () => void {
		this.#listeners.push(fn);
		return () => {
			const i = this.#listeners.indexOf(fn);
			if (i >= 0) this.#listeners.splice(i, 1);
		};
	}
}

/** The little of an audio element Music uses. */
export type Track = {
	src: string;
	volume: number;
	play: () => Promise<void>;
	pause: () => void;
	onEnded: (run: () => void) => void;
};

export type MusicOptions = {
	storage?: DeviceStorage;
	/** the page's one Mute; none: never muted */
	mute?: Mute;
	makeTrack?: (src: string) => Track;
	/** The order to play in; random by default. */
	shuffle?: (list: readonly string[]) => string[];
};

function audioTrack(src: string): Track {
	const audio = new Audio(src);
	audio.preload = 'auto';
	return {
		src,
		get volume() {
			return audio.volume;
		},
		set volume(v: number) {
			audio.volume = v;
		},
		play: () => audio.play(),
		pause: () => audio.pause(),
		onEnded: (run) => audio.addEventListener('ended', run)
	};
}

function randomOrder(list: readonly string[]): string[] {
	const out = [...list];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

export class Music {
	on = $state(false);

	#store: DeviceStorage;
	#make: (src: string) => Track;
	#order: string[];
	#at = $state(0);
	#track: Track | null = null;
	#playing = false;
	#mute: Mute | null;
	#unlisten: () => void;

	constructor(options: MusicOptions = {}) {
		this.#store = options.storage ?? deviceStorage;
		this.#make = options.makeTrack ?? audioTrack;
		this.#order = (options.shuffle ?? randomOrder)(MUSIC_TRACKS);
		this.on = this.#store.get(KEY) === 'on';
		this.#mute = options.mute ?? null;
		this.#unlisten =
			this.#mute?.listen((muted) => (muted ? this.#pause() : this.resume())) ?? (() => {});
	}

	/** The current track's title (the one playing, or next to play). */
	get title(): string {
		return this.#credit().title;
	}

	/** The current track's author. */
	get author(): string {
		return this.#credit().author;
	}

	#credit() {
		return MUSIC_CREDITS[this.#order[this.#at] as keyof typeof MUSIC_CREDITS];
	}

	/** Next track, from a tap: plays it at once if music is on (and not muted). */
	next(): void {
		this.#track?.pause();
		this.#track = null;
		this.#playing = false;
		this.#at = (this.#at + 1) % this.#order.length;
		this.resume();
	}

	/** On or off, from a tap: on starts playing at once. */
	toggle(): void {
		this.on = !this.on;
		this.#store.set(KEY, this.on ? 'on' : 'off');
		if (this.on) this.resume();
		else this.#pause();
	}

	/** From a tap: plays if music is on, not muted and not already playing. */
	resume(): void {
		if (!this.on || this.#playing || this.#mute?.muted) return;
		this.#track ??= this.#load(this.#order[this.#at]);
		this.#playing = true;
		const track = this.#track;
		track.play().catch(() => {
			// not allowed yet: stay on, silent, and try on the next tap
			if (this.#track === track) this.#playing = false;
		});
	}

	#load(src: string): Track {
		const track = this.#make(src);
		track.volume = Math.min(1, MUSIC_VOLUME * (MUSIC_GAIN[src as keyof typeof MUSIC_GAIN] ?? 1));
		track.onEnded(() => {
			if (this.#track !== track) return;
			this.#at = (this.#at + 1) % this.#order.length;
			this.#track = null;
			this.#playing = false;
			this.resume();
		});
		return track;
	}

	#pause(): void {
		this.#track?.pause();
		this.#playing = false;
	}

	/** The page is going: silence. */
	dispose(): void {
		this.#unlisten();
		this.#pause();
		this.#track = null;
	}
}
