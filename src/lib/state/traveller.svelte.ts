// A traveller's page (5.1, as far as M4 goes): who they are, since when they
// fly, and their notes, newest first. No bio, no Follow ship, no letters yet.
import type { NotePage } from '#lib/data/notes.ts';
import type { NoteRow, ProfileRow } from '#lib/data/types.ts';
import { messages } from '#lib/i18n/messages.ts';
import { ago, noteErrorWords } from './noteWords.ts';

export type TravellerDeps = {
	listNotesBy: (authorId: string, options?: { cursor?: string }) => Promise<NotePage>;
};

async function loadDeps(): Promise<TravellerDeps> {
	const notes = await import('#lib/data/notes.ts');
	return { listNotesBy: notes.listNotesBy };
}

/** "flying since Nov 2026", from when their profile was made. */
export function flyingSince(iso: string): string {
	const month = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(
		Date.parse(iso)
	);
	return messages.flyingSince(month);
}

export class TravellerView {
	readonly profile: ProfileRow;
	notes = $state.raw<NoteRow[]>([]);
	next = $state<string | null>(null);
	loading = $state(true);
	loadingMore = $state(false);
	error = $state<string | null>(null);

	#deps: TravellerDeps | null;
	#load: () => Promise<TravellerDeps>;

	constructor(profile: ProfileRow, deps?: TravellerDeps | (() => Promise<TravellerDeps>)) {
		this.profile = profile;
		const given = deps ?? loadDeps;
		this.#deps = typeof given === 'function' ? null : given;
		this.#load = typeof given === 'function' ? given : () => Promise.resolve(given);
	}

	/** "@aina · flying since Nov 2026". */
	get line(): string {
		return messages.facts([
			messages.handleOf(this.profile.handle),
			flyingSince(this.profile.$createdAt)
		]);
	}

	/** Reads their newest notes. */
	load(): Promise<void> {
		this.notes = [];
		this.next = null;
		return this.#read();
	}

	/** Tries again after a read failed: a failed More goes on from where it stopped. */
	retry(): Promise<void> {
		if (this.notes.length > 0 && this.next) return this.#read(this.next);
		return this.load();
	}

	/** Reads on from where it left off. */
	more(): Promise<void> {
		if (!this.next || this.loading || this.loadingMore) return Promise.resolve();
		return this.#read(this.next);
	}

	async #read(cursor?: string): Promise<void> {
		if (cursor) this.loadingMore = true;
		else this.loading = true;
		this.error = null;
		try {
			this.#deps ??= await this.#load();
			const page = await this.#deps.listNotesBy(this.profile.$id, cursor ? { cursor } : {});
			const have = this.notes.map((n) => n.$id);
			this.notes = [...this.notes, ...page.notes.filter((n) => !have.includes(n.$id))];
			this.next = page.next;
		} catch (e) {
			this.error = noteErrorWords(e, messages.notesNotLoaded);
		} finally {
			this.loading = false;
			this.loadingMore = false;
		}
	}

	/** A note as a row: where, the words quoted on one line, how long ago. */
	row(note: NoteRow, now: number): { id: string; title: string; sub: string; end: string } {
		return {
			id: note.$id,
			title: note.placeName,
			sub: messages.quoted(note.text.replace(/\s+/g, ' ')),
			end: ago(note.$createdAt, now)
		};
	}
}
