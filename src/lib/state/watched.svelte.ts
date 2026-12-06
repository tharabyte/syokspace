// Watched places (9.4): every place you watch, named, searchable, and Stop
// watching on each. A stop goes at once and comes back if Appwrite refuses;
// once it is done the bell (watching.svelte.ts) is told through onStopped.
import type { WatchedPlace } from '#lib/data/watches.ts';
import { messages } from '#lib/i18n/messages.ts';
import { DataError } from '#lib/data/errors.ts';

/** Offline in its own words; anything else as what did not happen. */
const words = (e: unknown, otherwise: string) =>
	e instanceof DataError && e.code === 'offline' ? messages.offline : otherwise;

export type WatchedDeps = {
	listWatchedPlaces: (nameOf: (key: string) => string | null) => Promise<WatchedPlace[]>;
	unwatch: (rowId: string) => Promise<void>;
};

async function loadDeps(): Promise<WatchedDeps> {
	const watches = await import('#lib/data/watches.ts');
	return { listWatchedPlaces: watches.listWatchedPlaces, unwatch: watches.unwatch };
}

export type WatchedOptions = {
	deps?: WatchedDeps;
	/** The sky's name for a place (stations are named from their rows). */
	nameOf: (key: string) => string | null;
	/** A passing message. */
	say: (text: string) => void;
	/** A place is no longer watched. */
	onStopped: (place: string) => void;
};

/** Lowercase without accents, so "vega" finds "Véga". */
const fold = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();

export class WatchedList {
	places = $state.raw<WatchedPlace[]>([]);
	loading = $state(true);
	error = $state<string | null>(null);
	/** The search over every place you watch (all are read at once). */
	query = $state('');
	/** The places matching the search, in the order you started watching them. */
	shown = $derived.by(() => {
		const q = fold(this.query.trim());
		return q ? this.places.filter((p) => fold(p.name ?? '').includes(q)) : this.places;
	});

	#deps: WatchedDeps | null;
	#options: WatchedOptions;

	constructor(options: WatchedOptions) {
		this.#options = options;
		this.#deps = options.deps ?? null;
	}

	async #ready(): Promise<WatchedDeps> {
		this.#deps ??= await loadDeps();
		return this.#deps;
	}

	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			this.places = await (await this.#ready()).listWatchedPlaces(this.#options.nameOf);
		} catch (e) {
			this.error = words(e, messages.watchedNotLoaded);
		} finally {
			this.loading = false;
		}
	}

	/** Stops watching one place, by its watch row. */
	async stop(rowId: string): Promise<void> {
		const at = this.places.findIndex((p) => p.rowId === rowId);
		if (at === -1) return;
		const was = this.places[at];
		this.places = this.places.filter((p) => p !== was);
		try {
			await (await this.#ready()).unwatch(rowId);
			this.#options.onStopped(was.place);
		} catch (e) {
			const now = [...this.places];
			now.splice(Math.min(at, now.length), 0, was);
			this.places = now;
			this.#options.say(words(e, messages.watchingNotChanged));
		}
	}
}
