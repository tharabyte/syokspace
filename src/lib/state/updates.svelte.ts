// You, Updates (5.2): replies and links to your notes, and new notes at the
// places you watch, newest first, by other people. The dot on You lights for
// anything newer than when you last opened Updates. While flying, something
// that concerns you reads the list again shortly after it arrives.
import type { Arrival, NotePage } from '#lib/data/notes.ts';
import type { LinkRow, NoteRow, ProfileRow, ReplyRow } from '#lib/data/types.ts';
import type { DataError } from '#lib/data/errors.ts';
import { messages } from '#lib/i18n/messages.ts';
import { noteErrorWords } from './noteWords.ts';
import { buildUpdates, type UpdateItem } from './updateItems.ts';

export type { UpdateItem };

/** Your newest notes whose replies and links Updates reads. */
export const UPDATES_OWN_NOTES = 100;
/** The most rows Updates shows. */
export const UPDATES_SHOWN = 30;
/** How long after something arrives the list is read again, so a burst reads once. */
export const UPDATES_SETTLE_MS = 1500;

export type UpdatesDeps = {
	listNotesBy: (authorId: string, options: { limit: number }) => Promise<NotePage>;
	repliesToMany: (noteIds: string[], notBy?: string) => Promise<ReplyRow[]>;
	linksToMany: (noteIds: string[], notBy?: string) => Promise<LinkRow[]>;
	notesAtMany: (places: string[], notBy?: string) => Promise<NoteRow[]>;
	getNotes: (ids: readonly string[]) => Promise<NoteRow[]>;
	getProfiles: (ids: readonly string[]) => Promise<Map<string, ProfileRow>>;
	watchArrivals: (
		onArrival: (arrival: Arrival) => void,
		onError?: (error: DataError) => void
	) => () => void;
};

async function loadDeps(): Promise<UpdatesDeps> {
	const [notes, profiles] = await Promise.all([
		import('#lib/data/notes.ts'),
		import('#lib/data/profiles.ts')
	]);
	return {
		listNotesBy: notes.listNotesBy,
		repliesToMany: notes.repliesToMany,
		linksToMany: notes.linksToMany,
		notesAtMany: notes.notesAtMany,
		getNotes: notes.getNotes,
		getProfiles: profiles.getProfiles,
		watchArrivals: notes.watchArrivals
	};
}

/** Where "when you last looked" is kept: localStorage in the browser. */
export type SeenStore = {
	get: (key: string) => string | null;
	set: (key: string, value: string) => void;
};

const browserStore: SeenStore = {
	get: (key) => {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	},
	set: (key, value) => {
		try {
			localStorage.setItem(key, value);
		} catch {
			// private browsing may refuse; the dot then lights each visit
		}
	}
};

export type UpdatesOptions = {
	deps?: UpdatesDeps;
	/** Your user id, or null for a guest. */
	me: () => string | null;
	/** The places you watch. */
	places: () => string[];
	storage?: SeenStore;
	now?: () => number;
	/** Updates from elsewhere: invitations to stations, letters for you. */
	more?: () => UpdateItem[];
};

export class Updates {
	items = $state.raw<UpdateItem[]>([]);
	loading = $state(false);
	error = $state<string | null>(null);
	#seenAt = $state(0);

	#deps: UpdatesDeps | null;
	#options: UpdatesOptions;
	#store: SeenStore;
	#now: () => number;
	/** Your notes' ids, so a reply or link arriving can be told apart. */
	#mine: string[] = [];
	#stop: (() => void) | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** Bumped on clear, so an answer from before it changes nothing. */
	#era = 0;

	constructor(options: UpdatesOptions) {
		this.#options = options;
		this.#deps = options.deps ?? null;
		this.#store = options.storage ?? browserStore;
		this.#now = options.now ?? Date.now;
	}

	/** Everything Updates shows, newest first: what it read, with invitations and letters. */
	get all(): UpdateItem[] {
		const more = this.#options.more?.() ?? [];
		if (more.length === 0) return this.items;
		return [...more, ...this.items]
			.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
			.slice(0, UPDATES_SHOWN);
	}

