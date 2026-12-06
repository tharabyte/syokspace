// One panel at a time over the sky: the search results, the Notes feed, a
// traveller's page, You, Settings (and its steps: Controls, Credits, Watched
// places), Letters (a letter you sent, Write a letter), or the
// notes panels (a place or a station, a note, Write...).
// Opening one puts the others away. The notes panels keep their own rules:
// a draft closed this way is kept for its place, and nothing closes them
// while a note is posting.
import type { FeedView } from './feed.svelte.ts';
import type { LetterDraft, SentView } from './letters.svelte.ts';
import type { TravellerView } from './traveller.svelte.ts';
import type { WatchedList } from './watched.svelte.ts';

/** A panel beside the sky that is not one of the notes panels. */
export type Side =
	| { kind: 'you' }
	| { kind: 'settings'; step: 'main' | 'controls' | 'credits' }
	| { kind: 'settings'; step: 'watched'; watched: WatchedList }
	| { kind: 'feed'; feed: FeedView }
	| { kind: 'traveller'; traveller: TravellerView }
	| { kind: 'letters' }
	| { kind: 'letter'; view: SentView }
	| { kind: 'write-letter'; draft: LetterDraft };

/** The parts of the notes session the panels use. */
export interface PanelsNotes {
	/** The notes panel on top, if any. */
	readonly view: object | null;
	/** A note is posting: its panel stays until it is done. */
	readonly posting: boolean;
	/** Closes the notes panels; does nothing while a note is posting. */
	close(): void;
}

/** The parts of the search the panels use. */
export interface PanelsSearch {
	readonly open: boolean;
	close(): void;
}

export class Panels {
	side = $state.raw<Side | null>(null);

	#notes: () => PanelsNotes;
	#search: () => PanelsSearch;

	constructor(options: { notes: () => PanelsNotes; search: () => PanelsSearch }) {
		this.#notes = options.notes;
		this.#search = options.search;
	}

	/** Opens a side panel alone. False when the notes panels could not close (a note posting). */
	show(side: Side): boolean {
		this.#search().close();
		const notes = this.#notes();
		if (notes.view) notes.close();
		if (notes.view) return false;
		this.side = side;
		return true;
	}

	/**
	 * Opens something in the notes panels from outside them (a place picked
	 * in search): `open` does it and says if it did. Refused while a note is
	 * posting, leaving everything (the search too) as it was.
	 */
	openNotes(open: () => boolean): boolean {
		if (this.#notes().posting) return false;
		if (!open()) return false;
		this.notesOpened();
		return true;
	}

	/** The side panel of that kind closes if it is open, else opens alone. */
	toggle(side: Side): boolean {
		if (this.side?.kind === side.kind) {
			this.side = null;
			return false;
		}
		return this.show(side);
	}

	closeSide(): void {
		this.side = null;
	}

	/** A notes panel opened (a place tapped, a note opened): the rest go. */
	notesOpened(): void {
		this.side = null;
		const search = this.#search();
		if (search.open) search.close();
	}

	/** The search results opened: the rest go. */
	searchOpened(): void {
		this.side = null;
		const notes = this.#notes();
		if (notes.view) notes.close();
	}
}
