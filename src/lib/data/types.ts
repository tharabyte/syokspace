import type { Models } from 'appwrite';
import type { StationModel, StationRole, StationVisibility } from '../station.ts';

// One row type per table in appwrite/appwrite.config.json (docs/data-model.md).
// Optional columns are `| null`, as Appwrite returns them. Times are ISO strings.
// Place columns hold place keys (see places.ts), never coordinates.

/** Row id is the person's user id. */
export type ProfileRow = Models.Row & {
	handle: string;
	name: string;
	hue: number;
	ship: string;
	showPath: boolean;
};

export type NoteRow = Models.Row & {
	authorId: string;
	place: string;
	placeName: string;
	text: string;
	photoId: string | null;
	editedAt: string | null;
	/**
	 * A removed note (D-045): its writer deleted it, or their account, after
	 * someone else replied. Its text is empty, its photo gone and its authorId
	 * NO_LONGER_HERE; its replies stay. Null or missing on notes from before
	 * the column: read it with isRemoved().
	 */
	removed?: boolean | null;
};

/** Words only: replies have no photo column. */
export type ReplyRow = Models.Row & {
	noteId: string;
	authorId: string;
	text: string;
};

/** Points at another note or at a place, one of the two. */
export type LinkRow = Models.Row & {
	fromNoteId: string;
	toNoteId: string | null;
	toPlace: string | null;
	authorId: string;
};

export type { StationModel, StationRole, StationVisibility };

/** Its notes are at the place `st:<$id>`; its hue is its founder's at founding. */
export type StationRow = Models.Row & {
	name: string;
	/** The sky place it sits at, never another station. */
	place: string;
	model: StationModel;
	hue: number;
	visibility: StationVisibility;
	founderId: string;
};

/** Row id fixed by station and person. Invited rows have no joinedAt until accepted. */
export type StationMemberRow = Models.Row & {
	stationId: string;
	userId: string;
	role: StationRole;
	joinedAt: string | null;
};

/** The envelope: who, where and when it opens. The words are in LetterBodyRow. */
export type LetterRow = Models.Row & {
	stationId: string;
	fromId: string;
	toId: string;
	opensAt: string;
	openedAt: string | null;
};

/** Row id is its letter's. Readable by the recipient only once they open the letter. */
export type LetterBodyRow = Models.Row & {
	letterId: string;
	text: string;
	photoId: string | null;
};

/** Yours by its permissions: the row holds no user id a client could set. */
export type WatchRow = Models.Row & {
	place: string;
};

export type ReportTarget = 'note' | 'reply';

export type ReportRow = Models.Row & {
	targetType: ReportTarget;
	targetId: string;
	reporterId: string;
	reason: string;
};
