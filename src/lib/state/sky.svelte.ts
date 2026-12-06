// The one sky session: owns the engine and keeps what the screens show in runes state.
// The engine is plain TypeScript; only reports cross into reactivity, never three.js objects.
import type { Engine, EngineOptions, PlaceInfo, ShipMark, StationMark } from '#lib/engine/api.ts';
import { hudFlight, hudWhere, type FlightReport, type WhereReport } from './hud.ts';

export type Phase = 'loading' | 'failed' | 'welcome' | 'flying';

/** Most places kept in `passed`. */
export const PASSED_MAX = 20;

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
	/** the place picked in the sky or by select(); null when nothing is */
	selected = $state<{ key: string; name: string } | null>(null);
	/** places passed this visit, newest first, each once, at most PASSED_MAX */
	passed = $state<string[]>([]);
	/** the user id of the traveller whose ship you follow; null when none */
	following = $state<string | null>(null);
	#where = $state<WhereReport>({ near: null, nearKey: null, lyFromSun: 0, region: '' });
	#flight = $state<FlightReport>({ mode: 'still', speedLyPerSec: 0, target: null });

	where = $derived(hudWhere(this.#where));
	flight = $derived(hudFlight(this.#flight, this.throttle));
	/** flying itself to a place; following steers too, but is not this */
	autopilot = $derived(this.#flight.mode === 'autopilot' && !this.#flight.following);
	/** the key of the place you are beside, if any */
	nearKey = $derived(this.#where.nearKey);

	#engine: Engine | null = null;
	#off: (() => void)[] = [];
	#options: EngineOptions;
	#load: LoadEngine;
	/** the last ships given, kept for an engine that is still loading */
	#ships: ShipMark[] = [];
	/** the last stations given, kept for an engine that is still loading */
	#stations: StationMark[] = [];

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
		engine.showShips(this.#ships);
		engine.showStations(this.#stations);
		this.#off = [
			engine.on('progress', (e) => {
				this.step = e.step;
				this.progress = e.fraction;
			}),
			engine.on('ready', () => (this.phase = 'welcome')),
			engine.on('failed', () => (this.phase = 'failed')),
			engine.on('where', (e) => {
				if (e.nearKey && e.nearKey !== this.#where.nearKey) this.#pass(e.nearKey);
				this.#where = e;
			}),
			engine.on('flight', (e) => {
				this.#flight = e;
				const following = e.following?.id ?? null;
				// following takes the throttle and hands it back at 0: show what the engine has
				if (following !== this.following) this.throttle = e.throttle;
				this.following = following;
			}),
			engine.on('select', (e) => {
				this.selected = e.key ? { key: e.key, name: e.name ?? this.#name(e.key) } : null;
			}),
			engine.on('arrive', (e) => this.#pass(e.key))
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

	/**
	 * Take me somewhere: flies to a place picked from `candidates` (those the sky knows, not
	 * where you are or already going) or, with none, an interesting place. Returns its key, or
	 * null while the sky has not loaded.
	 */
	somewhere(candidates?: string[]): string | null {
		if (!this.#engine || (this.phase !== 'welcome' && this.phase !== 'flying')) return null;
		return this.#engine.flyToSomewhere(candidates);
	}

	resize(): void {
		this.#engine?.resize();
	}

	/** Selects a place in the sky (null clears). The engine does not report this back, so it is kept here. */
	select(key: string | null): void {
		this.#engine?.select(key);
		const info = key ? this.describe(key) : null;
		this.selected = info ? { key: info.key, name: info.name } : null;
	}

	flyTo(key: string): void {
		this.#engine?.flyTo(key);
	}

	describe(key: string): PlaceInfo | null {
		return this.#engine?.describe(key) ?? null;
	}

	/** Light years from the ship to a place, as it is now; null for an unknown key or before the sky has loaded. */
	distanceTo(key: string): number | null {
		return this.#engine?.distanceTo(key) ?? null;
	}

	findPlaces(query: string, limit?: number): PlaceInfo[] {
		return this.#engine?.findPlaces(query, limit) ?? [];
	}

	showLinks(lines: { from: string; to: string }[]): void {
		this.#engine?.showLinks(lines);
	}

	/** Other travellers' ships, replacing the last set (see Engine.showShips). */
	showShips(ships: ShipMark[]): void {
		this.#ships = ships;
		this.#engine?.showShips(ships);
	}

	/** The stations a person may see, replacing the last set; [] clears (see Engine.showStations). */
	showStations(stations: StationMark[]): void {
		this.#stations = stations;
		this.#engine?.showStations(stations);
	}

	/** Follows a traveller's ship; null lets go. */
	follow(id: string | null): void {
		this.#engine?.follow(id);
	}

	/** Your ship's position and velocity, to tell others; null before the sky has loaded. */
	shipState(): { p: [number, number, number]; v: [number, number, number] } | null {
		return this.#engine?.shipState() ?? null;
	}

	#name(key: string): string {
		return this.describe(key)?.name ?? key;
	}

	#pass(key: string): void {
		if (this.passed[0] === key) return;
		this.passed = [key, ...this.passed.filter((k) => k !== key)].slice(0, PASSED_MAX);
	}

	dispose(): void {
		for (const off of this.#off) off();
		this.#off = [];
		this.#engine?.dispose();
		this.#engine = null;
		this.#where = { near: null, nearKey: null, lyFromSun: 0, region: '' };
		this.#flight = { mode: 'still', speedLyPerSec: 0, target: null };
		this.selected = null;
		this.passed = [];
		this.following = null;
	}
}
