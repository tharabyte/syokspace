// The engine's contract with the UI. One component (Sky.svelte) creates the engine on mount,
// listens to its events and sends it commands; nothing else touches it.
import { SkyEngine } from './SkyEngine.ts';
import type { PlaceKey } from './places.ts';

export type { PlaceKey } from './places.ts';
export { formatDistance } from './units.ts';

export type FlightMode = 'still' | 'cruise' | 'autopilot';

export type PlaceKind = 'star' | 'galaxy' | 'generated-star' | 'generated-galaxy';

/** What the sky knows about a place, for the screens. */
export interface PlaceInfo {
	key: PlaceKey;
	/** as labels show it */
	name: string;
	kind: PlaceKind;
	/** full name, e.g. 'Lyra', for real stars that have one */
	constellation: string | null;
	lyFromSun: number;
}

/** A dotted line between two places, drawn in the link colour. */
export interface LinkLine {
	from: PlaceKey;
	to: PlaceKey;
}

export interface EngineEvents {
	/** step 0..6, in the order of messages.loaderSteps; fraction 0..1 within the step */
	progress: { step: number; fraction: number };
	ready: undefined;
	failed: { message: string };
	/** at most 4 per second, and only when something changed */
	where: {
		/** the star you are beside (within about 0.8 ly), if any */
		near: string | null;
		nearKey: PlaceKey | null;
		lyFromSun: number;
		/** the galaxy or region you are in: "The solar system", "Milky Way", "Intergalactic space" */
		region: string;
		regionKey: PlaceKey | null;
	};
	/** on every change of mode or target, and at most 4 per second while moving */
	flight: {
		mode: FlightMode;
		speedLyPerSec: number;
		target: { key: PlaceKey; name: string; lyToGo: number } | null;
		/** 0..1 */
		throttle: number;
	};
	/** a place was picked in the sky (null: empty sky). Not sent for select() calls. */
	select: { key: PlaceKey | null; name: string | null };
	arrive: { key: PlaceKey; name: string };
}

export interface Engine {
	/** Loads the data (emitting progress), builds the scene, starts the frame loop, emits ready or failed. */
	start(): Promise<void>;
	on<K extends keyof EngineEvents>(event: K, fn: (e: EngineEvents[K]) => void): () => void;
	/** 0..1; takes the controls back from the autopilot */
	setThrottle(value: number): void;
	/** -1..1 each from a thumb stick: x turns right, y lifts the nose; (0, 0) releases */
	steer(x: number, y: number): void;
	stop(): void;
	flyTo(key: PlaceKey): void;
	/**
	 * Picks a place, flies there, and returns its key. Throws before ready. Given a non-empty
	 * list, picks at random among those the sky knows (each once), never the place you are at
	 * or the one the autopilot is flying to; with no list, or none of it usable, picks an
	 * interesting place from the named stars and galaxies.
	 */
	flyToSomewhere(candidates?: PlaceKey[]): PlaceKey;
	select(key: PlaceKey | null): void;
	placeName(key: PlaceKey): string | null;
	/** null for a key the sky does not know (or before the sky has loaded) */
	describe(key: PlaceKey): PlaceInfo | null;
	/** Light years from the ship, now, to a place; null for a key the sky does not know (or before it has loaded). */
	distanceTo(key: PlaceKey): number | null;
	/**
	 * Named real stars and galaxies whose name holds `query`, ignoring case and accents: names
	 * starting with it first, then names containing it; brighter (as seen from the Sun) first
	 * within each. At most `limit` (default 8); [] for a blank query or before the sky has loaded.
	 */
	findPlaces(query: string, limit?: number): PlaceInfo[];
	/**
	 * Draws dotted lines between places in the link colour, replacing the last set; [] clears.
	 * Unknown keys and lines from a place to itself are skipped. Lines given before the sky has
	 * loaded are drawn once it has.
	 */
	showLinks(lines: LinkLine[]): void;
	resize(): void;
	dispose(): void;
}

export interface EngineOptions {
	canvas: HTMLCanvasElement;
	/** the layer the engine puts star labels in; positioned over the canvas */
	labels: HTMLElement;
	/** where static/data is served, e.g. '/data' */
	dataBase: string;
	/** where static/models is served; defaults to the folder beside dataBase ('/models') */
	modelBase?: string;
	reducedMotion: boolean;
}

export function createEngine(options: EngineOptions): Engine {
	return new SkyEngine(options);
}
