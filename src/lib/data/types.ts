import type { Models } from 'appwrite';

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

export type StationVisibility = 'public' | 'private';

export type StationRow = Models.Row & {
	name: string;
	place: string;
	model: string;
	hue: number;
	visibility: StationVisibility;
	founderId: string;
};

export type StationRole = 'founder' | 'member';

export type StationMemberRow = Models.Row & {
	stationId: string;
	userId: string;
	role: StationRole;
	joinedAt: string;
};

/** The envelope: who, where and when it opens. The words are in LetterBodyRow. */
export type LetterRow = Models.Row & {
	stationId: string;
	fromId: string;
	toId: string;
	opensAt: string;
	openedAt: string | null;
};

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
