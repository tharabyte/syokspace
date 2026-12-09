// Notes on places: the panels (a place's notes, a note and its replies, write,
// link), what they have loaded, and the one link you can carry to your next
// note. The data functions come in as deps so tests pass stand-ins; the real
// ones load on first use, in the browser. The sky comes in as a small
// interface (NotesSky) so this module never touches the engine.
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { DataError } from '#lib/data/errors.ts';
import type {
	LinkedNote,
	NewLink,
	NewNote,
	NewReply,
	NotePage,
	ReplyPage
} from '#lib/data/notes.ts';
import type { PhotoProblem } from '#lib/data/photos.ts';
import type { LinkRow, NoteRow, ProfileRow, ReplyRow } from '#lib/data/types.ts';
import { messages } from '#lib/i18n/messages.ts';
import { NOTE_MAX_CHARS } from '#lib/limits.ts';
import { checkNote, checkReply, isRemoved, REMOVED_NOTE } from '#lib/note.ts';
import { HUES } from '#lib/profile.ts';
import { ago, noteErrorWords, photoProblemWords, placeEyebrow, placeLine } from './noteWords.ts';
import type { PlaceInfo } from '#lib/engine/api.ts';

export type { PlaceInfo };

/** The parts of the sky session the notes use. */
export interface NotesSky {
	/** The place tapped in the sky, if any. */
	readonly selected: { key: string; name: string } | null;
	/** The place the ship is beside, if any. */
	readonly nearKey: string | null;
	/** Places passed this visit, newest first. */
	readonly passed: readonly string[];
	select(key: string | null): void;
	describe(key: string): PlaceInfo | null;
	findPlaces(query: string, limit?: number): PlaceInfo[];
	/** Dotted lines between linked places; an empty list clears them. */
	showLinks(lines: { from: string; to: string }[]): void;
}

export type NotesDeps = {
	listNotes: (place: string, options?: { cursor?: string }) => Promise<NotePage>;
	listNotesBy: (authorId: string, options?: { cursor?: string }) => Promise<NotePage>;
	getNote: (id: string) => Promise<NoteRow | null>;
	getNotes: (ids: readonly string[]) => Promise<NoteRow[]>;
	listReplies: (noteId: string, options?: { cursor?: string }) => Promise<ReplyPage>;
	linksFrom: (noteId: string) => Promise<LinkRow[]>;
	/** Reply counts for a page of notes, in one read per 50. */
	replyCounts: (noteIds: string[]) => Promise<Map<string, number>>;
	/** The links a page of notes makes, in one read per 50. */
	linksFromMany: (noteIds: string[]) => Promise<LinkRow[]>;
	linksTo: (noteId: string) => Promise<LinkRow[]>;
	linkedHere: (place: string) => Promise<LinkedNote[]>;
	/** A new note's id, made once per draft so a retried post never goes up twice. */
	newNoteId: () => string;
	postNote: (input: NewNote) => Promise<{ note: NoteRow; link: LinkRow | null }>;
	postReply: (input: NewReply) => Promise<ReplyRow>;
	linkNotes: (input: NewLink) => Promise<LinkRow>;
	/**
	 * Live notes at a place: `onNote` for each new one, `onGone` for each taken
	 * down, `onRemoved` for each that became a removed note (D-045).
	 */
	watchNotes: (
		place: string,
		onNote: (note: NoteRow) => void,
		onError?: (error: DataError) => void,
		onGone?: (noteId: string) => void,
		onRemoved?: (note: NoteRow) => void
	) => () => void;
	/** Deletes your note; `removed` when others replied and it stays as a removed note. */
	deleteNote: (noteId: string) => Promise<{ removed: boolean }>;
	/** The newest replies to these notes, none by `notBy`: whether anyone else replied. */
	repliesToMany: (noteIds: string[], notBy?: string) => Promise<ReplyRow[]>;
	getProfiles: (userIds: readonly string[]) => Promise<Map<string, ProfileRow>>;
	checkPhoto: (file: { name: string; size: number; type: string }) => PhotoProblem | null;
	shrinkPhoto: (file: Blob) => Promise<Blob>;
	uploadPhoto: (blob: Blob) => Promise<string>;
	deletePhoto: (fileId: string) => Promise<void>;
	photoUrl: (fileId: string) => string;
};

async function loadDeps(): Promise<NotesDeps> {
	const [notes, photos, profiles] = await Promise.all([
		import('#lib/data/notes.ts'),
		import('#lib/data/photos.ts'),
		import('#lib/data/profiles.ts')
	]);
	return {
		listNotes: notes.listNotes,
		listNotesBy: notes.listNotesBy,
		getNote: notes.getNote,
		getNotes: notes.getNotes,
		listReplies: notes.listReplies,
		linksFrom: notes.linksFrom,
		replyCounts: notes.replyCounts,
		linksFromMany: notes.linksFromMany,
		linksTo: notes.linksTo,
		linkedHere: notes.linkedHere,
		newNoteId: notes.newNoteId,
		postNote: notes.postNote,
		postReply: notes.postReply,
		linkNotes: notes.linkNotes,
		watchNotes: notes.watchNotes,
		deleteNote: notes.deleteNote,
		repliesToMany: notes.repliesToMany,
		getProfiles: profiles.getProfiles,
		checkPhoto: photos.checkPhoto,
		shrinkPhoto: photos.shrinkPhoto,
		uploadPhoto: photos.uploadPhoto,
		deletePhoto: photos.deletePhoto,
		photoUrl: photos.photoUrl
	};
}

/** Who is signed in, as the notes show them; null for a guest. */
export type NotesMe = { id: string; name: string; handle: string; hue: number };

/** How long a note that just arrived keeps its gold before it fades, ms. */
export const ARRIVED_MS = 4000;
/** How long a passing message stays, ms. */
export const TOAST_MS = 4000;
/**
 * Your notes read up front when a link is chosen, newest first. A search
 * reads on past them, page by page, until it finds enough or none are left.
 */
export const MINE_MAX = 100;
/** Rows a list shows before a search narrows it. */
export const LIST_ROWS = 20;
/** Places a search offers. */
const PLACES_FOUND = 8;

/** What a new note can link to: another note or a place. */
export type LinkChoice =
	{ kind: 'note'; note: NoteRow } | { kind: 'place'; key: string; name: string };

export type PlaceTab = 'recent' | 'linked';

