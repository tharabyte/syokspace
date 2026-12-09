// You, Your notes (5.2, 3.12): your notes and your replies together, newest
// first. Each is read in pages of its own; nothing shows that is older than
// what is still unread of either, so the two never fall out of order, and More
// reads on the list that holds them back. A reply whose note is gone is left
// out, and so is a reply under a note of your own (it is read there).
import type { MyReply, MyReplyPage, NotePage } from '#lib/data/notes.ts';
import type { NoteRow } from '#lib/data/types.ts';
import type { IconName } from '#lib/components/types.ts';
import { messages } from '#lib/i18n/messages.ts';
import { isRemoved } from '#lib/note.ts';
import { stationIdOf } from '#lib/station.ts';
import { ago, noteErrorWords } from './noteWords.ts';

export type MyNotesDeps = {
	listNotesBy: (authorId: string, options?: { cursor?: string }) => Promise<NotePage>;
	listMyReplies: (options?: { cursor?: string }) => Promise<MyReplyPage>;
};

async function loadDeps(): Promise<MyNotesDeps> {
	const notes = await import('#lib/data/notes.ts');
	return { listNotesBy: notes.listNotesBy, listMyReplies: notes.listMyReplies };
}

/** One line of Your notes: a note of yours, or a reply of yours with its note. */
export type MyItem =
	| { id: string; kind: 'note'; at: string; note: NoteRow }
	| { id: string; kind: 'reply'; at: string; note: NoteRow; text: string };

export type MyRow = {
	id: string;
	mark: 'star' | 'station' | 'reply';
	icon: IconName;
	title: string;
	sub: string;
	end: string;
};

export class MyNotes {
	notes = $state.raw<NoteRow[]>([]);
	replies = $state.raw<MyReply[]>([]);
	#notesNext = $state<string | null>(null);
	#repliesNext = $state<string | null>(null);
	loading = $state(true);
	loadingMore = $state(false);
	error = $state<string | null>(null);

	readonly #me: string;
	readonly #prepare: (notes: NoteRow[]) => Promise<void>;
	#deps: MyNotesDeps | null;
	readonly #load: () => Promise<MyNotesDeps>;

	constructor(options: {
		/** Your user id. */
		me: string;
		/** Readies names for the notes your replies are on. */
		prepare?: (notes: NoteRow[]) => Promise<void>;
		deps?: MyNotesDeps;
	}) {
		this.#me = options.me;
		this.#prepare = options.prepare ?? (() => Promise.resolve());
		this.#deps = options.deps ?? null;
		this.#load = options.deps ? () => Promise.resolve(options.deps!) : loadDeps;
	}

	/** Either list has more to read. */
	get more(): boolean {
		return this.#notesNext !== null || this.#repliesNext !== null;
	}

	/** The oldest moment shown: past it, a list still unread could hold something newer. */
	get #cutoff(): string | null {
		const held = [
			this.#notesNext ? this.notes.at(-1)?.$createdAt : undefined,
			this.#repliesNext ? this.replies.at(-1)?.reply.$createdAt : undefined
		].filter((at): at is string => !!at);
		return held.length === 0 ? null : held.reduce((a, b) => (a > b ? a : b));
	}

	/** What shows, newest first. */
	get items(): MyItem[] {
		const cutoff = this.#cutoff;
		const items: MyItem[] = [
			...this.notes.map((note) => ({
				id: `note:${note.$id}`,
				kind: 'note' as const,
				at: note.$createdAt,
				note
			})),
			...this.replies.flatMap(({ reply, note }) =>
				note && note.authorId !== this.#me
					? [
							{
								id: `reply:${reply.$id}`,
								kind: 'reply' as const,
								at: reply.$createdAt,
								note,
								text: reply.text
							}
						]
					: []
			)
		];
		return items
			.filter((i) => !cutoff || i.at >= cutoff)
			.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
	}

	/** The note a line opens: the note itself, or the one the reply is on. */
	noteOf(id: string): NoteRow | null {
		return this.items.find((i) => i.id === id)?.note ?? null;
	}

	/** A line as a row: "Your note on Deneb", "Your reply to Siti on Betelgeuse". */
	row(item: MyItem, now: number, nameOf: (userId: string) => string): MyRow {
		const end = ago(item.at, now);
		const note = item.note;
		if (item.kind === 'reply')
			return {
				id: item.id,
				mark: 'reply',
				icon: 'reply',
				title: isRemoved(note)
					? messages.yourReplyToRemoved(note.placeName)
					: messages.yourReplyTo(nameOf(note.authorId), note.placeName),
				sub: messages.quoted(item.text.replace(/\s+/g, ' ')),
				end
			};
		const station = stationIdOf(note.place) !== null;
		return {
			id: item.id,
			mark: station ? 'station' : 'star',
			icon: station ? 'station' : 'place',
			title: messages.yourNoteOn(note.placeName),
			sub: station ? messages.station : messages.quoted(note.text.replace(/\s+/g, ' ')),
			end
		};
	}

	/** Reads the newest of both. */
	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const deps = (this.#deps ??= await this.#load());
			const [notes, replies] = await Promise.all([
				deps.listNotesBy(this.#me, {}),
				deps.listMyReplies({})
			]);
			await this.#named(replies.replies);
			this.notes = notes.notes;
			this.#notesNext = notes.next;
			this.replies = replies.replies;
			this.#repliesNext = replies.next;
		} catch (e) {
			this.error = noteErrorWords(e, messages.notesNotLoaded);
		} finally {
			this.loading = false;
		}
	}

	/** Reads on the list that holds the rest back (its oldest is the newest such). */
	async readMore(): Promise<void> {
		if (this.loading || this.loadingMore || !this.more) return;
		const cutoff = this.#cutoff;
		const notesHold = !!this.#notesNext && this.notes.at(-1)?.$createdAt === cutoff;
		this.loadingMore = true;
		this.error = null;
		try {
			const deps = (this.#deps ??= await this.#load());
			if (notesHold) {
				const page = await deps.listNotesBy(this.#me, { cursor: this.#notesNext! });
				const have = this.notes.map((n) => n.$id);
				this.notes = [...this.notes, ...page.notes.filter((n) => !have.includes(n.$id))];
				this.#notesNext = page.next;
			} else {
				const page = await deps.listMyReplies({ cursor: this.#repliesNext! });
				await this.#named(page.replies);
				const have = this.replies.map((r) => r.reply.$id);
				this.replies = [
					...this.replies,
					...page.replies.filter((r) => !have.includes(r.reply.$id))
				];
				this.#repliesNext = page.next;
			}
		} catch (e) {
			this.error = noteErrorWords(e, messages.notesNotLoaded);
		} finally {
			this.loadingMore = false;
		}
	}

	/** Tries again: More where it stopped, else from the top. */
	retry(): Promise<void> {
		return this.notes.length + this.replies.length > 0 && this.more ? this.readMore() : this.load();
	}

	/** A note deleted (`removed` null) or now a removed note: its line and the replies on it follow. */
	forget(noteId: string, removed: NoteRow | null): void {
		this.notes = this.notes.filter((n) => n.$id !== noteId);
		this.replies = removed
			? this.replies.map((r) => (r.note?.$id === noteId ? { ...r, note: removed } : r))
			: this.replies.filter((r) => r.note?.$id !== noteId);
	}

	async #named(replies: MyReply[]): Promise<void> {
		const notes = replies.flatMap((r) => (r.note ? [r.note] : []));
		if (notes.length > 0) await this.#prepare(notes);
	}
}
