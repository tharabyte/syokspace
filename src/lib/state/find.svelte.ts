// Search from the top bar (4.1): places the sky knows, at once, and people by
// name or handle once the typing pauses. The results are one list the arrow
// keys move through, places first. Stations join in M6.
import { SvelteMap } from 'svelte/reactivity';
import type { ProfileRow } from '#lib/data/types.ts';
import type { PlaceInfo } from '#lib/engine/api.ts';
import { formatDistance } from '#lib/engine/units.ts';
import { messages } from '#lib/i18n/messages.ts';
import { placeEyebrow } from './noteWords.ts';

/** Places, and people, a search shows at most. */
export const RESULTS_MAX = 5;
/** How long the typing must pause before people are looked for, ms. */
export const PEOPLE_WAIT_MS = 250;

/** The parts of the sky session a search uses. */
export interface FindSky {
	findPlaces(query: string, limit?: number): PlaceInfo[];
	/** Light years from the ship, null when the sky cannot tell. */
	distanceTo(key: string): number | null;
}

export type FindDeps = {
	searchProfiles: (query: string, limit?: number) => Promise<ProfileRow[]>;
	countNotesAt: (places: string[]) => Promise<Map<string, number>>;
};

async function loadDeps(): Promise<FindDeps> {
	const [notes, profiles] = await Promise.all([
		import('#lib/data/notes.ts'),
		import('#lib/data/profiles.ts')
	]);
	return { searchProfiles: profiles.searchProfiles, countNotesAt: notes.countNotesAt };
}

/** One result: a place or a person, with an id unique across both. */
export type Found =
	| { kind: 'place'; id: string; place: PlaceInfo }
	| { kind: 'person'; id: string; profile: ProfileRow };

/** A group of results as the list shows them. */
export type FoundGroup = {
	label: string;
	options: {
		id: string;
		title: string;
		sub?: string;
		end?: string;
		icon?: 'place';
		person?: { name: string; hue: number };
	}[];
};

export type FindOptions = {
	sky: () => FindSky | undefined;
	deps?: FindDeps | (() => Promise<FindDeps>);
};

export class SearchSession {
	#query = $state('');
	places = $state.raw<PlaceInfo[]>([]);
	people = $state.raw<ProfileRow[]>([]);
	/** The words people were last looked for with; differs from the query while a search is pending. */
	#peopleFor = $state('');
	/** Notes at each place found, as far as counted. */
	readonly counts = new SvelteMap<string, number>();
	open = $state(false);
	/** The index of the result the arrow keys are on, -1 for none. */
	active = $state(-1);