export class PlaceView {
	readonly key: string;
	readonly name: string;
	tab = $state<PlaceTab>('recent');
	notes = $state.raw<NoteRow[]>([]);
	total = $state(0);
	next = $state<string | null>(null);
	loading = $state(true);
	loadingMore = $state(false);
	error = $state<string | null>(null);
	linked = $state.raw<LinkedNote[] | null>(null);
	linkedError = $state<string | null>(null);
	/** Notes that just arrived, lit gold until ARRIVED_MS has passed. */
	readonly arrived = new SvelteSet<string>();
	stop: (() => void) | null = null;

	constructor(key: string, name: string) {
		this.key = key;
		this.name = name;
	}
}

export class ThreadView {
	readonly noteId: string;
	note = $state.raw<NoteRow | null>(null);
	loading = $state(true);
	error = $state<string | null>(null);
	replies = $state.raw<ReplyRow[]>([]);
	next = $state<string | null>(null);
	linkedFrom = $state.raw<NoteRow[]>([]);
	text = $state('');
	sending = $state(false);
	sendError = $state<string | null>(null);

	constructor(noteId: string) {
		this.noteId = noteId;
	}

	/** A removed note takes no reply: its foot says so in place of the reply field. */
	get closed(): boolean {
		return !!this.note && isRemoved(this.note);
	}
}

/** Delete your note (3.13), asking first. */
export class DeleteNote {
	readonly note: NoteRow;
	/** Someone else replied, so it will stay as a removed note; null while that is read. */
	answered = $state<boolean | null>(null);
	busy = $state(false);
	error = $state<string | null>(null);

	constructor(note: NoteRow) {
		this.note = note;
	}
}

export type PickedPhoto = {
	file: File;
	/** A preview address for the thumbnail. */
	url: string;
	problem: PhotoProblem | null;
};

export class Draft {
	readonly place: { key: string; name: string };
	/** The note's id: made once, kept across tries, so the note never goes up twice. */
	noteId: string | null = null;
	/** The photo once uploaded, kept across tries until a definite refusal takes it down. */
	photoId: string | null = null;
	/** Posted: the draft is done with. */
	sent = false;
	text = $state('');
	photo = $state.raw<PickedPhoto | null>(null);
	link = $state.raw<LinkChoice | null>(null);
	posting = $state(false);
	error = $state<string | null>(null);

	constructor(place: { key: string; name: string }) {
		this.place = place;
	}

	/** Characters left; below zero when it is too long. */
	get left(): number {
		return NOTE_MAX_CHARS - [...this.text].length;
	}

	get canPost(): boolean {
		return (
			!this.posting &&
			!this.photo?.problem &&
			checkNote({ text: this.text, placeName: this.place.name }).ok
		);
	}
}

/** A search box's words, telling the session each time they change. */
class Searched {
	#query = $state('');
	#onQuery: () => void;

	constructor(onQuery: () => void = () => {}) {
		this.#onQuery = onQuery;
	}

	get query(): string {
		return this.#query;
	}

	set query(value: string) {
		this.#query = value;
		this.#onQuery();
	}
}

export class PickView extends Searched {
	selected = $state.raw<LinkChoice | null>(null);
}

export class LinkView extends Searched {
	readonly target: NoteRow;
	/** Your notes that already link to it, or that it links to. */
	excluded = $state.raw<ReadonlySet<string> | null>(null);
	busy = $state(false);
	error = $state<string | null>(null);

	constructor(target: NoteRow, onQuery?: () => void) {
		super(onQuery);
		this.target = target;
	}
}

export type View =
	| { kind: 'place'; place: PlaceView }
	| { kind: 'thread'; thread: ThreadView }
	| { kind: 'write'; draft: Draft }
	| { kind: 'pick'; draft: Draft; pick: PickView }
	| { kind: 'link'; link: LinkView };

/** A note as a NoteCard shows it. */
export type NoteCardModel = {
	id: string;
	who: string;
	hue: number;
	mine: boolean;
	meta: string;
	text: string;
	photo: { src: string; alt: string } | null;
	links: string[];
	replies: number;
	arrived: boolean;
	/** A removed note: it shows only that, and its replies. */
	removed: boolean;
};

/** A row in a list of notes: "Aina's note on Vega", its words quoted. */
export type NoteRowModel = { id: string; title: string; sub: string; end?: string };

const sameChoice = (a: LinkChoice | null, b: LinkChoice | null) =>
	!!a &&
	!!b &&
	(a.kind === 'note' && b.kind === 'note'
		? a.note.$id === b.note.$id
		: a.kind === 'place' && b.kind === 'place' && a.key === b.key);

/** Whether a note may have gone up anyway: no definite answer came back. */
const outcomeUnknown = (e: unknown) => !(e instanceof DataError) || e.outcomeUnknown;

const matches = (note: NoteRow, query: string) => {
	const q = query.trim().toLocaleLowerCase();
	return (
		!q ||
		note.text.toLocaleLowerCase().includes(q) ||
		note.placeName.toLocaleLowerCase().includes(q)
	);
};

export type NotesOptions = {
	sky: () => NotesSky | undefined;
	me: () => NotesMe | null;
	/** Opens the sign-in dialog: a guest tried to write, reply or link. */
	askSignIn: () => void;
	/** A note of yours went up (the sound effects' sparkle). */
	posted?: () => void;
	/**
	 * A note of yours was deleted (`removed` null), or became a removed note
	 * (`removed` its row now): lists held elsewhere follow.
	 */
	deleted?: (noteId: string, removed: NoteRow | null) => void;
	deps?: NotesDeps | (() => Promise<NotesDeps>);
};

export class NotesSession {
	/** The open panels, the one on top shown. */
	stack = $state<View[]>([]);
	view = $derived<View | null>(this.stack.at(-1) ?? null);
	/** A note your next note links to, kept for this visit. */
	carried = $state.raw<NoteRow | null>(null);
	/** A passing message: "Note left on Vega." */
	toast = $state<string | null>(null);
	/** The clock relative times are read against; ticks while started. */
	now = $state(Date.now());
	/** Your notes, newest first, as far as read: MINE_MAX up front, more as a search needs. */
	mine = $state.raw<NoteRow[] | null>(null);
	/** Delete your note, while its dialog asks. */
	deleting = $state<DeleteNote | null>(null);

	readonly profiles = new SvelteMap<string, ProfileRow | null>();
	readonly replyCounts = new SvelteMap<string, number>();
	/** The links each note makes, oldest first. */
	readonly linksOf = new SvelteMap<string, LinkRow[]>();
	/** Notes known by id: what links point at. */
	readonly known = new SvelteMap<string, NoteRow>();

