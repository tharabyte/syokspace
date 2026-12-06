// Fn notes, as pure logic: what to answer and what to write for one call.
// main.ts wires it to the runtime, TablesDB and Storage; tests pass a fake store.
// The caller is only ever the user id the runtime sets (x-appwrite-user-id),
// never anything in the body.
//
// Actions (POST, JSON body with `action`):
//   note   { noteId, place, placeName, text, photoId?, link?: { toNoteId } | { toPlace } }
//   reply  { noteId, text }
//   link   { fromNoteId, toNoteId } | { fromNoteId, toPlace }
// Answers: 200 with what was written; 400 invalid with problems (link:
// 'link-private' for a link touching a private station); 401; 403 not-allowed
// (a photo or a note that is not yours, a photo already on a note, a note id
// someone else wrote under, a station you are not a member of); 404 not-found
// (a note, photo or station); 405; 409 linked; 429 too-many (with nextAt for
// notes a day); 500 unknown, the cause only in the log.
//
// Places are sky places or stations (`st:<id>`). Writing at a station (a
// note, a reply to a note there, a link from a note there or to its place)
// needs its founder or a member; invited people only read it. At a public
// station rows are read by anyone; at a private one each member and the
// founder get a read, and Fn people (/stations) keeps those current as people come and
// go. A private station's notes are never linked, from or to, so their words
// never show elsewhere.
//
// A note is written last, under the id the app made once per draft, so a run
// cut short leaves no half-written note and the same request sent again
// finishes the job or hands back what is there. Link rows take an id fixed by
// what they join, so a duplicate, or a link back the other way, collides in
// Appwrite itself (docs/data-model.md).
import { createHash } from 'node:crypto';
import { LINKS_PER_NOTE, NOTES_PER_DAY, PLACE_KEY_MAX } from './shared/limits.ts';
import { checkNote, checkReply, isAppwriteId } from './shared/note.ts';
import { parsePlace } from './shared/places.ts';
import { canWriteAt, stationIdOf } from './shared/station.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Notes read when counting a day again after writing: far more than parallel runs can add. */
const RECOUNT_READ = 100;

/**
 * The one permission every note, reply, link and attached photo gets: anyone
 * may read it. Nothing grants update or delete, so only this function can.
 */
export const PUBLIC_READ = 'read("any")';

/** A read for one person, as Appwrite writes it. */
export const readFor = (userId: string) => `read("user:${userId}")`;

/** The right a signed-in person's own upload carries, and nobody else's does. */
export const ownerDelete = (userId: string) => `delete("user:${userId}")`;

/**
 * The name a photo takes when it is made public for a note: which draft and
 * whose. A run cut short after this step can then be finished by sending the
 * same note again, though the photo no longer carries its owner's delete right.
 */
export const attachedPhotoName = (noteId: string, userId: string) =>
	`note-${noteId}-by-${userId}.jpg`;

export type NotesRequest = {
	method: string;
	/** From the x-appwrite-user-id header; empty for a guest. */
	userId: string;
	bodyText: string;
};

export type Answer = { status: number; body: Record<string, unknown> };

/** A row as the store hands it back. */
export type StoredRow = { $id: string; $createdAt: string } & Record<string, unknown>;
/** A photo file: its id, name and permissions. */
export type StoredFile = { $id: string; name: string; $permissions: string[] };

export type NoteData = {
	authorId: string;
	place: string;
	placeName: string;
	text: string;
	photoId: string | null;
};
export type ReplyData = { noteId: string; authorId: string; text: string };
export type LinkData = {
	fromNoteId: string;
	toNoteId: string | null;
	toPlace: string | null;
	authorId: string;
};

