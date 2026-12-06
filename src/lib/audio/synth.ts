// The sound effects, synthesised with Web Audio: no sound files to license or load. Ported from
// the test build (prototype/src/lib/audio.svelte.ts). No tones in the hum (two low tones beat
// into a buzz): only soft, deep rumble and air, filtered from noise. Works on any
// BaseAudioContext, so tests render it offline and measure it.

/** What the effects can do; Sound (state/sound.svelte.ts) decides when. */
export interface Synth {
	/** The engine hum: thrust 0..1 (0 is silence), boost a little louder and brighter. Glides. */
	hum(thrust: number, boost: boolean): void;
	/** Arrived somewhere: a soft rising major chord. */
	chime(): void;
	/** A note posted: four high, soft notes. */
	sparkle(): void;
	/** Silence now (turned off or muted): the hum fades out over a fraction of a second. */
	hush(): void;
	/** Lets go of the audio context. */
	close(): void;
}

/** The hum's loudness at full thrust, before boost. Soft, under the music. */
const HUM = 0.16;
/** Boost: this much louder and brighter. */
const BOOST = 1.3;
/** How quickly the hum follows the thrust, s (time constant). */
const GLIDE = 0.6;

export function webAudioSynth(ctx: BaseAudioContext): Synth {
	const master = ctx.createGain();
	master.gain.value = 0.9;
	const comp = ctx.createDynamicsCompressor();
	comp.threshold.value = -14;
	comp.ratio.value = 3;
	master.connect(comp).connect(ctx.destination);

	// two seconds of pink-ish noise, reused by the hum and the hits
	const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
	const d = noise.getChannelData(0);
	let b0 = 0;
	let b1 = 0;
	let b2 = 0;
	for (let i = 0; i < d.length; i++) {
		const w = Math.random() * 2 - 1;
		b0 = 0.997 * b0 + w * 0.029;
		b1 = 0.985 * b1 + w * 0.032;
		b2 = 0.95 * b2 + w * 0.048;
		d[i] = (b0 + b1 + b2 + w * 0.02) * 2.2;
	}

	const loop = () => {
		const n = ctx.createBufferSource();
		n.buffer = noise;
		n.loop = true;
		n.start(0, Math.random() * noise.duration);
		return n;
	};
	const filter = (type: BiquadFilterType, freq: number, q: number) => {
		const f = ctx.createBiquadFilter();
		f.type = type;
		f.frequency.value = freq;
		f.Q.value = q;
		return f;
	};

	// the rumble: deep noise, opened up with thrust
	const rumble = ctx.createGain();
	rumble.gain.value = 0;
	const rumbleLp = filter('lowpass', 90, 0.3);
	loop()
		.connect(rumbleLp)
		.connect(filter('lowpass', 400, 0.2))
		.connect(rumble)
		.connect(master);
	// air: a little band of higher noise that rises with it
	const air = ctx.createGain();
	air.gain.value = 0;
	const airBp = filter('bandpass', 250, 0.35);
	loop()
		.connect(airBp)
		.connect(filter('lowpass', 1800, 0.2))
		.connect(air)
		.connect(master);

	const tone = (start: number, freq: number, dur: number, peak: number, attack: number) => {
		const o = ctx.createOscillator();
		o.type = 'sine';
		o.frequency.setValueAtTime(freq, start);
		const g = ctx.createGain();
		g.gain.setValueAtTime(0.0001, start);
		g.gain.exponentialRampToValueAtTime(peak, start + attack);
		g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
		o.connect(g).connect(master);
		o.start(start);
		o.stop(start + dur + 0.05);
	};
	const hit = (start: number, dur: number, f0: number, f1: number, peak: number) => {
		const s = ctx.createBufferSource();
		s.buffer = noise;
		const f = filter('lowpass', f0, 0.8);
		f.frequency.setValueAtTime(f0, start);
		f.frequency.exponentialRampToValueAtTime(f1, start + dur);
		const g = ctx.createGain();
		g.gain.setValueAtTime(0.0001, start);
		g.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.02, dur * 0.2));
		g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
		s.connect(f).connect(g).connect(master);
		s.start(start, Math.random() * 0.8, dur + 0.05);
	};

	return {
		hum(thrust, boost) {
			const t = ctx.currentTime;
			const th = Math.min(1, Math.max(0, Number.isFinite(thrust) ? thrust : 0));
			const k = boost && th > 0 ? BOOST : 1;
			rumble.gain.setTargetAtTime(th * th * HUM * k, t, GLIDE);
			rumbleLp.frequency.setTargetAtTime(90 + th * 220 * k, t, GLIDE);
			air.gain.setTargetAtTime(th * th * 0.03 * k, t, GLIDE * 1.3);
			airBp.frequency.setTargetAtTime(250 + th * 600 * k, t, GLIDE * 1.3);
		},
		chime() {
			const t = ctx.currentTime;
			[523.25, 659.25, 783.99].forEach((f, i) => tone(t + i * 0.07, f, 2.2, 0.035, 0.02));
			hit(t, 1.1, 1200, 90, 0.08);
		},
		sparkle() {
			const t = ctx.currentTime;
			[1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(t + i * 0.06, f, 1.2, 0.02, 0.005));
		},
		hush() {
			const t = ctx.currentTime;
			rumble.gain.setTargetAtTime(0, t, 0.08);
			air.gain.setTargetAtTime(0, t, 0.08);
		},
		close() {
			if (ctx instanceof AudioContext) void ctx.close().catch(() => {});
		}
	};
}