	#options: NotesOptions;
	#deps: NotesDeps | null = null;
	#loading: Promise<NotesDeps> | null = null;
	#asking = new SvelteSet<string>();
	#toastTimer: ReturnType<typeof setTimeout> | undefined;
	#clock: ReturnType<typeof setInterval> | undefined;
	#mineLoading: Promise<NoteRow[]> | null = null;
	/** Where your notes go on from, null once all are read. */
	#mineNext: string | null = null;
	#mineSearch: Promise<void> | null = null;
	/** Drafts closed with words in them, by place, for this visit. */
	#drafts = new SvelteMap<string, Draft>();
	/** Unsent replies, by note, for this visit. */
	#replies = new SvelteMap<string, string>();
	/** The gold fades still to come. */
	#fades: ReturnType<typeof setTimeout>[] = [];

	constructor(options: NotesOptions) {
		this.#options = options;
		const deps = options.deps ?? loadDeps;
		if (typeof deps === 'function') this.#load = deps;
		else {
			this.#deps = deps;
			this.#load = () => Promise.resolve(deps);
		}
	}

	#load: () => Promise<NotesDeps>;

	#data(): Promise<NotesDeps> {
		if (this.#deps) return Promise.resolve(this.#deps);
		this.#loading ??= this.#load().then((deps) => (this.#deps = deps));
		return this.#loading;
	}

