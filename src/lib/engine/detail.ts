// Detail that follows frame time: when frames run slow for a while the engine draws fewer
// pixels, a step at a time; when they are quick again for longer, it steps back up. Pure, so
// it runs in tests; the engine feeds it each frame's length and applies the scale it returns.

/** Pixel ratio scales, full detail first. */
export const DETAIL_SCALES = [1, 0.8, 0.65, 0.5] as const;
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
	private step = 0;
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

	get scale(): number {
		return DETAIL_SCALES[this.step];
	}

	/** One frame of `ms`. Returns the new scale when it changes, else null. */
	frame(ms: number): number | null {
		if (!(ms > 0) || ms > GAP_MS) return null;
		this.frameMs += (ms - this.frameMs) * SMOOTH;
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
