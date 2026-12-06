// The Notes feed (4.2): the newest notes anywhere, the notes near the ship,
// and your own. Each tab reads when first shown; More notes reads on. The
// cards come from the notes session, which `prepare` readies (names, reply
// counts, links). New notes do not stream in yet.
import type { NotePage } from '#lib/data/notes.ts';
import type { NoteRow } from '#lib/data/types.ts';
import { messages } from '#lib/i18n/messages.ts';
import { noteErrorWords } from './noteWords.ts';

// Near you's numbers live here, not in limits.ts: nothing on the server enforces them.
/** How far from the ship a note counts as near you, light years. */
export const NEAR_YOU_LY = 50;
/** Near you reads on until it has found this many. */
export const NEAR_YOU_FIND = 20;
/** ...or has read this many pages of recent notes. */
export const NEAR_YOU_PAGES = 5;

export type FeedTab = 'recent' | 'near' | 'yours';

export type FeedDeps = {
	listRecentNotes: (options?: { cursor?: string }) => Promise<NotePage>;
	listNotesBy: (authorId: string, options?: { cursor?: string }) => Promise<NotePage>;
};

async function loadDeps(): Promise<FeedDeps> {
	const notes = await import('#lib/data/notes.ts');
	return { listRecentNotes: notes.listRecentNotes, listNotesBy: notes.listNotesBy };
}

/** The part of the sky session the feed uses. */
export interface FeedSky {
	/** Light years from the ship, null when the sky cannot tell. */
	distanceTo(key: string): number | null;
}

/** One tab's notes, as far as read. */
export class FeedList {
	notes = $state.raw<NoteRow[]>([]);
	/** Where reading goes on from; null when all are read. */
	next = $state<string | null>(null);
	/** Read once (or tried). */
	read = $state(false);
	loading = $state(false);
	loadingMore = $state(false);
	error = $state<string | null>(null);
	/** How many notes the last More found; null before any More. */
	moreFound = $state<number | null>(null);
}

export type FeedOptions = {
	sky: () => FeedSky | undefined;
	me: () => { id: string } | null;
	/** Readies the cards for these notes: names, reply counts, links. */
	prepare: (notes: readonly NoteRow[]) => Promise<void>;
	deps?: FeedDeps | (() => Promise<FeedDeps>);
};

export class FeedView {
	tab = $state<FeedTab>('recent');
	readonly recent = new FeedList();
	readonly near = new FeedList();
	readonly yours = new FeedList();

	#options: FeedOptions;
	#deps: FeedDeps | null = null;
	#load: () => Promise<FeedDeps>;

	constructor(options: FeedOptions) {
		this.#options = options;
		const deps = options.deps ?? loadDeps;
		if (typeof deps === 'function') this.#load = deps;
		else {
			this.#deps = deps;
			this.#load = () => Promise.resolve(deps);
		}
	}