	get #sky(): NotesSky | undefined {
		return this.#options.sky();
	}

	get me(): NotesMe | null {
		return this.#options.me();
	}

	/** The place panel at the bottom of the stack, if a place is open. */
	get place(): PlaceView | null {
		const first = this.stack[0];
		return first?.kind === 'place' ? first.place : null;
	}

	start(): void {
		this.#clock = setInterval(() => (this.now = Date.now()), 30_000);
	}

	dispose(): void {
		clearInterval(this.#clock);
		clearTimeout(this.#toastTimer);
		for (const fade of this.#fades) clearTimeout(fade);
		this.#fades = [];
		this.#setStack([]);
		this.#forgetDrafts();
		this.deleting = null;
	}

	/** Replaces the panels; what leaves stops, keeps its words or lets go of its photo. */
	#setStack(next: View[]): void {
		const inner = (v: View): object => {
			if (v.kind === 'place') return v.place;
			if (v.kind === 'thread') return v.thread;
			if (v.kind === 'link') return v.link;
			return v.kind === 'pick' ? v.pick : v.draft;
		};
		const staying = next.map(inner);
		for (const view of this.stack) if (!staying.includes(inner(view))) this.#leave(view);
		this.stack = next;
	}

	#leave(view: View): void {
		if (view.kind === 'place') view.place.stop?.();
		else if (view.kind === 'thread') {
			const { noteId, text } = view.thread;
			if (text.trim()) this.#replies.set(noteId, text);
			else this.#replies.delete(noteId);
		} else if (view.kind === 'write') {
			const draft = view.draft;
			if (!draft.sent && draft.text.trim()) this.#drafts.set(draft.place.key, draft);
			else {
				if (this.#drafts.get(draft.place.key) === draft) this.#drafts.delete(draft.place.key);
				this.#releasePhoto(draft);
			}
		}
	}

	#forgetDrafts(): void {
		for (const draft of this.#drafts.values()) this.#releasePhoto(draft);
		this.#drafts.clear();
		this.#replies.clear();
	}

	/** A note is posting: Close, Back and Escape wait for it. */
	get #posting(): boolean {
		return this.stack.some((v) => v.kind === 'write' && v.draft.posting);
	}

	/** A note is posting: nothing from outside may take its panel away until it is done. */
	get posting(): boolean {
		return this.#posting;
	}

	// ---------- panels ----------

	/** Follows what is tapped in the sky: a place opens its notes; empty sky closes them. */
	follow(selected: { key: string; name: string } | null): void {
		const top = this.view?.kind;
		if (top === 'write' || top === 'pick') return;
		if (!selected) {
			if (this.stack.length > 0) this.#closeAll(false);
			return;
		}
		if (this.place?.key === selected.key) return;
		this.openPlace(selected.key, selected.name, false);
	}

	/**
	 * Opens a place's notes, alone. `select` also picks it in the sky. Null,
	 * and nothing changes, while a note is posting.
	 */
	openPlace(key: string, name: string, select = true): PlaceView | null {
		if (this.#posting) return null;
		const open = this.place;
		if (open?.key === key) {
			this.#setStack([this.stack[0]]);
			return open;
		}
		const place = new PlaceView(key, name);
		this.#setStack([{ kind: 'place', place }]);
		if (select) this.#sky?.select(key);
		void this.#loadPlace(place);
		return place;
	}

	/** Closes every panel and lets go of the place in the sky. */
	close(): void {
		if (this.#posting) return;
		this.#closeAll(true);
	}

	#closeAll(deselect: boolean): void {
		this.#setStack([]);
		this.#sky?.showLinks([]);
		if (deselect) this.#sky?.select(null);
	}

	/** Back one step; closes when nothing is under it. */
	back(): void {
		if (this.#posting) return;
		if (this.stack.length <= 1) return this.close();
		const top = this.stack.at(-1);
		this.#setStack(this.stack.slice(0, -1));
		if (top?.kind === 'write') this.#agreeWithSky();
	}

	/**
	 * Out of Write, where sky taps wait: a place tapped meanwhile opens; with
	 * empty sky tapped, the sky picks the panel's place again.
	 */
	#agreeWithSky(): void {
		const sky = this.#sky;
		const place = this.place;
		if (!sky || !place) return;
		const selected = sky.selected;
		if (!selected) sky.select(place.key);
		else if (selected.key !== place.key) this.openPlace(selected.key, selected.name, false);
	}

	setTab(tab: PlaceTab): void {
		const place = this.place;
		if (!place) return;
		place.tab = tab;
	}

	// ---------- a place's notes ----------

	async #loadPlace(place: PlaceView): Promise<void> {
		const deps = await this.#data();
		if (this.place !== place) return;
		place.stop = deps.watchNotes(
			place.key,
			(note) => {
				if (this.place !== place) return;
				this.#arrive(place, note);
				void this.#extras([note], true).then(() => this.place === place && this.#showLines());
			},
			undefined,
			(noteId) => {
				if (this.place === place) this.#gone(place, noteId);
			},
			(note) => {
				if (this.place === place) this.#removed(note);
			}
		);
		void this.#loadLinkedHere(place);
		await this.#loadPage(place);
	}

	async #loadPage(place: PlaceView, cursor?: string): Promise<void> {
		const deps = await this.#data();
		if (cursor) place.loadingMore = true;
		else place.loading = true;
		place.error = null;
		try {
			const page = await deps.listNotes(place.key, cursor ? { cursor } : {});
			const have = place.notes.map((n) => n.$id);
			const fresh = page.notes.filter((n) => !have.includes(n.$id));
			place.notes = [...place.notes, ...fresh];
			place.total = Math.max(page.total, place.notes.length);
			place.next = page.next;
			await this.#extras(page.notes);
		} catch (e) {
			place.error = noteErrorWords(e, messages.notesNotLoaded);
		} finally {
			place.loading = false;
			place.loadingMore = false;
		}
		if (this.place === place) this.#showLines();
	}

	/** The next page of a place's notes. */
	moreNotes(): Promise<void> {
		const place = this.place;
		if (!place?.next || place.loadingMore) return Promise.resolve();
		return this.#loadPage(place, place.next);
	}

	/** Loads the first page again after it failed. */
	retry(): Promise<void> {
		const place = this.place;
		if (!place) return Promise.resolve();
		if (place.linked === null) void this.#loadLinkedHere(place);
		return this.#loadPage(place);
	}

	async #loadLinkedHere(place: PlaceView): Promise<void> {
		const deps = await this.#data();
		place.linkedError = null;
		try {
			const linked = await deps.linkedHere(place.key);
			for (const { note, link } of linked) {
				this.known.set(note.$id, note);
				const links = this.linksOf.get(note.$id) ?? [];
				if (!links.some((l) => l.$id === link.$id)) this.linksOf.set(note.$id, [...links, link]);
			}
			place.linked = linked;
			await this.#extras(linked.map((l) => l.note));
		} catch (e) {
			place.linkedError = noteErrorWords(e, messages.notesNotLoaded);
			place.linked = place.linked ?? null;
		}
		if (this.place === place) this.#showLines();
	}

	/** Puts a note on top of a place's notes (once) and lights it gold. */
	#arrive(place: PlaceView, note: NoteRow): void {
		this.known.set(note.$id, note);
		if (!place.notes.some((n) => n.$id === note.$id)) {
			place.notes = [note, ...place.notes];
			place.total += 1;
		}
		place.arrived.add(note.$id);
		const fade = setTimeout(() => {
			place.arrived.delete(note.$id);
			this.#fades = this.#fades.filter((f) => f !== fade);
		}, ARRIVED_MS);
		this.#fades.push(fade);
	}

	/** A note taken down: it leaves the place, its count, your notes and any open thread. */
	#gone(place: PlaceView, noteId: string): void {
		place.notes = place.notes.filter((n) => n.$id !== noteId);
		place.total = Math.max(place.notes.length, place.total - 1);
		place.arrived.delete(noteId);
		this.known.delete(noteId);
		this.linksOf.delete(noteId);
		this.replyCounts.delete(noteId);
		if (this.mine) this.mine = this.mine.filter((n) => n.$id !== noteId);
		if (this.carried?.$id === noteId) this.carried = null;
		for (const view of this.stack)
			if (view.kind === 'thread' && view.thread.noteId === noteId)
				view.thread.error = messages.noteGone;
		this.#showLines();
	}

	/**
	 * A note that became a removed note (D-045): it stays where it sits, in the
	 * place and any open thread, with its replies; it leaves your notes and
	 * what you carry, as it is no longer yours and takes no link.
	 */
	#removed(note: NoteRow): void {
		const id = note.$id;
		const swap = (n: NoteRow) => (n.$id === id ? note : n);
		this.known.set(id, note);
		this.linksOf.set(id, []);
		const place = this.place;
		if (place) {
			place.notes = place.notes.map(swap);
			if (place.linked) place.linked = place.linked.filter((l) => l.note.$id !== id);
		}
		if (this.mine) this.mine = this.mine.filter((n) => n.$id !== id);
		if (this.carried?.$id === id) this.carried = null;
		for (const view of this.stack) {
			if (view.kind === 'thread' && view.thread.noteId === id) view.thread.note = note;
			if (view.kind === 'thread')
				view.thread.linkedFrom = view.thread.linkedFrom.filter((n) => n.$id !== id);
		}
		this.#showLines();
	}

	/**
	 * What cards need beside the notes: names, reply counts, links and what
	 * they point at. A note that just arrived `live` keeps no empty link list,
	 * so its links are read again next time.
	 */
	async #extras(notes: readonly NoteRow[], live = false): Promise<void> {
		if (notes.length === 0) return;
		const deps = await this.#data();
		for (const note of notes) this.known.set(note.$id, note);
		const people = this.#people(notes.map((n) => n.authorId));
		const uncounted = notes.filter((n) => !this.replyCounts.has(n.$id)).map((n) => n.$id);
		const counts = (async () => {
			if (uncounted.length === 0) return;
			try {
				const found = await deps.replyCounts(uncounted);
				for (const id of uncounted) this.replyCounts.set(id, found.get(id) ?? 0);
			} catch {
				// a count that did not load shows as Reply
			}
		})();
		const unlinked = notes.filter((n) => !this.linksOf.has(n.$id)).map((n) => n.$id);
		const links = (async () => {
			if (unlinked.length === 0) return;
			try {
				const rows = await deps.linksFromMany(unlinked);
				for (const id of unlinked) {
					const own = rows
						.filter((l) => l.fromNoteId === id)
						.sort((a, b) => a.$createdAt.localeCompare(b.$createdAt));
					if (own.length > 0 || !live) this.linksOf.set(id, own);
				}
			} catch {
				// notes whose links did not load show none
			}
		})();
		await Promise.all([people, counts, links]);
		const targets = notes
			.flatMap((n) => this.linksOf.get(n.$id) ?? [])
			.map((l) => l.toNoteId)
			.filter((id): id is string => !!id && !this.known.has(id));
		if (targets.length > 0) {
			try {
				const found = await deps.getNotes(targets);
				for (const note of found) this.known.set(note.$id, note);
				await this.#people(found.map((n) => n.authorId));
			} catch {
				// a link to a note that did not load reads "a note"
			}
		}
	}

	/** Reads the profiles not yet known; someone with none reads "A traveller". */
	async #people(ids: readonly string[]): Promise<void> {
		const missing = ids
			.filter((id, i) => ids.indexOf(id) === i)
			.filter((id) => !this.profiles.has(id) && !this.#asking.has(id));
		if (missing.length === 0) return;
		const deps = await this.#data();
		for (const id of missing) this.#asking.add(id);
		try {
			const found = await deps.getProfiles(missing);
			for (const id of missing) this.profiles.set(id, found.get(id) ?? null);
		} catch {
			// names that did not load read "A traveller" until asked again
		} finally {
			for (const id of missing) this.#asking.delete(id);
		}
	}

	/** Dotted lines for the open place: its notes' links out, and links in from elsewhere. */
	#showLines(): void {
		const place = this.place;
		if (!place) return;
		const lines = new SvelteMap<string, { from: string; to: string }>();
		const add = (from: string | undefined | null, to: string | undefined | null) => {
			if (from && to && from !== to) lines.set(`${from}>${to}`, { from, to });
		};
		for (const note of place.notes)
			for (const link of this.linksOf.get(note.$id) ?? [])
				add(
					place.key,
					link.toPlace ?? (link.toNoteId ? this.known.get(link.toNoteId)?.place : null)
				);
		for (const { note } of place.linked ?? []) add(note.place, place.key);
		this.#sky?.showLinks([...lines.values()]);
	}

	/** The head of a place's panel: "Star in Lyra", its line "25 ly from the Sun · 12 notes". */
	placeHead(place: PlaceView): { eyebrow: string; line: string } {
		const info = this.#sky?.describe(place.key) ?? null;
		return {
			eyebrow: info ? placeEyebrow(info) : messages.star,
			line: placeLine(info?.lyFromSun ?? null, place.total)
		};
	}

	// ---------- how a note reads ----------

	/** A person's name as notes show it; "You" for yours. */
	nameOf(authorId: string): string {
		if (authorId === this.me?.id) return messages.you;
		return this.profiles.get(authorId)?.name ?? messages.aTraveller;
	}

	#realName(authorId: string): string {
		if (authorId === this.me?.id) return this.me.name;
		return this.profiles.get(authorId)?.name ?? messages.aTraveller;
	}

	/** A person's colour; yours from your profile. */
	hueOf(authorId: string): number {
		if (authorId === this.me?.id) return this.me.hue;
		return this.profiles.get(authorId)?.hue ?? HUES[0];
	}

	/** "Aina's note", "your note", "a note" when it did not load. */
	noteLabel(note: NoteRow | undefined): string {
		if (!note) return messages.aNote;
		if (isRemoved(note)) return messages.aRemovedNote;
		if (note.authorId === this.me?.id) return messages.yourNote;
		return messages.theirNote(this.#realName(note.authorId));
	}

	/** "Aina's note on Vega", "Your note on Vega". */
	noteTitle(note: NoteRow, inline = false): string {
		if (isRemoved(note)) return messages.removedNoteOn(note.placeName);
		if (note.authorId === this.me?.id)
			return inline
				? messages.yourNoteOnInline(note.placeName)
				: messages.yourNoteOn(note.placeName);
		return messages.theirNoteOn(this.#realName(note.authorId), note.placeName);
	}

	/** A note as a row; `when` adds how long ago at its end. */
	noteRow(note: NoteRow, when = true): NoteRowModel {
		return {
			id: note.$id,
			title: this.noteTitle(note),
			sub: messages.quoted(note.text.replace(/\s+/g, ' ')),
			...(when ? { end: ago(note.$createdAt, this.now) } : {})
		};
	}

	#placeName(key: string): string {
		return this.#sky?.describe(key)?.name ?? messages.aPlace;
	}

	/**
	 * A note as a card: `away` when it is shown somewhere other than its place
	 * ("@daniel · on Altair · 5h"); `quote` leaves the handle out ("on Vega · 2h").
	 */
	card(
		note: NoteRow,
		options: { away?: boolean; quote?: boolean; place?: PlaceView | null } = {}
	): NoteCardModel {
		const mine = note.authorId === this.me?.id;
		const profile = this.profiles.get(note.authorId);
		const meta: string[] = [];
		if (!mine && profile && !options.quote) meta.push(messages.handleOf(profile.handle));
		if (options.away || options.quote) meta.push(messages.onPlace(note.placeName));
		meta.push(ago(note.$createdAt, this.now));
		return {
			id: note.$id,
			who: this.nameOf(note.authorId),
			hue: this.hueOf(note.authorId),
			mine,
			meta: messages.facts(meta),
			text: note.text,
			photo: note.photoId
				? {
						src: this.#deps?.photoUrl(note.photoId) ?? '',
						alt: messages.photoBy(this.#realName(note.authorId))
					}
				: null,
			links: (this.linksOf.get(note.$id) ?? []).map((link) =>
				link.toPlace
					? this.#placeName(link.toPlace)
					: this.noteLabel(link.toNoteId ? this.known.get(link.toNoteId) : undefined)
			),
			replies: this.replyCounts.get(note.$id) ?? 0,
			arrived: options.place?.arrived.has(note.$id) ?? false,
			removed: isRemoved(note)
		};
	}

	/** Follows a note's link: a place opens its notes, a note opens its replies. */
	openLink(note: NoteRow, index: number): void {
		const link = (this.linksOf.get(note.$id) ?? [])[index];
		if (!link) return;
		if (link.toPlace) this.openPlace(link.toPlace, this.#placeName(link.toPlace));
		else if (link.toNoteId) this.openThread(this.known.get(link.toNoteId) ?? link.toNoteId);
	}

	// ---------- a note and its replies ----------

	/** Opens a note with its replies, over what is open. */
	openThread(noteOrId: NoteRow | string): ThreadView {
		const id = typeof noteOrId === 'string' ? noteOrId : noteOrId.$id;
		const thread = new ThreadView(id);
		thread.text = this.#replies.get(id) ?? '';
		if (typeof noteOrId !== 'string') thread.note = noteOrId;
		this.#setStack([...this.stack, { kind: 'thread', thread }]);
		void this.#loadThread(thread);
		return thread;
	}

	/**
	 * Reply on a card opens the note and its replies. A guest may read replies
	 * that are there; with none to read, they are asked to sign in.
	 */
	reply(note: NoteRow): void {
		if (!this.me && !this.replyCounts.get(note.$id)) return this.#options.askSignIn();
		this.openThread(note);
	}

	/**
	 * A note opened from away from its place (the feed, a traveller's page):
	 * its place opens, picked in the sky, with the note and its replies on top.
	 */
	openNote(note: NoteRow): ThreadView | null {
		if (!this.openPlace(note.place, note.placeName)) return null;
		return this.openThread(note);
	}

	/** Reply on a card away from its place: as Reply, with the note opened at its place. */
	replyAway(note: NoteRow): void {
		if (!this.me && !this.replyCounts.get(note.$id)) return this.#options.askSignIn();
		this.openNote(note);
	}

	/** Readies cards for notes loaded elsewhere (the feed): names, reply counts, links. */
	prepare(notes: readonly NoteRow[]): Promise<void> {
		return this.#extras(notes);
	}

	async #loadThread(thread: ThreadView): Promise<void> {
		const deps = await this.#data();
		thread.loading = true;
		thread.error = null;
		try {
			const note = thread.note ?? (await deps.getNote(thread.noteId));
			if (!note) {
				thread.error = messages.noteGone;
				return;
			}
			thread.note = note;
			const [page, into] = await Promise.all([
				deps.listReplies(note.$id),
				deps.linksTo(note.$id),
				this.#extras([note])
			]);
			thread.replies = page.replies;
			thread.next = page.next;
			this.replyCounts.set(note.$id, page.total);
			const from = into.length > 0 ? await deps.getNotes(into.map((l) => l.fromNoteId)) : [];
			const order = into.map((l) => l.fromNoteId);
			thread.linkedFrom = [...from].sort((a, b) => order.indexOf(a.$id) - order.indexOf(b.$id));
			for (const n of from) this.known.set(n.$id, n);
			await this.#people([...page.replies.map((r) => r.authorId), ...from.map((n) => n.authorId)]);
		} catch (e) {
			thread.error = noteErrorWords(e, messages.notesNotLoaded);
		} finally {
			thread.loading = false;
		}
	}

	async moreReplies(thread: ThreadView): Promise<void> {
		if (!thread.next) return;
		const deps = await this.#data();
		try {
			const page = await deps.listReplies(thread.noteId, { cursor: thread.next });
			thread.replies = [...thread.replies, ...page.replies];
			thread.next = page.next;
			await this.#people(page.replies.map((r) => r.authorId));
		} catch (e) {
			thread.error = noteErrorWords(e, messages.notesNotLoaded);
		}
	}

	async sendReply(thread: ThreadView): Promise<void> {
		if (!this.me) return this.#options.askSignIn();
		if (thread.sending || thread.closed) return;
		const check = checkReply({ text: thread.text });
		if (!check.ok) {
			thread.sendError =
				check.problems.text === 'text-too-long'
					? messages.replyTooLong([...thread.text.trim()].length)
					: null;
			return;
		}
		const deps = await this.#data();
		thread.sending = true;
		thread.sendError = null;
		try {
			const reply = await deps.postReply({ noteId: thread.noteId, text: check.value.text });
			thread.replies = [...thread.replies, reply];
			thread.text = '';
			this.#replies.delete(thread.noteId);
			this.replyCounts.set(thread.noteId, (this.replyCounts.get(thread.noteId) ?? 0) + 1);
		} catch (e) {
			if (e instanceof DataError && e.code === 'not-signed-in') this.#options.askSignIn();
			if (e instanceof DataError && e.code === 'removed' && thread.note) {
				// removed meanwhile: it shows so, and replying closes
				this.#removed({ ...thread.note, ...REMOVED_NOTE });
				thread.sendError = messages.noteRemovedNoReply;
				return;
			}
			thread.sendError = noteErrorWords(e, messages.replyNotSent);
		} finally {
			thread.sending = false;
		}
	}

	// ---------- write ----------

	/** Write from the HUD: the tapped place, else the one you are beside, else a hint. */
	startWrite(): void {
		if (!this.me) return this.#options.askSignIn();
		const sky = this.#sky;
		const selected = sky?.selected ?? null;
		const near = sky?.nearKey ? sky.describe(sky.nearKey) : null;
		const target = selected ?? (near ? { key: near.key, name: near.name } : null);
		if (!target) return this.say(messages.tapAStarToWrite);
		this.write(target);
	}

	/**
	 * Opens Write for a place, over what is open: the draft closed there this
	 * visit if it had words, else a new one whose first link is a carried note.
	 */
	write(place: { key: string; name: string }): Draft | undefined {
		if (!this.me) {
			this.#options.askSignIn();
			return undefined;
		}
		const top = this.view;
		if (top?.kind === 'write' || top?.kind === 'pick') return top.draft;
		let draft = this.#drafts.get(place.key);
		if (!draft) {
			const fresh = new Draft(place);
			if (this.carried) fresh.link = { kind: 'note', note: this.carried };
			void this.#data().then((deps) => (fresh.noteId ??= deps.newNoteId()));
			draft = fresh;
		}
		this.#drafts.delete(place.key);
		this.#setStack([...this.stack, { kind: 'write', draft }]);
		void this.#loadMine();
		return draft;
	}

	/** A photo picked for the note: checked at once, never uploaded before Post. */
	async pickPhoto(draft: Draft, file: File): Promise<void> {
		const deps = await this.#data();
		this.#releasePhoto(draft);
		draft.photo = { file, url: URL.createObjectURL(file), problem: deps.checkPhoto(file) };
		draft.photoId = null;
		draft.error = null;
	}

	removePhoto(draft: Draft): void {
		this.#releasePhoto(draft);
		draft.photo = null;
		draft.photoId = null;
	}

	/** Lets go of a draft's photo preview. */
	#releasePhoto(draft: Draft): void {
		if (draft.photo) URL.revokeObjectURL(draft.photo.url);
	}

	/** What is wrong with the picked photo, in words. */
	photoError(draft: Draft): string | null {
		return draft.photo?.problem ? photoProblemWords(draft.photo.problem) : null;
	}

	/** The link chip's bold part: "Altair", "Aina's note". */
	choiceLabel(choice: LinkChoice): string {
		return choice.kind === 'place' ? choice.name : this.noteLabel(choice.note);
	}

	/**
	 * Shrinks and uploads the photo (once a draft), then leaves the note under
	 * the draft's one id. When it cannot tell if the note went up, the draft,
	 * its id and the photo stay for another try that cannot post twice; only
	 * a definite refusal takes the photo down.
	 */
	async post(draft: Draft): Promise<NoteRow | null> {
		if (!this.me) {
			this.#options.askSignIn();
			return null;
		}
		const check = checkNote({ text: draft.text, placeName: draft.place.name });
		if (!check.ok || draft.posting || draft.photo?.problem) return null;
		const deps = await this.#data();
		draft.posting = true;
		draft.error = null;
		const noteId = (draft.noteId ??= deps.newNoteId());
		const link = draft.link;
		try {
			if (draft.photo && !draft.photoId)
				draft.photoId = await deps.uploadPhoto(await deps.shrinkPhoto(draft.photo.file));
		} catch (e) {
			draft.posting = false;
			if (e instanceof DataError && e.code === 'not-signed-in') this.#options.askSignIn();
			draft.error = noteErrorWords(e, messages.noteNotPosted);
			return null;
		}
		const photoId = draft.photo ? draft.photoId : null;
		try {
			const posted = await deps.postNote({
				noteId,
				place: draft.place.key,
				placeName: check.value.placeName,
				text: check.value.text,
				...(photoId ? { photoId } : {}),
				...(link
					? { link: link.kind === 'note' ? { toNoteId: link.note.$id } : { toPlace: link.key } }
					: {})
			});
			this.#posted(draft, posted);
			return posted.note;
		} catch (e) {
			if (outcomeUnknown(e)) {
				draft.error = messages.noteMaybePosted;
				return null;
			}
			if (draft.photoId) {
				await deps.deletePhoto(draft.photoId).catch(() => undefined);
				draft.photoId = null;
			}
			if (e instanceof DataError && e.code === 'not-signed-in') this.#options.askSignIn();
			if (e instanceof DataError && e.code === 'not-found' && link?.kind === 'note') {
				draft.link = null;
				if (this.carried?.$id === link.note.$id) this.carried = null;
				draft.error = messages.linkedNoteGone;
				return null;
			}
			if (e instanceof DataError && e.code === 'removed' && link?.kind === 'note') {
				draft.link = null;
				if (this.carried?.$id === link.note.$id) this.carried = null;
				draft.error = messages.noteRemovedNoLink;
				return null;
			}
			draft.error = noteErrorWords(e, messages.noteNotPosted);
			return null;
		} finally {
			draft.posting = false;
		}
	}

	#posted(draft: Draft, { note, link }: { note: NoteRow; link: LinkRow | null }): void {
		draft.sent = true;
		draft.posting = false;
		// its words and its used id must never come back as a draft
		if (this.#drafts.get(draft.place.key) === draft) this.#drafts.delete(draft.place.key);
		const used = draft.link;
		if (used?.kind === 'note') {
			this.known.set(used.note.$id, used.note);
			if (this.carried?.$id === used.note.$id) this.carried = null;
		}
		this.linksOf.set(note.$id, link ? [link] : []);
		this.replyCounts.set(note.$id, 0);
		this.known.set(note.$id, note);
		if (this.mine) this.mine = [note, ...this.mine];
		const place = this.openPlace(draft.place.key, draft.place.name);
		if (place) this.#arrive(place, note);
		this.#showLines();
		this.say(messages.noteLeftOn(draft.place.name));
		this.#options.posted?.();
	}

	// ---------- link this note to (3.7) ----------

	openPick(draft: Draft): void {
		const pick: PickView = new PickView(() => this.#searchMine(() => pick.query, null));
		pick.selected = draft.link;
		this.#setStack([...this.stack, { kind: 'pick', draft, pick }]);
		void this.#loadMine();
	}

	choose(pick: PickView, choice: LinkChoice): void {
		pick.selected = sameChoice(pick.selected, choice) ? null : choice;
	}

	isChosen(pick: PickView, choice: LinkChoice): boolean {
		return sameChoice(pick.selected, choice);
	}

	/** Done: the pick becomes the note's link. */
	pickDone(draft: Draft, pick: PickView): void {
		draft.link = pick.selected;
		this.back();
	}

	/** No link: the note links to nothing. */
	pickNone(draft: Draft): void {
		draft.link = null;
		this.back();
	}

	/** What Link this note to offers: the carried note, places passed or found, your notes. */
	pickLists(
		draft: Draft,
		pick: PickView
	): { pickedUp: NoteRow | null; passed: PlaceInfo[]; places: PlaceInfo[]; notes: NoteRow[] } {
		const sky = this.#sky;
		const here = draft.place.key;
		const query = pick.query.trim();
		const mine = this.mine ?? [];
		if (!query) {
			const passed = (sky?.passed ?? [])
				.filter((key) => key !== here)
				.map((key) => sky?.describe(key) ?? null)
				.filter((p): p is PlaceInfo => p !== null);
			return { pickedUp: this.carried, passed, places: [], notes: mine.slice(0, LIST_ROWS) };
		}
		const places = (sky?.findPlaces(query, PLACES_FOUND) ?? []).filter((p) => p.key !== here);
		return {
			pickedUp: null,
			passed: [],
			places,
			notes: mine.filter((n) => matches(n, query)).slice(0, LIST_ROWS)
		};
	}

	/** "Star in Lyra", and how far for a place found by a search. */
	placeSub(place: PlaceInfo, far = false): string {
		const parts = [placeEyebrow(place)];
		if (far && place.lyFromSun > 0) parts.push(placeLine(place.lyFromSun, 0));
		return messages.facts(parts);
	}

	// ---------- link a note (3.5, 3.6) ----------

	/** Link on a card: a guest is asked to sign in, anyone else gets Link to this note. */
	link(note: NoteRow): void {
		if (isRemoved(note)) return;
		if (!this.me) return this.#options.askSignIn();
		const link: LinkView = new LinkView(note, () =>
			this.#searchMine(
				() => link.query,
				() => link.excluded
			)
		);
		this.#setStack([...this.stack, { kind: 'link', link }]);
		void this.#people([note.authorId]);
		void this.#loadLink(link);
	}

	async #loadLink(link: LinkView): Promise<void> {
		const deps = await this.#data();
		try {
			const [into, out] = await Promise.all([
				deps.linksTo(link.target.$id),
				deps.linksFrom(link.target.$id),
				this.#loadMine()
			]);
			link.excluded = new SvelteSet([
				link.target.$id,
				...into.map((l) => l.fromNoteId),
				...out.map((l) => l.toNoteId).filter((id): id is string => !!id)
			]);
		} catch (e) {
			link.excluded = new SvelteSet([link.target.$id]);
			link.error = noteErrorWords(e, messages.notesNotLoaded);
		}
	}

	/** Your notes that can link to the note, narrowed by the search. */
	linkable(link: LinkView): NoteRow[] {
		if (!this.mine || !link.excluded) return [];
		const excluded = link.excluded;
		return this.mine
			.filter((n) => !excluded.has(n.$id) && matches(n, link.query))
			.slice(0, LIST_ROWS);
	}

	/** Link my next note: carries this note (one at a time) and closes the panels. */
	carry(note: NoteRow): void {
		this.carried = note;
		this.close();
	}

	drop(): void {
		this.carried = null;
	}

	/** Links one of your notes to the note at once. */
	async linkFrom(link: LinkView, from: NoteRow): Promise<void> {
		if (!this.me) return this.#options.askSignIn();
		if (link.busy) return;
		const deps = await this.#data();
		link.busy = true;
		link.error = null;
		try {
			const row = await deps.linkNotes({ fromNoteId: from.$id, toNoteId: link.target.$id });
			this.known.set(link.target.$id, link.target);
			this.linksOf.set(from.$id, [...(this.linksOf.get(from.$id) ?? []), row]);
			this.back();
			this.#showLines();
			this.say(messages.linkedDone);
		} catch (e) {
			link.error =
				e instanceof DataError && e.code === 'removed'
					? messages.noteRemovedNoLink
					: noteErrorWords(e, messages.linkNotMade, { links: true });
		} finally {
			link.busy = false;
		}
	}

	/** The carried note in the HUD's words: "Your next note links to <b>Aina's note on Vega</b>". */
	carryText(): { before: string; strong: string; after: string } | null {
		if (!this.carried) return null;
		const MARK = '\u0000';
		const [before, after] = messages.nextNoteLinksTo(MARK).split(MARK);
		return { before, strong: this.noteTitle(this.carried, true), after };
	}

	async #loadMine(): Promise<NoteRow[]> {
		const me = this.me;
		if (!me) return [];
		if (this.mine) return this.mine;
		this.#mineLoading ??= (async () => {
			const deps = await this.#data();
			const notes: NoteRow[] = [];
			let cursor: string | undefined;
			do {
				const page = await deps.listNotesBy(me.id, cursor ? { cursor } : {});
				notes.push(...page.notes);
				cursor = page.next ?? undefined;
			} while (cursor && notes.length < MINE_MAX);
			this.#mineNext = cursor ?? null;
			this.mine = notes;
			return this.mine;
		})().finally(() => (this.#mineLoading = null));
		return this.#mineLoading;
	}

	/**
	 * Reads on through your notes, a page at a time, until the search (as it
	 * stands each time) finds a list's worth or none are left.
	 */
	#searchMine(query: () => string, excluded: (() => ReadonlySet<string> | null) | null): void {
		const enough = () => {
			const q = query();
			if (!q.trim()) return true;
			const skip = excluded?.() ?? null;
			const found = (this.mine ?? []).filter((n) => !skip?.has(n.$id) && matches(n, q));
			return found.length >= LIST_ROWS;
		};
		const me = this.me;
		// nothing to look for, already looking, or every note read
		if (!me || this.#mineSearch || enough() || (this.mine && !this.#mineNext)) return;
		let read = false;
		this.#mineSearch = (async () => {
			await this.#loadMine();
			const deps = await this.#data();
			while (!enough() && this.#mineNext && this.me?.id === me.id) {
				const page = await deps.listNotesBy(me.id, { cursor: this.#mineNext });
				const have = (this.mine ?? []).map((n) => n.$id);
				this.mine = [...(this.mine ?? []), ...page.notes.filter((n) => !have.includes(n.$id))];
				this.#mineNext = page.next;
			}
			read = true;
		})()
			.catch(() => undefined)
			.finally(() => {
				this.#mineSearch = null;
				// the words may have changed after the last look
				if (read) this.#searchMine(query, excluded);
			});
	}

	// ---------- delete your note (3.13) ----------

	/**
	 * Asks before deleting your note, reading first whether anyone else
	 * replied: then it stays as a removed note, else it goes with all on it.
	 */
	async askDelete(note: NoteRow): Promise<void> {
		const me = this.me;
		if (!me || note.authorId !== me.id || isRemoved(note)) return;
		const asking = new DeleteNote(note);
		this.deleting = asking;
		const deps = await this.#data();
		try {
			const others = await deps.repliesToMany([note.$id], me.id);
			if (this.deleting === asking) asking.answered = others.some((r) => r.authorId !== me.id);
		} catch {
			// not known: it asks as for a note with replies, the server decides
			if (this.deleting === asking) asking.answered = (this.replyCounts.get(note.$id) ?? 0) > 0;
		}
	}

	/** Keep it: the dialog closes and nothing changes. */
	cancelDelete(): void {
		if (this.deleting?.busy) return;
		this.deleting = null;
	}

	/**
	 * Deletes the note being asked about. Removed (others replied): it stays
	 * where it sits as a removed note. Gone: it leaves its place, and a thread
	 * open on it closes. Refused: the dialog stays and says why.
	 */
	async confirmDelete(): Promise<void> {
		const asking = this.deleting;
		if (!asking || asking.busy) return;
		const deps = await this.#data();
		const note = asking.note;
		asking.busy = true;
		asking.error = null;
		try {
			const { removed } = await deps.deleteNote(note.$id);
			this.deleting = null;
			const now: NoteRow | null = removed ? { ...note, ...REMOVED_NOTE } : null;
			if (now) {
				this.#removed(now);
				this.say(messages.noteRemovedDone);
			} else {
				const place = this.place;
				if (place?.notes.some((n) => n.$id === note.$id)) this.#gone(place, note.$id);
				else this.#forget(note.$id);
				const keep = this.stack.filter(
					(v) => !(v.kind === 'thread' && v.thread.noteId === note.$id)
				);
				if (keep.length !== this.stack.length) this.#setStack(keep);
				this.say(messages.noteDeleted);
			}
			this.#options.deleted?.(note.$id, now);
		} catch (e) {
			if (e instanceof DataError && e.code === 'not-signed-in') this.#options.askSignIn();
			asking.error = noteErrorWords(e, messages.noteNotDeleted);
		} finally {
			asking.busy = false;
		}
	}

	/** A note gone from somewhere other than the open place: what is known of it goes. */
	#forget(noteId: string): void {
		this.known.delete(noteId);
		this.linksOf.delete(noteId);
		this.replyCounts.delete(noteId);
		if (this.mine) this.mine = this.mine.filter((n) => n.$id !== noteId);
		if (this.carried?.$id === noteId) this.carried = null;
	}

	// ---------- you ----------

	/** Signed out: the carried note and your notes go, and so do panels only you could open. */
	signedOut(): void {
		this.carried = null;
		this.deleting = null;
		this.mine = null;
		this.#mineNext = null;
		const keep = this.stack.findIndex(
			(v) => v.kind === 'write' || v.kind === 'pick' || v.kind === 'link'
		);
		if (keep !== -1) this.#setStack(this.stack.slice(0, keep));
		this.#forgetDrafts();
		if (keep !== -1 && this.stack.length === 0) this.close();
	}

	/** Shows a passing message for TOAST_MS. */
	say(text: string): void {
		clearTimeout(this.#toastTimer);
		this.toast = text;
		this.#toastTimer = setTimeout(() => (this.toast = null), TOAST_MS);
	}
}