export type NotesStore = {
	/** Up to `limit` of this author's notes made after `since`, newest first. */
	recentNotesBy(authorId: string, since: string, limit: number): Promise<StoredRow[]>;
	/** The note with this id, or null. */
	getNote(id: string): Promise<StoredRow | null>;
	/** Writes a note under this id; null when a note with this id is already there. */
	createNote(id: string, data: NoteData, permissions: string[]): Promise<StoredRow | null>;
	deleteNote(id: string): Promise<void>;
	createReply(data: ReplyData, permissions: string[]): Promise<StoredRow>;
	/** Every link made from this note. */
	linksFrom(noteId: string): Promise<StoredRow[]>;
	/** The link with this id, or null. */
	getLink(id: string): Promise<StoredRow | null>;
	/** Writes a link under this id; null when a link with this id is already there. */
	createLink(id: string, data: LinkData, permissions: string[]): Promise<StoredRow | null>;
	deleteLink(id: string): Promise<void>;
	/** Replaces the reads of a note or a reply; one already gone counts as done. */
	setReads(table: 'notes' | 'replies', id: string, permissions: string[]): Promise<void>;
	/** The station with this id, or null. */
	getStation(id: string): Promise<StoredRow | null>;
	/** Every member row of a station: its founder, members and invited people. */
	membersOf(stationId: string): Promise<StoredRow[]>;
	/** The photo with this id in the photos bucket, or null. */
	getPhoto(id: string): Promise<StoredFile | null>;
	/** Replaces the photo's name and permissions with these. */
	updatePhoto(id: string, change: { name: string; permissions: string[] }): Promise<void>;
};

export type Deps = {
	store: NotesStore;
	now: () => Date;
	logError: (message: string) => void;
};

type Target = { toNoteId: string; toPlace: null } | { toNoteId: null; toPlace: string };
type Problems = Record<string, string>;

const invalid = (problems: Problems): Answer => ({
	status: 400,
	body: { error: 'invalid', problems }
});
const NOT_FOUND: Answer = { status: 404, body: { error: 'not-found' } };
const NOT_ALLOWED: Answer = { status: 403, body: { error: 'not-allowed' } };
const LINKED: Answer = { status: 409, body: { error: 'linked' } };
const LINKS_FULL: Answer = { status: 429, body: { error: 'too-many' } };
const LINK_PRIVATE: Answer = invalid({ link: 'link-private' });

/** Who may read rows written at a place, and whether the place is a private station. */
type Board = { reads: string[]; private: boolean };
const SKY: Board = { reads: [PUBLIC_READ], private: false };

/**
 * The board at a place, for someone about to write there: a sky place is open
 * to all; a station needs its founder or a member (403), and must be there
 * (404). At a private station the reads are its founder's and members'.
 */
async function boardFor(store: NotesStore, place: string, userId: string): Promise<Board | Answer> {
	const stationId = stationIdOf(place);
	if (stationId === null) return SKY;
	const station = await store.getStation(stationId);
	if (!station) return NOT_FOUND;
	const rows = await store.membersOf(stationId);
	const me = rows.find((r) => r.userId === userId);
	if (!canWriteAt(typeof me?.role === 'string' ? me.role : null)) return NOT_ALLOWED;
	if (station.visibility !== 'private') return SKY;
	return { reads: await memberReads(store, stationId), private: true };
}

const isAnswer = (value: Board | Answer): value is Answer => 'status' in value;

/** Passes `keepReads` makes at most. */
const RECHECK_PASSES = 3;

const sameReads = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

/** The reads of a private station's board now: its founder's and members'. */
async function memberReads(store: NotesStore, stationId: string): Promise<string[]> {
	const rows = await store.membersOf(stationId);
	const people = rows.filter((r) => canWriteAt(r.role as string)).map((r) => r.userId as string);
	return [...new Set(people)].sort().map(readFor);
}

/**
 * After writing a row at a private station: reads the people in it again and,
 * while they changed since the reads were worked out (someone left or joined
 * meanwhile, and Fn people (/stations) may already have passed this row), puts the
 * row's reads, and its photo's, in line. Bounded; a later change of who is in
 * pages through the board again anyway.
 */
async function keepReads(
	store: NotesStore,
	place: string,
	table: 'notes' | 'replies',
	id: string,
	written: string[],
	photo: { id: string; name: string } | null
) {
	const stationId = stationIdOf(place);
	if (stationId === null) return;
	let reads = written;
	for (let pass = 0; pass < RECHECK_PASSES; pass++) {
		const now = await memberReads(store, stationId);
		if (sameReads(now, reads)) return;
		await store.setReads(table, id, now);
		if (photo) await store.updatePhoto(photo.id, { name: photo.name, permissions: now });
		reads = now;
	}
}

/** Whether the station a place names is private; null when it names a station that is not there. */
async function privateStation(store: NotesStore, place: unknown): Promise<boolean | null> {
	const stationId = typeof place === 'string' ? stationIdOf(place) : null;
	if (stationId === null) return false;
	const station = await store.getStation(stationId);
	return station ? station.visibility === 'private' : null;
}

/**
 * Checks a link's far end for someone linking from a board: a note there must
 * exist and not be at a private station; a station's place must exist, be
 * public, and have the caller as founder or member. Null when it may be linked.
 */
