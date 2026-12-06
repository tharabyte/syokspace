// Other travellers: who is flying (Appwrite presence), handed to the sky as ships, and your
// own ship told to them. Positions never enter runes state: they go straight to the sky; only
// the user ids of those flying are kept here, for the Follow ship button.
import type { Flyer, ShipState } from '#lib/data/presence.ts';
import type { ProfileRow } from '#lib/data/types.ts';
import type { ShipMark } from '#lib/engine/api.ts';
import { messages } from '#lib/i18n/messages.ts';

/** How often your ship is told while it moves (ms). */
export const PUBLISH_MS = 2_000;
/** How often it is told while it holds still (ms). */
export const STILL_EVERY_MS = 15_000;
/** A ship not heard of for this long is dropped (ms); matches the engine's SHIP_STALE_MS. */
const STALE_MS = 45_000;
/** The colour for someone whose profile cannot be read. */
const NO_HUE = 40;
/** After names could not be read, wait this long before asking again (ms). */
const RETRY_MS = 30_000;

export type TravellersDeps = {
	listFlying: () => Promise<Flyer[]>;
	watchFlying: (onFlyer: (flyer: Flyer) => void, onGone: (userId: string) => void) => () => void;
	fly: (userId: string, state: ShipState) => Promise<void>;
	land: (userId: string) => Promise<void>;
	getProfiles: (ids: readonly string[]) => Promise<Map<string, ProfileRow>>;
};

async function loadDeps(): Promise<TravellersDeps> {
	const [presence, profiles] = await Promise.all([
		import('#lib/data/presence.ts'),
		import('#lib/data/profiles.ts')
	]);
	return {
		listFlying: presence.listFlying,
		watchFlying: (onFlyer, onGone) => presence.watchFlying(onFlyer, onGone),
		fly: presence.fly,
		land: presence.land,
		getProfiles: profiles.getProfiles
	};
}

export type TravellersOptions = {
	deps?: TravellersDeps;
	/** Your user id, or null for a guest (who neither sees nor shows ships). */
	me: () => string | null;
	sky: {
		showShips: (ships: ShipMark[]) => void;
		shipState: () => ShipState | null;
	};
	now?: () => number;
	/** Runs `fn` every `ms`; returns a stop. */
	every?: (fn: () => void, ms: number) => () => void;
	/** Whether the page is on screen: a hidden tab draws no frames, so its ship holds still. */
	visible?: () => boolean;
};

const everyInterval = (fn: () => void, ms: number) => {
	const id = setInterval(fn, ms);
	return () => clearInterval(id);
};

type Seen = { p: ShipState['p']; v: ShipState['v']; at: number };

export class Travellers {
	/** The user ids of others flying now, in the order first heard. */
	flying = $state<string[]>([]);

	#deps: TravellersDeps | null;
	#me: () => string | null;
	#sky: TravellersOptions['sky'];
	#now: () => number;
	#every: NonNullable<TravellersOptions['every']>;
	#visible: () => boolean;
	/** ids heard live since start(), and those that landed: the first list does not undo them */
	#live: string[] = [];

	#seen: Record<string, Seen> = {};
	#names: Record<string, { name: string; hue: number }> = {};
	/** ids waiting for the next read of names, and those being read */
	#queued: string[] = [];
	#reading: string[] = [];
	#retryAt = 0;
	#stops: (() => void)[] = [];
	/** which start() is current; answers from an earlier one are dropped */
	#era = 0;
	/** who was told to the others, to land on stop() */
	#told: string | null = null;
	#sent: { at: number; moving: boolean } | null = null;

	constructor(options: TravellersOptions) {
		this.#deps = options.deps ?? null;
		this.#me = options.me;
		this.#sky = options.sky;
		this.#now = options.now ?? Date.now;
		this.#every = options.every ?? everyInterval;
		this.#visible =
			options.visible ??
			(() => typeof document === 'undefined' || document.visibilityState === 'visible');
	}

	isFlying(userId: string): boolean {
		return this.flying.includes(userId);
	}

