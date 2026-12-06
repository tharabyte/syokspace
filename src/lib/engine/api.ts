// The engine's contract with the UI. One component (Sky.svelte) creates the engine on mount,
// listens to its events and sends it commands; nothing else touches it.
import type { DetailMode } from './detail.ts';
import { SkyEngine } from './SkyEngine.ts';
import type { PlaceKey } from './places.ts';
import type { ShipMark } from './ships.ts';
import type { StationMark } from './stations.ts';

export type { DetailMode } from './detail.ts';
export type { PlaceKey } from './places.ts';
export type { ShipMark } from './ships.ts';
export type { StationMark, StationModelName } from './stations.ts';
export { formatDistance } from './units.ts';

export type FlightMode = 'still' | 'cruise' | 'autopilot';

export type PlaceKind = 'star' | 'galaxy' | 'generated-star' | 'generated-galaxy' | 'station';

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
		/**
		 * the star you are beside (within about 0.8 ly), if any; a station instead when you are
		 * within that reach of it and nearer it than any star
		 */
		near: string | null;
		nearKey: PlaceKey | null;
		lyFromSun: number;
		/** the galaxy or region you are in: "The solar system", "Milky Way", "Intergalactic space" */
		region: string;
		regionKey: PlaceKey | null;
		/** another traveller's ship is within about 33 ly */
		othersNear: boolean;
	};
	/** on every change of mode or target, and at most 4 per second while moving */
	flight: {
		mode: FlightMode;
		speedLyPerSec: number;
		target: { key: PlaceKey; name: string; lyToGo: number } | null;
		/** 0..1 */
		throttle: number;
		/** how hard the engines push, 0..1: the throttle in your hands, the autopilot's push otherwise; 0 at rest */
		thrust: number;
		/** Shift held: four times the cruise speed */
		boost: boolean;
		/** the traveller whose ship you follow (tap their tag, or follow()); null when none */
		following: { id: string } | null;
	};
	/** a place was picked in the sky (null: empty sky). Not sent for select() calls. */
	select: { key: PlaceKey | null; name: string | null };
	arrive: { key: PlaceKey; name: string };
	/**
	 * Once the renderer is made, then whenever the scale or the setting changes: the sky is
	 * drawn at `scale` of full detail. `software`: the renderer draws on the CPU (no GPU), so
	 * Auto started at the lowest step and frames are capped (see detail.ts).
	 */
	detail: { scale: number; frameMs: number; mode: DetailMode; software: boolean };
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
	/** Sets the autopilot for a place (the one open in a panel, say); unknown keys are ignored. */
	flyTo(key: PlaceKey): void;
	/** Sets the autopilot for the Sun; nothing before the sky has loaded. */
	flyHome(): void;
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
	 * within each. Then stations given to showStations, the same way, in the order given. At most
	 * `limit` (default 8); [] for a blank query or before the sky has loaded.
	 */
	findPlaces(query: string, limit?: number): PlaceInfo[];
	/**
	 * Draws dotted lines between places in the link colour, replacing the last set; [] clears.
	 * Unknown keys and lines from a place to itself are skipped. Lines given before the sky has
	 * loaded are drawn once it has.
	 */
	showLinks(lines: LinkLine[]): void;
	/**
	 * Other travellers' ships, replacing the last set; [] clears. Each is carried on from where
	 * it was last heard at its speed, and tagged in the sky (the closest few). Tapping a tag
	 * follows that ship.
	 */
	showShips(ships: ShipMark[]): void;
	/**
	 * The stations a person may see, replacing the last set; [] clears. Given before the sky has
	 * loaded, they are placed once it has. Each sits beside its star or galaxy at an offset that
	 * depends only on its id, drawn as its model when near and labelled within reach; tapping
	 * either selects it. A station whose `beside` the sky does not know is skipped. Its key,
	 * `st:<id>`, then works in every command that takes a PlaceKey.
	 */
	showStations(stations: StationMark[]): void;
	/**
	 * Follows a ship given to showShips: the autopilot chases it, then you ride along. Steering,
	 * the throttle, stop() and flyTo() let go, as does null, or the ship going.
	 */
	follow(id: string | null): void;
	/** Your ship: position (pc from the Sun) and velocity (pc/s); null before ready. */
	shipState(): { p: [number, number, number]; v: [number, number, number] } | null;
	/**
	 * Auto (follows frame time), Low (the lowest step) or High (full detail, the device's pixel
	 * ratio up to 2). May be given before start; kept until changed. Reported by `detail`.
	 */
	setDetail(mode: DetailMode): void;
	detailMode(): DetailMode;
	/** Whether the renderer draws on the CPU (no GPU); null until the renderer is made. */
	softwareRenderer(): boolean | null;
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
