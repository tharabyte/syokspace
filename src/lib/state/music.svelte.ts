// Music (You, Settings, and the Sound button): calm tracks bundled in
// static/audio, played quietly one after another. Off at first; the choice is
// remembered on this device. Browsers make no sound before a tap, so a
// remembered "on" waits for resume(), called from the next tap (Start flying).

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

const KEY = 'syokspace:music';

/** The little of an audio element Music uses. */
export type Track = {
	src: string;
	volume: number;
	play: () => Promise<void>;
	pause: () => void;
	onEnded: (run: () => void) => void;
};

export type MusicOptions = {
	storage?: { get: (key: string) => string | null; set: (key: string, value: string) => void };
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

const localStore = {
	get: (key: string) => {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	},
	set: (key: string, value: string) => {
		try {
			localStorage.setItem(key, value);
		} catch {
			// private browsing may refuse; the choice then lasts this visit
		}
	}
};

export class Music {
	on = $state(false);

	#store: NonNullable<MusicOptions['storage']>;
	#make: (src: string) => Track;
	#order: string[];
	#at = 0;
	#track: Track | null = null;
	#playing = false;

	constructor(options: MusicOptions = {}) {
		this.#store = options.storage ?? localStore;
		this.#make = options.makeTrack ?? audioTrack;
		this.#order = (options.shuffle ?? randomOrder)(MUSIC_TRACKS);
		this.on = this.#store.get(KEY) === 'on';
	}

	/** On or off, from a tap: on starts playing at once. */
	toggle(): void {
		this.on = !this.on;
		this.#store.set(KEY, this.on ? 'on' : 'off');
		if (this.on) this.resume();
		else this.#pause();
	}

	/** From a tap: plays if music is on and not already playing. */
	resume(): void {
		if (!this.on || this.#playing) return;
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
		this.#pause();
		this.#track = null;
	}
}