	items = $derived<Found[]>([
		...this.places.map((place) => ({ kind: 'place' as const, id: `place:${place.key}`, place })),
		...this.people.map((profile) => ({
			kind: 'person' as const,
			id: `person:${profile.$id}`,
			profile
		}))
	]);
	activeItem = $derived<Found | null>(this.items[this.active] ?? null);
	/** People are still being looked for. */
	searching = $derived(this.#peopleWords(this.#query) !== this.#peopleFor);
	/** Nothing by those words, places and people both looked for (a lone @ is not a search yet). */
	empty = $derived(!!this.#peopleWords(this.#query) && !this.searching && this.items.length === 0);

	#options: FindOptions;
	#deps: FindDeps | null = null;
	#loading: Promise<FindDeps> | null = null;
	#load: () => Promise<FindDeps>;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#disposed = false;

	constructor(options: FindOptions) {
		this.#options = options;
		const deps = options.deps ?? loadDeps;
		if (typeof deps === 'function') this.#load = deps;
		else {
			this.#deps = deps;
			this.#load = () => Promise.resolve(deps);
		}
	}

	#data(): Promise<FindDeps> {
		if (this.#deps) return Promise.resolve(this.#deps);
		this.#loading ??= this.#load().then(
			(deps) => (this.#deps = deps),
			(e: unknown) => {
				// the next search tries the import again
				this.#loading = null;
				throw e;
			}
		);
		return this.#loading;
	}

	/** People are found by name or handle; a handle's @ is not part of it. */
	#peopleWords(query: string): string {
		return query.trim().replace(/^@+/, '').trim();
	}

	get query(): string {
		return this.#query;
	}

	set query(value: string) {
		// a new search counts the notes afresh: some may have been left since
		if (!this.#query.trim()) this.counts.clear();
		this.#query = value;
		const words = value.trim();
		const handle = words.startsWith('@');
		this.places =
			words && !handle ? (this.#options.sky()?.findPlaces(words, RESULTS_MAX) ?? []) : [];
		this.people = [];
		this.#peopleFor = '';
		this.open = !!words;
		this.active = this.places.length > 0 ? 0 : -1;
		this.#schedule();
	}

	/** Looks for people (and counts the places' notes) once the typing has paused. */
	#schedule(): void {
		clearTimeout(this.#timer);
		const who = this.#peopleWords(this.#query);
		if (!who) {
			this.#peopleFor = who;
			return;
		}
		const keys = this.places.map((p) => p.key).filter((k) => !this.counts.has(k));
		this.#timer = setTimeout(() => void this.#look(who, keys), PEOPLE_WAIT_MS);
	}

	/** Still the words on the field, and the search still in use. */
	#current(who: string): boolean {
		return !this.#disposed && this.#peopleWords(this.#query) === who;
	}

	async #look(who: string, keys: string[]): Promise<void> {
		let deps: FindDeps;
		try {
			deps = await this.#data();
		} catch {
			// nobody could be looked for: the places stand alone, or nothing is there
			if (this.#current(who)) this.#settle(who, []);
			return;
		}
		const counted = (async () => {
			if (keys.length === 0) return;
			try {
				const found = await deps.countNotesAt(keys);
				if (this.#disposed) return;
				for (const key of keys) this.counts.set(key, found.get(key) ?? 0);
			} catch {
				// a count that did not load is left off the row
			}
		})();
		let people: ProfileRow[] = [];
		try {
			people = await deps.searchProfiles(who, RESULTS_MAX);
		} catch {
			// people who could not be looked for are left out; places still show
		}
		await counted;
		if (this.#current(who)) this.#settle(who, people);
	}

	#settle(who: string, people: ProfileRow[]): void {
		this.people = people.slice(0, RESULTS_MAX);
		this.#peopleFor = who;
		if (this.active === -1 && this.items.length > 0) this.active = 0;
	}

	/** Moves the active result by `step`, round the ends. */
	move(step: number): void {
		const n = this.items.length;
		if (n === 0) return;
		this.open = true;
		this.active = this.active === -1 ? (step > 0 ? 0 : n - 1) : (this.active + step + n) % n;
	}

	/**
	 * The result to pick (the active one when no index is given). The search
	 * stays as it is: clear() it once the pick has gone through.
	 */
	pick(index = this.active): Found | null {
		return this.items[index] ?? null;
	}

	/** Puts the results away, keeping the words; a pending look waits for reopen(). */
	close(): void {
		this.open = false;
		clearTimeout(this.#timer);
	}

	/** Shows the results again for the words there, with the notes counted afresh. */
	reopen(): void {
		if (!this.#query.trim()) return;
		this.open = true;
		this.counts.clear();
		this.#schedule();
	}

	/** Empties the search and puts it away. */
	clear(): void {
		this.query = '';
	}

	/** "Star in Scorpius · 550 ly": the kind of place and how far it is from the ship. */
	placeSub(place: PlaceInfo): string {
		const far = this.#options.sky()?.distanceTo(place.key) ?? null;
		const parts = [placeEyebrow(place)];
		if (far !== null && far > 0) parts.push(formatDistance(far));
		return messages.facts(parts);
	}

	/** "31 notes", or nothing for a place with none (or not counted yet). */
	placeEnd(place: PlaceInfo): string | undefined {
		const n = this.counts.get(place.key) ?? 0;
		return n > 0 ? messages.notesCount(n) : undefined;
	}

	/** The results in groups, as the list shows them: places, then people. */
	groups(): FoundGroup[] {
		return [
			{
				label: messages.places,
				options: this.places.map((place) => ({
					id: `place:${place.key}`,
					title: place.name,
					sub: this.placeSub(place),
					end: this.placeEnd(place),
					icon: 'place' as const
				}))
			},
			{
				label: messages.people,
				options: this.people.map((p) => ({
					id: `person:${p.$id}`,
					title: p.name,
					sub: messages.handleOf(p.handle),
					person: { name: p.name, hue: p.hue }
				}))
			}
		];
	}

	/** Stops: nothing pending writes to it any more. */
	dispose(): void {
		this.#disposed = true;
		clearTimeout(this.#timer);
	}
}
