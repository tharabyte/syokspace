// Watching places (3.1's bell): which places you watch, changed at once on a
// tap and put back if Appwrite refuses. New notes at these places show in
// You, Updates (updates.svelte.ts).
import { WATCHES_MAX } from '#lib/limits.ts';
import type { WatchRow } from '#lib/data/types.ts';
import { messages } from '#lib/i18n/messages.ts';
import { noteErrorWords } from './noteWords.ts';

export type WatchingDeps = {
	listWatches: () => Promise<WatchRow[]>;
	watchPlace: (place: string, userId: string) => Promise<WatchRow>;
	unwatch: (rowId: string) => Promise<void>;
};

async function loadDeps(): Promise<WatchingDeps> {
	const watches = await import('#lib/data/watches.ts');
	return {
		listWatches: watches.listWatches,
		watchPlace: watches.watchPlace,
		unwatch: watches.unwatch
	};
}

export type WatchingOptions = {
	deps?: WatchingDeps;
	/** Your user id, or null for a guest. */
	me: () => string | null;
	/** A passing message. */
	say: (text: string) => void;
	askSignIn: () => void;
};

/** A watch on its way to Appwrite has no row id yet. */
type Watch = { place: string; rowId: string | null };

export class Watching {
	#watches = $state.raw<Watch[]>([]);
	#busy = $state.raw<string[]>([]);
	#deps: WatchingDeps | null;
	#options: WatchingOptions;
	/** Bumped on sign-out, so an answer from before it changes nothing. */
	#era = 0;

	constructor(options: WatchingOptions) {
		this.#options = options;
		this.#deps = options.deps ?? null;
	}

	/** The places you watch, oldest first. */
	get places(): string[] {
		return this.#watches.map((w) => w.place);
	}

	has(place: string): boolean {
		return this.#watches.some((w) => w.place === place);
	}

	/** A change to this place is on its way. */
	busy(place: string): boolean {
		return this.#busy.includes(place);
	}

	async #ready(): Promise<WatchingDeps> {
		this.#deps ??= await loadDeps();
		return this.#deps;
	}

	/** Reads your watches; a failure leaves none, quietly (the bell shows off). */
	async load(): Promise<void> {
		const era = this.#era;
		try {
			const rows = await (await this.#ready()).listWatches();
			if (era === this.#era) this.#watches = rows.map((r) => ({ place: r.place, rowId: r.$id }));
		} catch {
			if (era === this.#era) this.#watches = [];
		}
	}

	/** Watches a place, or stops; a guest is asked to sign in. */
	async toggle(place: string): Promise<void> {
		const me = this.#options.me();
		if (!me) return this.#options.askSignIn();
		if (this.busy(place)) return;
		const era = this.#era;
		const was = this.#watches.find((w) => w.place === place);
		if (!was && this.#watches.length >= WATCHES_MAX) return this.#options.say(messages.watchesFull);
		this.#busy = [...this.#busy, place];
		this.#watches = was
			? this.#watches.filter((w) => w !== was)
			: [...this.#watches, { place, rowId: null }];
		try {
			const deps = await this.#ready();
			if (was) {
				if (was.rowId) await deps.unwatch(was.rowId);
			} else {
				const row = await deps.watchPlace(place, me);
				if (era === this.#era)
					this.#watches = this.#watches.map((w) =>
						w.place === place ? { place, rowId: row.$id } : w
					);
			}
		} catch (e) {
			if (era !== this.#era) return;
			this.#watches = was
				? [...this.#watches, was]
				: this.#watches.filter((w) => w.place !== place);
			this.#options.say(noteErrorWords(e, messages.watchingNotChanged));
		} finally {
			if (era === this.#era) this.#busy = this.#busy.filter((p) => p !== place);
		}
	}

	/** Stopped elsewhere (Settings, Watched places): the bell goes off without asking Appwrite again. */
	forget(place: string): void {
		this.#watches = this.#watches.filter((w) => w.place !== place);
	}

	/** Signed out: nothing is watched, and answers still on their way are dropped. */
	clear(): void {
		this.#era += 1;
		this.#watches = [];
		this.#busy = [];
	}
}
