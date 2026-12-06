// Detail that follows frame time: when frames run slow for a while the engine draws fewer
// pixels, a step at a time; when they are quick again for longer, it steps back up. Pure, so
// it runs in tests; the engine feeds it each frame's length and applies the scale it returns.
// A setting overrides it (Low, High), and a renderer that draws on the CPU (no GPU: CI runners,
// some devices) starts at the lowest step with its frames capped, so the page stays usable.

/** Auto follows frame time; Low pins the lowest step; High pins full detail. */
export type DetailMode = 'auto' | 'low' | 'high';
export const DETAIL_MODES: readonly DetailMode[] = ['auto', 'low', 'high'];

/** Pixel ratio scales, full detail first. */
export const DETAIL_SCALES = [1, 0.8, 0.65, 0.5] as const;
/**
 * Most frames a second on a software renderer (Auto and Low). A CPU renderer spends tens of
 * milliseconds a frame on the same cores the page runs on; at 20 a second, two display frames
 * in three are left for taps, typing and layout, and flight still looks like motion.
 */
export const SOFTWARE_FPS = 20;
/** A frame due this much early still draws, so display-frame jitter does not halve the rate, ms. */
const PACE_SLACK_MS = 4;

/** Renderer names (WebGL UNMASKED_RENDERER) that draw on the CPU, not a GPU. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i;

/** Whether a WebGL renderer name is a software (CPU) renderer. */
export function isSoftwareRenderer(name: string | null | undefined): boolean {
	return !!name && SOFTWARE.test(name);
}

/** Frames slower than this (ms, about 45 a second) count as slow. */
const SLOW_MS = 1000 / 45;
/** Frames quicker than this (ms, about 58 a second) count as quick. */
const QUICK_MS = 1000 / 58;
/** Slow this long (ms) before a step down. */
const DOWN_AFTER_MS = 2000;
/** Quick this long (ms) before a step up: slower, so it does not see-saw. */
const UP_AFTER_MS = 6000;
/** Longer frames are a tab coming back or a pause, not the drawing: ignored. */
const GAP_MS = 250;
/** How much each frame moves the smoothed frame time. */
const SMOOTH = 0.1;

/** After a step down, how long to wait before judging whether it helped (ms). */
const JUDGE_MS = 2000;
/** A step down helped if frames got at least this much quicker. */
const HELPED = 0.9;
/** How long a step up stays on trial: slow again within it, and that step is too much (ms). */
const TRIAL_MS = 10_000;

export class Detail {
	/** smoothed frame time, ms */
	frameMs = 1000 / 60;
	/** the renderer draws on the CPU */
	readonly software: boolean;
	private current: DetailMode = 'auto';
	private step = 0;
	/** when the last frame was drawn, for the cap; -1 before the first */
	private drawnAt = -1;
	private slowFor = 0;
	private quickFor = 0;
	/** lowest and highest steps still allowed this visit */
	private lowest: number = DETAIL_SCALES.length - 1;
	private highest = 0;
	/** frame time before the last step down, and how long since it */
	private before = 0;
	private judging = -1;
	/** the step before the last step up, while that step up is on trial */
	private trial = -1;
	private trialFor = 0;

	constructor(options: { software?: boolean } = {}) {
		this.software = options.software ?? false;
		if (this.software) this.step = this.lowest;
	}

	get scale(): number {
		return DETAIL_SCALES[this.step];
	}

	get mode(): DetailMode {
		return this.current;
	}

	/** The most frames a second to draw: SOFTWARE_FPS on a software renderer unless High; null for no cap. */
	get fpsCap(): number | null {
		return this.software && this.current !== 'high' ? SOFTWARE_FPS : null;
	}

	/**
	 * Auto, Low or High. Returns the new scale when it changes, else null. Auto starts the
	 * governor afresh from the step it is at.
	 */
	setMode(mode: DetailMode): number | null {
		if (mode === this.current) return null;
		this.current = mode;
		const was = this.step;
		if (mode === 'low') this.step = DETAIL_SCALES.length - 1;
		else if (mode === 'high') this.step = 0;
		this.slowFor = 0;
		this.quickFor = 0;
		this.lowest = DETAIL_SCALES.length - 1;
		this.highest = 0;
		this.judging = -1;
		this.trial = -1;
		return this.step === was ? null : this.scale;
	}

	/**
	 * Whether to draw on the display frame at `now` (ms): always, unless frames are capped
	 * (fpsCap) and the last was drawn too recently. A frame that is due counts as drawn.
	 */
	due(now: number): boolean {
		const fps = this.fpsCap;
		if (fps === null) return true;
		if (this.drawnAt >= 0 && now - this.drawnAt < 1000 / fps - PACE_SLACK_MS) return false;
		this.drawnAt = now;
		return true;
	}

	/** One frame of `ms`. Returns the new scale when it changes, else null. */
	frame(ms: number): number | null {
		if (!(ms > 0) || ms > GAP_MS) return null;
		this.frameMs += (ms - this.frameMs) * SMOOTH;
		if (this.current !== 'auto') return null;
		this.slowFor = this.frameMs > SLOW_MS ? this.slowFor + ms : 0;
		this.quickFor = this.frameMs < QUICK_MS ? this.quickFor + ms : 0;

		if (this.trial >= 0 && (this.trialFor += ms) > TRIAL_MS) this.trial = -1;
		if (this.judging >= 0) {
			this.judging += ms;
			if (this.judging < JUDGE_MS) return null;
			this.judging = -1;
			// fewer pixels, no quicker: the frames are capped elsewhere, so give the pixels back
			if (this.frameMs > this.before * HELPED) {
				this.lowest = this.step - 1;
				return this.move(-1);
			}
		}
		if (this.slowFor >= DOWN_AFTER_MS && this.step < this.lowest) {
			// a step up that made frames slow again: that step is too much, for good
			if (this.trial >= 0) this.highest = this.step + 1;
			this.before = this.frameMs;
			this.judging = 0;
			return this.move(1);
		}
		if (this.quickFor >= UP_AFTER_MS && this.step > this.highest) {
			const scale = this.move(-1);
			this.trial = this.step + 1;
			this.trialFor = 0;
			return scale;
		}
		return null;
	}

	private move(by: 1 | -1): number {
		this.step += by;
		this.slowFor = 0;
		this.quickFor = 0;
		if (by === 1) this.trial = -1;
		return this.scale;
	}
}
