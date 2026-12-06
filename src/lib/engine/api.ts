// The engine's contract with the UI. One component (Sky.svelte) creates the engine on mount,
// listens to its events and sends it commands; nothing else touches it.
import { SkyEngine } from './SkyEngine.ts';
import type { PlaceKey } from './places.ts';

export type { PlaceKey } from './places.ts';
export { formatDistance } from './units.ts';

export type FlightMode = 'still' | 'cruise' | 'autopilot';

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
	/** Picks an interesting place, flies there, and returns its key. Throws before ready. */
	flyToSomewhere(): PlaceKey;
	select(key: PlaceKey | null): void;
	placeName(key: PlaceKey): string | null;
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
