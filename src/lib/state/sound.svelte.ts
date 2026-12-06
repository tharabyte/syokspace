// Sound effects (synthesised: audio/synth.ts): a soft engine hum that follows the thrust and
// boost (silent at rest), a chime when the autopilot arrives, a sparkle when a note is posted.
// Their own on/off, off at first and remembered on this device; Mute (M, in music.svelte.ts)
// silences them with the music. Browsers allow audio only after a tap or key, and no audio
// context is made before one: a remembered "on" waits for resume(), called from the next tap.
//
// Wiring: `sky.effects = sound` (SkySession feeds hum and arrived from the engine's events);
// the screens call `posted()` when a note is posted and `resume()` from the first tap.
import { webAudioSynth, type Synth } from '#lib/audio/synth.ts';
import { deviceStorage, type DeviceStorage } from './device.ts';
import type { Mute } from './music.svelte.ts';

const KEY = 'syokspace:sound';

export type SoundOptions = {
	storage?: DeviceStorage;
	/** the page's one Mute; none: never muted */
	mute?: Mute;
	/** makes the synth, from a gesture; null where there is no Web Audio */
	makeSynth?: () => Synth | null;
};

function browserSynth(): Synth | null {
	const AC =
		globalThis.AudioContext ??
		(globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!AC) return null;
	const ctx = new AC();
	const synth = webAudioSynth(ctx);
	// a hidden tab is not flying: the hum would go on at its last level
	const visible = () => {
		if (ctx.state === 'closed') return;
		void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
	};
	document.addEventListener('visibilitychange', visible);
	void ctx.resume().catch(() => {});
	return {
		...synth,
		close() {
			document.removeEventListener('visibilitychange', visible);
			synth.close();
		}
	};
}

export class Sound {
	on = $state(false);

	#store: DeviceStorage;
	#mute: Mute | null;
	#make: () => Synth | null;
	#synth: Synth | null = null;
	/** made once; a browser without Web Audio is not asked again */
	#made = false;
	#thrust = 0;
	#boost = false;
	#unlisten: () => void;

	constructor(options: SoundOptions = {}) {
		this.#store = options.storage ?? deviceStorage;
		this.#mute = options.mute ?? null;
		this.#make = options.makeSynth ?? browserSynth;
		this.on = this.#store.get(KEY) === 'on';
		this.#unlisten =
			this.#mute?.listen((muted) => (muted ? this.#synth?.hush() : this.resume())) ?? (() => {});
	}

	/** On or off, from a tap: on starts at once. */
	toggle(): void {
		this.on = !this.on;
		this.#store.set(KEY, this.on ? 'on' : 'off');
		if (this.on) this.resume();
		else this.#synth?.hush();
	}

	/** From a tap or key: makes the audio if sound is on and not muted, and picks up the hum. */
	resume(): void {
		if (!this.#audible()) return;
		if (!this.#made) {
			this.#made = true;
			this.#synth = this.#make();
		}
		this.#synth?.hum(this.#thrust, this.#boost);
	}

	/** The engine: how hard it pushes, 0..1, and boost. Kept for when sound starts. */
	hum(thrust: number, boost: boolean): void {
		this.#thrust = thrust;
		this.#boost = boost;
		if (this.#audible()) this.#synth?.hum(thrust, boost);
	}

	/** The autopilot arrived. */
	arrived(): void {
		if (this.#audible()) this.#synth?.chime();
	}

	/** A note was posted (the screens call this). */
	posted(): void {
		if (this.#audible()) this.#synth?.sparkle();
	}

	#audible(): boolean {
		return this.on && !this.#mute?.muted;
	}

	/** The page is going: silence, and let go of the audio. */
	dispose(): void {
		this.#unlisten();
		this.#synth?.hush();
		this.#synth?.close();
		this.#synth = null;
		this.#made = false;
	}
}