	/** Something newer than when you last looked: the dot on You. */
	get fresh(): boolean {
		return this.all.some((item) => Date.parse(item.at) > this.#seenAt);
	}

	#key(me: string): string {
		return `syokspace:updates-seen:${me}`;
	}

	/** You looked: the dot goes out until something newer arrives. */
	seen(): void {
		const me = this.#options.me();
		if (!me) return;
		// what you just saw counts as seen even when this device's clock is behind Appwrite's
		const newest = this.all.reduce((most, item) => Math.max(most, Date.parse(item.at)), 0);
		this.#seenAt = Math.max(this.#now(), newest);
		this.#store.set(this.#key(me), String(this.#seenAt));
	}

	async #ready(): Promise<UpdatesDeps> {
		this.#deps ??= await loadDeps();
		return this.#deps;
	}

	/** Reads the list; a failure keeps what was there and says so. */
	async load(): Promise<void> {
		const me = this.#options.me();
		if (!me) return;
		const era = this.#era;
		const kept = Number(this.#store.get(this.#key(me)));
		if (kept > 0) this.#seenAt = kept;
		else this.seen();
		this.loading = true;
		this.error = null;
		try {
			const deps = await this.#ready();
			const own = (await deps.listNotesBy(me, { limit: UPDATES_OWN_NOTES })).notes;
			const ids = own.map((n) => n.$id);
			const places = this.#options.places();
			const [replies, links, watched] = await Promise.all([
				// yours are left out in the read, so they cannot crowd out others'
				deps.repliesToMany(ids, me),
				deps.linksToMany(ids, me),
				deps.notesAtMany(places, me)
			]);
			const others = <T extends { authorId: string }>(rows: T[]) =>
				rows.filter((r) => r.authorId !== me);
			const theirReplies = others(replies);
			const theirLinks = others(links);
			const theirNotes = others(watched);
			const [linking, people] = await Promise.all([
				deps.getNotes(theirLinks.map((l) => l.fromNoteId)),
				deps.getProfiles(
					[...theirReplies, ...theirLinks, ...theirNotes]
						.map((r) => r.authorId)
						.filter((id, i, all) => all.indexOf(id) === i)
				)
			]);
			if (era !== this.#era) return;
			this.#mine = ids;
			this.items = buildUpdates(
				{ own, replies: theirReplies, links: theirLinks, notes: theirNotes, linking, people },
				this.#now()
			).slice(0, UPDATES_SHOWN);
		} catch (e) {
			if (era === this.#era) this.error = noteErrorWords(e, messages.updatesNotLoaded);
		} finally {
			if (era === this.#era) this.loading = false;
		}
	}

	/** Listens for what concerns you while you fly. */
	start(): void {
		if (this.#stop) return;
		const listen = (deps: UpdatesDeps) => {
			this.#stop = deps.watchArrivals((arrival) => this.#arrived(arrival));
		};
		if (this.#deps) return listen(this.#deps);
		const era = this.#era;
		void this.#ready().then((deps) => {
			if (era === this.#era && !this.#stop) listen(deps);
		});
	}

	#arrived(arrival: Arrival): void {
		const me = this.#options.me();
		if (!me) return;
		if (arrival.row.authorId === me) {
			// a note of yours: replies to it count from now on
			if (arrival.kind === 'note') this.#mine = [...this.#mine, arrival.row.$id];
			return;
		}
		const concerns =
			arrival.kind === 'reply'
				? this.#mine.includes(arrival.row.noteId)
				: arrival.kind === 'link'
					? arrival.row.toNoteId !== null && this.#mine.includes(arrival.row.toNoteId)
					: this.#options.places().includes(arrival.row.place);
		if (!concerns) return;
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.load(), UPDATES_SETTLE_MS);
	}

	/** Signed out: nothing listed, nothing listening. */
	clear(): void {
		this.#era += 1;
		clearTimeout(this.#timer);
		this.#stop?.();
		this.#stop = null;
		this.#mine = [];
		this.items = [];
		this.error = null;
		this.loading = false;
		this.#seenAt = 0;
	}
}