	async #data(): Promise<FeedDeps> {
		this.#deps ??= await this.#load();
		return this.#deps;
	}

	/** A guest is flying: Yours has nothing to read. */
	get guest(): boolean {
		return this.#options.me() === null;
	}

	/** The list the tab shows. */
	get list(): FeedList {
		return this[this.tab];
	}

	/** Reads the first tab. */
	start(): Promise<void> {
		return this.setTab(this.tab);
	}

	/** Shows a tab, reading it the first time. */
	setTab(tab: FeedTab): Promise<void> {
		this.tab = tab;
		const list = this[tab];
		if (list.read || list.loading) return Promise.resolve();
		if (tab === 'yours' && this.guest) return Promise.resolve();
		return this.#read(tab);
	}

	/**
	 * Tries again after a read failed: a failed More goes on from where it
	 * stopped, keeping what is there; a failed first read starts over (and
	 * Near you measures from where the ship is now).
	 */
	retry(): Promise<void> {
		const list = this.list;
		if (list.notes.length > 0 && list.next) return this.#read(this.tab, list.next);
		list.notes = [];
		list.next = null;
		list.read = false;
		list.moreFound = null;
		return this.#read(this.tab);
	}

	/** More notes for the tab shown. */
	more(): Promise<void> {
		const list = this.list;
		if (!list.next || list.loading || list.loadingMore) return Promise.resolve();
		return this.#read(this.tab, list.next);
	}

	async #read(tab: FeedTab, cursor?: string): Promise<void> {
		const list = this[tab];
		if (cursor) list.loadingMore = true;
		else list.loading = true;
		list.error = null;
		try {
			const deps = await this.#data();
			const { notes, next } =
				tab === 'near' ? await this.#readNear(deps, cursor) : await this.#page(deps, tab, cursor);
			const have = list.notes.map((n) => n.$id);
			const fresh = notes.filter((n) => !have.includes(n.$id));
			list.notes = [...list.notes, ...fresh];
			list.next = next;
			list.moreFound = cursor ? fresh.length : null;
			await this.#options.prepare(fresh);
		} catch (e) {
			list.error = noteErrorWords(e, messages.notesNotLoaded);
		} finally {
			list.read = true;
			list.loading = false;
			list.loadingMore = false;
		}
	}

	#page(deps: FeedDeps, tab: 'recent' | 'yours', cursor?: string): Promise<NotePage> {
		const options = cursor ? { cursor } : {};
		if (tab === 'recent') return deps.listRecentNotes(options);
		const me = this.#options.me();
		if (!me) return Promise.resolve({ notes: [], total: 0, next: null });
		return deps.listNotesBy(me.id, options);
	}

	/**
	 * Reads recent notes a page at a time, keeping those within NEAR_YOU_LY of
	 * the ship, until NEAR_YOU_FIND are found or NEAR_YOU_PAGES are read. The
	 * ship moves while pages arrive, so each page measures every note read in
	 * this load again in one go: what comes back is measured from one place.
	 */
	async #readNear(
		deps: FeedDeps,
		cursor?: string
	): Promise<{ notes: NoteRow[]; next: string | null }> {
		const read: NoteRow[] = [];
		let found: NoteRow[];
		let next: string | null = cursor ?? null;
		let pages = 0;
		do {
			const page = await deps.listRecentNotes(next ? { cursor: next } : {});
			pages += 1;
			read.push(...page.notes);
			found = this.#near(read);
			next = page.next;
		} while (next && found.length < NEAR_YOU_FIND && pages < NEAR_YOU_PAGES);
		return { notes: found, next };
	}

	/** The notes within NEAR_YOU_LY of the ship as it is now, each place measured once. */
	#near(notes: readonly NoteRow[]): NoteRow[] {
		const sky = this.#options.sky();
		const far: Record<string, number | null> = {};
		return notes.filter((note) => {
			if (!(note.place in far)) far[note.place] = sky?.distanceTo(note.place) ?? null;
			const ly = far[note.place];
			return ly !== null && ly <= NEAR_YOU_LY;
		});
	}
}

/** How long the newest notes' places stay fresh for Take me somewhere, ms. */
export const SOMEWHERE_FRESH_MS = 60_000;

/**
 * Where Take me somewhere may head: on half the presses, the places of the
 * newest notes, each once; otherwise none, and the sky picks from all it
 * knows. Never waits on a read: it uses the feed's Recent when that is read,
 * else what it last read itself; with neither, the sky picks at once and the
 * newest notes are read in the background for next time.
 */
export class SomewherePlaces {
	#places: string[] | null = null;
	#at = 0;
	#warming: Promise<void> | null = null;
	#load: () => Promise<Pick<FeedDeps, 'listRecentNotes'>>;
	#random: () => number;
	#now: () => number;

	constructor(
		load: () => Promise<Pick<FeedDeps, 'listRecentNotes'>> = loadDeps,
		options: { random?: () => number; now?: () => number } = {}
	) {
		this.#load = load;
		this.#random = options.random ?? Math.random;
		this.#now = options.now ?? Date.now;
	}

	/** Keeps the places of notes read elsewhere (the feed's Recent) as the newest. */
	remember(notes: readonly NoteRow[]): void {
		const all = notes.map((n) => n.place);
		this.#places = all.filter((place, i) => all.indexOf(place) === i);
		this.#at = this.#now();
	}

	/** The places to pick among this press, or undefined for the sky's own pick; at once. */
	candidates(recent?: readonly NoteRow[]): string[] | undefined {
		if (recent && recent.length > 0) this.remember(recent);
		else if (!this.#places || this.#now() - this.#at > SOMEWHERE_FRESH_MS) void this.warm();
		if (this.#random() >= 0.5) return undefined;
		return this.#places && this.#places.length > 0 ? this.#places : undefined;
	}

	/** Reads the newest notes' places in the background, one read at a time. */
	warm(): Promise<void> {
		this.#warming ??= (async () => {
			try {
				const page = await (await this.#load()).listRecentNotes();
				this.remember(page.notes);
			} catch {
				// none this time; the sky picks from all it knows
			} finally {
				this.#warming = null;
			}
		})();
		return this.#warming;
	}
}