	/** Starts seeing others and showing yourself, if signed in. Calling it again restarts. */
	start(): void {
		this.#halt();
		const me = this.#me();
		if (!me) return;
		const era = ++this.#era;
		const go = (deps: TravellersDeps) => {
			if (era !== this.#era) return;
			this.#deps = deps;
			this.#stops.push(
				deps.watchFlying(
					(f) => {
						this.#hearLive(f.userId);
						this.#heard(f);
					},
					(id) => {
						this.#hearLive(id);
						this.#gone(id);
					}
				),
				this.#every(() => this.#tick(me), PUBLISH_MS)
			);
			deps
				.listFlying()
				.then((list) => {
					if (era !== this.#era) return;
					for (const f of list) if (!this.#live.includes(f.userId)) this.#heard(f, false);
					this.#push();
				})
				.catch(() => undefined); // live updates still fill the sky
		};
		if (this.#deps) go(this.#deps);
		else loadDeps().then(go, () => undefined);
	}

	/** Stops, takes your ship out of the sky and clears it (signing out, leaving). */
	async stop(): Promise<void> {
		this.#halt();
		const told = this.#told;
		this.#told = null;
		if (told && this.#deps) await this.#deps.land(told).catch(() => undefined);
	}

	#halt() {
		this.#era++;
		for (const stop of this.#stops) stop();
		this.#stops = [];
		this.#seen = {};
		this.#live = [];
		this.#queued = [];
		this.#reading = [];
		this.#sent = null;
		this.flying = [];
		this.#sky.showShips([]);
	}

	#hearLive(id: string) {
		if (!this.#live.includes(id)) this.#live.push(id);
	}

	#heard(f: Flyer, push = true) {
		if (f.userId === this.#me()) return;
		this.#seen[f.userId] = { p: f.p, v: f.v, at: this.#now() };
		if (!(f.userId in this.#names)) this.#ask(f.userId);
		if (push) this.#push();
	}

	#gone(id: string) {
		if (!(id in this.#seen)) return;
		delete this.#seen[id];
		this.#push();
	}

	/** Reads the names of those not yet known, those heard meanwhile in the next read. */
	#ask(id: string) {
		if (this.#queued.includes(id) || this.#reading.includes(id)) return;
		if (this.#now() < this.#retryAt) return;
		this.#queued.push(id);
		this.#read();
	}

	#read() {
		const deps = this.#deps;
		if (!deps || this.#reading.length || !this.#queued.length) return;
		const era = this.#era;
		const ids = (this.#reading = this.#queued);
		this.#queued = [];
		deps
			.getProfiles(ids)
			.then((found) => {
				if (era !== this.#era) return;
				for (const id of ids) {
					const p = found.get(id);
					this.#names[id] = p
						? { name: p.name, hue: p.hue }
						: { name: messages.someone, hue: NO_HUE };
				}
			})
			.catch(() => {
				// shown as Someone meanwhile; asked again when next heard, after a pause
				this.#retryAt = this.#now() + RETRY_MS;
			})
			.finally(() => {
				if (era !== this.#era) return;
				this.#reading = [];
				this.#push();
				this.#read();
			});
	}

	#push() {
		const now = this.#now();
		const ships: ShipMark[] = [];
		for (const id of Object.keys(this.#seen)) {
			const s = this.#seen[id];
			if (now - s.at > STALE_MS) {
				delete this.#seen[id];
				continue;
			}
			const who = this.#names[id] ?? { name: messages.someone, hue: NO_HUE };
			ships.push({ id, name: who.name, hue: who.hue, p: s.p, v: s.v, at: s.at });
		}
		const ids = ships.map((s) => s.id);
		if (ids.join() !== this.flying.join()) this.flying = ids;
		this.#sky.showShips(ships);
	}

	#tick(me: string) {
		this.#push();
		const shown = this.#sky.shipState();
		if (!shown || !this.#deps) return;
		// a hidden tab draws no frames: the ship stays where it is, so say it is still
		const state: ShipState = this.#visible() ? shown : { p: shown.p, v: [0, 0, 0] };
		const now = this.#now();
		const moving = state.v.some((n) => n !== 0);
		const sent = this.#sent;
		if (sent && !moving && !sent.moving && now - sent.at < STILL_EVERY_MS) return;
		this.#sent = { at: now, moving };
		this.#told = me;
		this.#deps.fly(me, state).catch(() => {
			this.#sent = null; // try again next tick
		});
	}
}
