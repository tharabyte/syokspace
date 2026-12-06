// The one sky session: owns the engine and keeps what the screens show in runes state.
// The engine is plain TypeScript; only reports cross into reactivity, never three.js objects.
import type { Engine, EngineOptions } from '#lib/engine/api.ts';
import { hudFlight, hudWhere, type FlightReport, type WhereReport } from './hud.ts';

export type Phase = 'loading' | 'failed' | 'welcome' | 'flying';

/** Builds the engine. Loaded on demand, in the browser, so three.js stays out of the server render. */
export type LoadEngine = (options: EngineOptions) => Promise<Engine>;

const loadEngine: LoadEngine = async (options) =>
	(await import('#lib/engine/api.ts')).createEngine(options);

export class SkySession {
	phase = $state<Phase>('loading');
	step = $state(0);
	progress = $state(0);
	throttle = $state(0);
	toast = $state<{ text: string } | undefined>();
	#where = $state<WhereReport>({ near: null, nearKey: null, lyFromSun: 0, region: '' });
	#flight = $state<FlightReport>({ mode: 'still', speedLyPerSec: 0, target: null });

	where = $derived(hudWhere(this.#where));
	flight = $derived(hudFlight(this.#flight, this.throttle));
	autopilot = $derived(this.#flight.mode === 'autopilot');

	#engine: Engine | null = null;
	#off: (() => void)[] = [];
	#options: EngineOptions;
	#load: LoadEngine;

	constructor(options: EngineOptions, load: LoadEngine = loadEngine) {
		this.#options = options;
		this.#load = load;
	}

	async start(): Promise<void> {
		this.dispose();
		this.phase = 'loading';
		this.step = 0;
		this.progress = 0;
		const engine = await this.#load(this.#options);
		this.#engine = engine;
		this.#off = [
			engine.on('progress', (e) => {
				this.step = e.step;
				this.progress = e.fraction;
			}),
			engine.on('ready', () => (this.phase = 'welcome')),
			engine.on('failed', () => (this.phase = 'failed')),
			engine.on('where', (e) => (this.#where = e)),
			engine.on('flight', (e) => (this.#flight = e))
		];
		await engine.start();
	}

	fly(): void {
		this.phase = 'flying';
	}

	setThrottle(value: number): void {
		this.throttle = Math.min(1, Math.max(0, value));
		this.#engine?.setThrottle(this.throttle);
	}

	steer(x: number, y: number): void {
		this.#engine?.steer(x, y);
	}

	stop(): void {
		this.throttle = 0;
		this.#engine?.stop();
	}

	somewhere(): void {
		this.#engine?.flyToSomewhere();
	}

	resize(): void {
		this.#engine?.resize();
	}

	dispose(): void {
		for (const off of this.#off) off();
		this.#off = [];
		this.#engine?.dispose();
		this.#engine = null;
		this.#where = { near: null, nearKey: null, lyFromSun: 0, region: '' };
		this.#flight = { mode: 'still', speedLyPerSec: 0, target: null };
	}
}