async function checkTarget(
	store: NotesStore,
	target: Target,
	userId: string
): Promise<Answer | null> {
	if (target.toNoteId !== null) {
		const to = await store.getNote(target.toNoteId);
		if (!to) return NOT_FOUND;
		const priv = await privateStation(store, to.place);
		return priv === false ? null : LINK_PRIVATE;
	}
	const priv = await privateStation(store, target.toPlace);
	if (priv === null) return NOT_FOUND;
	if (priv) return LINK_PRIVATE;
	const board = await boardFor(store, target.toPlace, userId);
	return isAnswer(board) ? board : null;
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * The id of the link row joining a note to a target. Between two notes it is
 * the same whichever way round ('n' and the sorted pair), so a link back
 * collides with the link there; to a place it is 'p' and the note and place.
 * 36 characters, a valid Appwrite id.
 */
export function linkRowId(fromNoteId: string, target: Target): string {
	if (target.toNoteId !== null) {
		const pair = [fromNoteId, target.toNoteId].sort().join('|');
		return `n${sha256(pair).slice(0, 35)}`;
	}
	return `p${sha256(`${fromNoteId}|${target.toPlace}`).slice(0, 35)}`;
}

function parseBody(text: string): Record<string, unknown> {
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === 'object' && value !== null && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

/** A sky place or a station's key; anything else does not parse. */
function isPlace(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value.length <= PLACE_KEY_MAX &&
		(parsePlace(value) !== null || stationIdOf(value) !== null)
	);
}

/** One of a note id or a sky place, never both; null when it is neither. */
function parseTarget(value: unknown): Target | null {
	if (typeof value !== 'object' || value === null) return null;
	const { toNoteId, toPlace } = value as Record<string, unknown>;
	const hasNote = toNoteId !== undefined && toNoteId !== null;
	const hasPlace = toPlace !== undefined && toPlace !== null;
	if (hasNote === hasPlace) return null;
	if (hasNote) return isAppwriteId(toNoteId) ? { toNoteId, toPlace: null } : null;
	return isPlace(toPlace) ? { toNoteId: null, toPlace } : null;
}

const absent = (value: unknown) => value === undefined || value === null;

const sameTarget = (row: StoredRow, target: Target) =>
	target.toNoteId !== null ? row.toNoteId === target.toNoteId : row.toPlace === target.toPlace;

/** Oldest first, ties by id: the order in which rows count against a limit. */
const byAge = (a: StoredRow, b: StoredRow) =>
	a.$createdAt === b.$createdAt
		? a.$id.localeCompare(b.$id)
		: Date.parse(a.$createdAt) - Date.parse(b.$createdAt);

/** Whether the row with this id comes after the first `limit` rows to count. */
function pastLimit(rows: StoredRow[], id: string, limit: number): boolean {
	return [...rows].sort(byAge).findIndex((r) => r.$id === id) >= limit;
}

/** When the next note is allowed, from the notes already in the day, newest first. */
function notesFull(newestFirst: StoredRow[]): Answer {
	const nextAt = new Date(Date.parse(newestFirst[NOTES_PER_DAY - 1].$createdAt) + DAY_MS);
	return { status: 429, body: { error: 'too-many', nextAt: nextAt.toISOString() } };
}

/** The answer for a note already written: the note and, when one was asked for, its link. */
async function written(store: NotesStore, note: StoredRow, target: Target | null): Promise<Answer> {
	if (!target) return { status: 200, body: { note } };
	const link = await store.getLink(linkRowId(note.$id, target));
	const ours = link !== null && link.fromNoteId === note.$id && sameTarget(link, target);
	return { status: 200, body: ours ? { note, link } : { note } };
}

/** One step of taking a half-done note back: tried once, logged if it fails, never thrown. */
async function undo(what: string, step: () => Promise<void>, logError: (m: string) => void) {
	try {
		await step();
	} catch (e) {
		logError(`notes: could not ${what}: ${e instanceof Error ? e.message : String(e)}`);
	}
}

type Undo = { what: string; step: () => Promise<void> };

/** Takes back what this run wrote, newest first. */
async function undoAll(steps: Undo[], logError: (m: string) => void) {
	for (const { what, step } of [...steps].reverse()) await undo(what, step, logError);
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function leaveNote(
	userId: string,
	body: Record<string, unknown>,
	{ store, now, logError }: Deps
): Promise<Answer> {
	const problems: Problems = {};
	const noteId = body.noteId;
	if (!isAppwriteId(noteId)) problems.noteId = 'note';
	if (!isPlace(body.place)) problems.place = 'place';
	const checked = checkNote(body);
	if (!checked.ok) Object.assign(problems, checked.problems);
	const photoId = absent(body.photoId) ? null : body.photoId;
	if (photoId !== null && !isAppwriteId(photoId)) problems.photoId = 'photo';
	const target = absent(body.link) ? null : parseTarget(body.link);
	if (!absent(body.link) && target === null) problems.link = 'link';
	if (!checked.ok || !isAppwriteId(noteId) || Object.keys(problems).length > 0)
		return invalid(problems);
	if (target?.toNoteId === noteId) return invalid({ link: 'link-self' });

	// The same draft sent again: hand back what is there, or refuse someone else's id.
	const existing = await store.getNote(noteId);
	if (existing)
		return existing.authorId === userId ? written(store, existing, target) : NOT_ALLOWED;

	// Notes a day: a rolling 24 hours. When full, the next is allowed once the
	// NOTES_PER_DAY-th newest turns 24 hours old.
	const since = new Date(now().getTime() - DAY_MS).toISOString();
	const recent = await store.recentNotesBy(userId, since, NOTES_PER_DAY);
	if (recent.length >= NOTES_PER_DAY) return notesFull(recent);

	// Check everything before the first write, so a refusal writes nothing.
	const board = await boardFor(store, body.place as string, userId);
	if (isAnswer(board)) return board;
	if (target && board.private) return LINK_PRIVATE;
	let photo: StoredFile | null = null;
	let photoToChange = false;
	const marked = attachedPhotoName(noteId, userId);
	if (typeof photoId === 'string') {
		photo = await store.getPhoto(photoId);
		if (!photo) return NOT_FOUND;
		// A signed-in person's upload carries delete for them alone; attaching
		// it replaces every right with the note's reads, so a photo on a note
		// has no write right left. One attached for this same draft by a run
		// cut short is taken, its reads made the note's (that run may have
		// been at another place).
		const yours = photo.$permissions.includes(ownerDelete(userId));
		const madeForThisDraft =
			photo.name === marked &&
			photo.$permissions.length > 0 &&
			photo.$permissions.every((p) => p.startsWith('read('));
		if (!yours && !madeForThisDraft) return NOT_ALLOWED;
		photoToChange = yours || !sameReads(photo.$permissions, board.reads);
	}
	if (target) {
		const refused = await checkTarget(store, target, userId);
		if (refused) return refused;
	}

	// Write the link, then the photo, then the note. On a failure before the
	// note is there, take back what this run wrote.
	const undos: Undo[] = [];
	let note: StoredRow | null = null;
	try {
		if (target) {
			const id = linkRowId(noteId, target);
			const data = { fromNoteId: noteId, ...target, authorId: userId };
			if (await store.createLink(id, data, [PUBLIC_READ])) {
				undos.push({ what: `delete link ${id}`, step: () => store.deleteLink(id) });
			} else {
				// Taken: reuse it only when an earlier run of this same draft wrote it.
				const there = await store.getLink(id);
				const ours =
					there !== null &&
					there.fromNoteId === noteId &&
					there.authorId === userId &&
					sameTarget(there, target);
				if (!ours) return LINKED;
			}
		}

		if (photo && photoToChange) {
			const { $id, name, $permissions } = photo;
			await store.updatePhoto($id, { name: marked, permissions: board.reads });
			undos.push({
				what: `restore photo ${$id}`,
				step: () => store.updatePhoto($id, { name, permissions: $permissions })
			});
		}

		note = await store.createNote(
			noteId,
			{
				authorId: userId,
				place: body.place as string,
				placeName: checked.value.placeName,
				text: checked.value.text,
				photoId: photo ? photo.$id : null
			},
			board.reads
		);
		if (!note) {
			// A parallel run of the same draft wrote it first: that note needs the
			// link and photo as they are, so nothing is taken back.
			const there = await store.getNote(noteId);
			if (there && there.authorId === userId) return written(store, there, target);
			await undoAll(undos, logError);
			return NOT_ALLOWED;
		}
	} catch (e) {
		if (!note) await undoAll(undos, logError);
		throw e;
	}

	// Count the day again: parallel runs may each have passed the first count.
	// A note past NOTES_PER_DAY, oldest first, is taken back. If the count
	// cannot be read the note stays: it passed the first one.
	let day: StoredRow[] = [];
	try {
		day = await store.recentNotesBy(userId, since, RECOUNT_READ);
	} catch (e) {
		logError(`notes: kept note ${noteId} without counting again: ${message(e)}`);
	}
	if (day.length > NOTES_PER_DAY && pastLimit(day, noteId, NOTES_PER_DAY)) {
		await store.deleteNote(noteId);
		await undoAll(undos, logError);
		return notesFull(day.filter((r) => r.$id !== noteId));
	}
	if (board.private)
		await keepReads(
			store,
			body.place as string,
			'notes',
			noteId,
			board.reads,
			photo ? { id: photo.$id, name: marked } : null
		);
	return written(store, note, target);
}

async function reply(
	userId: string,
	body: Record<string, unknown>,
	{ store }: Deps
): Promise<Answer> {
	const problems: Problems = {};
	if (!isAppwriteId(body.noteId)) problems.noteId = 'note';
	const checked = checkReply(body);
	if (!checked.ok) Object.assign(problems, checked.problems);
	if (!checked.ok || typeof body.noteId !== 'string' || Object.keys(problems).length > 0)
		return invalid(problems);

	const replyTo = await store.getNote(body.noteId);
	if (!replyTo) return NOT_FOUND;
	const board = await boardFor(store, replyTo.place as string, userId);
	if (isAnswer(board)) return board;
	const row = await store.createReply(
		{ noteId: body.noteId, authorId: userId, text: checked.value.text },
		board.reads
	);
	if (board.private)
		await keepReads(store, replyTo.place as string, 'replies', row.$id, board.reads, null);
	return { status: 200, body: { reply: row } };
}

async function linkNotes(
	userId: string,
	body: Record<string, unknown>,
	{ store, logError }: Deps
): Promise<Answer> {
	const problems: Problems = {};
	const fromNoteId = body.fromNoteId;
	if (!isAppwriteId(fromNoteId)) problems.fromNoteId = 'note';
	const target = parseTarget(body);
	if (!target) problems.link = 'link';
	if (!isAppwriteId(fromNoteId) || !target) return invalid(problems);
	if (target.toNoteId === fromNoteId) return invalid({ link: 'link-self' });

	const from = await store.getNote(fromNoteId);
	if (!from) return NOT_FOUND;
	if (from.authorId !== userId) return NOT_ALLOWED;
	const board = await boardFor(store, from.place as string, userId);
	if (isAnswer(board)) return board;
	if (board.private) return LINK_PRIVATE;
	const refused = await checkTarget(store, target, userId);
	if (refused) return refused;

	const existing = await store.linksFrom(fromNoteId);
	if (existing.some((row) => sameTarget(row, target))) return LINKED;
	if (existing.length >= LINKS_PER_NOTE) return LINKS_FULL;

	// The id is fixed by the pair, so the same link, or one back the other way,
	// written by a parallel run collides here.
	const id = linkRowId(fromNoteId, target);
	const row = await store.createLink(id, { fromNoteId, ...target, authorId: userId }, [
		PUBLIC_READ
	]);
	if (!row) return LINKED;

	// Count again: parallel runs to different targets may each have passed the
	// first count. The links past LINKS_PER_NOTE, oldest first, are taken back.
	let made: StoredRow[];
	try {
		made = await store.linksFrom(fromNoteId);
	} catch (e) {
		logError(`notes: kept link ${id} without counting again: ${message(e)}`);
		made = [];
	}
	if (made.length > LINKS_PER_NOTE && pastLimit(made, id, LINKS_PER_NOTE)) {
		await store.deleteLink(id);
		return LINKS_FULL;
	}
	return { status: 200, body: { link: row } };
}

const ACTIONS = { note: leaveNote, reply, link: linkNotes } as const;

export async function handleNotes(req: NotesRequest, deps: Deps): Promise<Answer> {
	if (req.method !== 'POST') return { status: 405, body: { error: 'method' } };
	if (!req.userId) return { status: 401, body: { error: 'not-signed-in' } };

	const body = parseBody(req.bodyText);
	const action = typeof body.action === 'string' ? body.action : '';
	if (!Object.hasOwn(ACTIONS, action)) return invalid({ action: 'action' });

	try {
		return await ACTIONS[action as keyof typeof ACTIONS](req.userId, body, deps);
	} catch (e) {
		deps.logError(`notes: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
		return { status: 500, body: { error: 'unknown' } };
	}
}
