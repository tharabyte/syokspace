import {
	Channel,
	ExecutionMethod,
	ID,
	Query,
	type Models,
	type RealtimeResponseEvent
} from 'appwrite';
import { LINKS_PER_NOTE } from '../limits.ts';
import { IDS_PER_QUERY, rowsByIds } from './byIds.ts';
import { account, functions, realtime, tablesDB } from './client.ts';
import { DataError, toDataError } from './errors.ts';
import { readExecution } from './execution.ts';
import { DATABASE_ID, FUNCTIONS, TABLES } from './ids.ts';
import type { LinkRow, NoteRow, ReplyRow } from './types.ts';
import { isRemoved } from '../note.ts';

export { isRemoved };

// Notes, replies and links are read straight from their tables (read any on
// each row) and written only by Fn `notes`, which checks the rules, takes the
// author from the session and sets each row's permissions (docs/data-model.md).
// Every failure is a DataError: 'invalid' (with `problems`), 'not-signed-in',
// 'not-allowed', 'not-found', 'linked', 'removed' (a reply or link to a
// removed note, D-045), 'too-many' (with `nextAt` for notes a day), 'offline'
// or 'unknown'. `outcomeUnknown` on the error says whether the
// write may have happened anyway (offline, unknown): a note sent again under
// the same noteId is then written once, or handed back as it is.

/** Notes in one page of a place, newest first. */
export const NOTES_PAGE = 20;
/** Replies in one page of a note, oldest first. */
export const REPLIES_PAGE = 50;
/** Your own replies read at once (You > Your notes). */
export const MY_REPLIES_PAGE = 20;
/** Links read at once, to or from one thing. More than enough: one note makes at most LINKS_PER_NOTE. */
const LINKS_READ = 100;
/** Notes at a place whose incoming links "Linked here" gathers: the newest this many. */
const LINKED_HERE_NOTES = 100;
/**
 * Reply rows (noteId only) read at once to count the replies to a chunk of
 * notes. Generous: a chunk past it is counted note by note instead.
 */
export const REPLY_COUNT_ROWS = 5000;
/** Note rows (place only) read at once to count the notes at a chunk of places; past it, place by place. */
export const NOTE_COUNT_ROWS = 5000;
/** Rows each read for You, Updates takes: the newest are all it shows. */
export const UPDATES_READ = 30;

const NOTES = { databaseId: DATABASE_ID, tableId: TABLES.notes };
const REPLIES = { databaseId: DATABASE_ID, tableId: TABLES.replies };
const LINKS = { databaseId: DATABASE_ID, tableId: TABLES.links };

/** One page; `next` is the cursor for the page after, null on what looks like the last. */
export type NotePage = { notes: NoteRow[]; total: number; next: string | null };
export type ReplyPage = { replies: ReplyRow[]; total: number; next: string | null };
/** One of your replies with the note it answers: null when that note is no longer there. */
export type MyReply = { reply: ReplyRow; note: NoteRow | null };
export type MyReplyPage = { replies: MyReply[]; total: number; next: string | null };

/** Where a link points: another note or a sky place, never both. */
export type LinkTarget = { toNoteId: string } | { toPlace: string };

export type NewNote = {
	/**
	 * The note's id, made once per draft (newNoteId) and sent again with every
	 * retry of it: Fn notes writes the note under it once.
	 */
	noteId: string;
	/** A sky place key, or a station's (`st:<id>`) for its founder and members. */
	place: string;
	/** The place's name as the sky shows it, kept with the note. */
	placeName: string;
	text: string;
	/** A photo you uploaded (uploadPhoto) and have not put on another note. */
	photoId?: string;
	link?: LinkTarget;
};
export type NewReply = { noteId: string; text: string };
export type NewLink = { fromNoteId: string } & LinkTarget;

/** A note somewhere else, and the link that brings it here. */
export type LinkedNote = { note: NoteRow; link: LinkRow };

async function read<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (e) {
		throw toDataError(e);
	}
}

const nextCursor = (rows: { $id: string }[], page: number) =>
	rows.length === page ? rows[rows.length - 1].$id : null;

/** The notes at a place, newest first, NOTES_PAGE at a time. */
export async function listNotes(
	place: string,
	options: { cursor?: string } = {}
): Promise<NotePage> {
	const queries = [Query.equal('place', place), Query.orderDesc('$createdAt')];
	if (options.cursor) queries.push(Query.cursorAfter(options.cursor));
	queries.push(Query.limit(NOTES_PAGE));
	const list = await read(() => tablesDB.listRows<NoteRow>({ ...NOTES, queries }));
	return { notes: list.rows, total: list.total, next: nextCursor(list.rows, NOTES_PAGE) };
}

/**
 * The notes one person left, newest first, NOTES_PAGE at a time (index
 * by_author), or `limit` at a time (at most 100) when given.
 */
export async function listNotesBy(
	authorId: string,
	options: { cursor?: string; limit?: number } = {}
): Promise<NotePage> {
	const page = options.limit ?? NOTES_PAGE;
	const queries = [Query.equal('authorId', authorId), Query.orderDesc('$createdAt')];
	if (options.cursor) queries.push(Query.cursorAfter(options.cursor));
	queries.push(Query.limit(page));
	const list = await read(() => tablesDB.listRows<NoteRow>({ ...NOTES, queries }));
	return { notes: list.rows, total: list.total, next: nextCursor(list.rows, page) };
}

/** One note, or null when it is not there. */
export async function getNote(id: string): Promise<NoteRow | null> {
	try {
		return await tablesDB.getRow<NoteRow>({ ...NOTES, rowId: id });
	} catch (e) {
		const error = toDataError(e);
		if (error.code === 'not-found') return null;
		throw error;
	}
}

/** The notes with these ids that are still there, in no set order. */
export async function getNotes(ids: readonly string[]): Promise<NoteRow[]> {
	return read(() => rowsByIds<NoteRow>(TABLES.notes, ids));
}

/** Every note you may read, wherever it is, newest first, NOTES_PAGE at a time. */
export async function listRecentNotes(options: { cursor?: string } = {}): Promise<NotePage> {
	const queries = [Query.orderDesc('$createdAt')];
	if (options.cursor) queries.push(Query.cursorAfter(options.cursor));
	queries.push(Query.limit(NOTES_PAGE));
	const list = await read(() => tablesDB.listRows<NoteRow>({ ...NOTES, queries }));
	return { notes: list.rows, total: list.total, next: nextCursor(list.rows, NOTES_PAGE) };
}

/** The replies to a note, oldest first, REPLIES_PAGE at a time. */
export async function listReplies(
	noteId: string,
	options: { cursor?: string } = {}
): Promise<ReplyPage> {
	const queries = [Query.equal('noteId', noteId), Query.orderAsc('$createdAt')];
	if (options.cursor) queries.push(Query.cursorAfter(options.cursor));
	queries.push(Query.limit(REPLIES_PAGE));
	const list = await read(() => tablesDB.listRows<ReplyRow>({ ...REPLIES, queries }));
	return { replies: list.rows, total: list.total, next: nextCursor(list.rows, REPLIES_PAGE) };
}

/**
 * The signed-in person's own replies, newest first, MY_REPLIES_PAGE at a time
 * (index by_author on replies), each with its note (its place, and whether it
 * is removed: `isRemoved`). The writer comes from the session, never from the
 * screen. A guest gets 'not-signed-in'.
 */
export async function listMyReplies(options: { cursor?: string } = {}): Promise<MyReplyPage> {
	const me = await read(() => account.get());
	const queries = [Query.equal('authorId', me.$id), Query.orderDesc('$createdAt')];
	if (options.cursor) queries.push(Query.cursorAfter(options.cursor));
	queries.push(Query.limit(MY_REPLIES_PAGE));
	const list = await read(() => tablesDB.listRows<ReplyRow>({ ...REPLIES, queries }));
	const notes = list.rows.length === 0 ? [] : await getNotes(list.rows.map((r) => r.noteId));
	const byId = new Map(notes.map((n) => [n.$id, n]));
	return {
		replies: list.rows.map((reply) => ({ reply, note: byId.get(reply.noteId) ?? null })),
		total: list.total,
		next: nextCursor(list.rows, MY_REPLIES_PAGE)
	};
}

/** Ids once each, in chunks one query can take. */
function chunks(ids: string[]): string[][] {
	const unique = [...new Set(ids)];
	const out: string[][] = [];
	for (let i = 0; i < unique.length; i += IDS_PER_QUERY)
		out.push(unique.slice(i, i + IDS_PER_QUERY));
	return out;
}

/**
 * How many rows of a table hold each value in `column`, 0 for none: one read
 * per 50 values, of that column only. A chunk with `rowsPerRead` rows or more
 * is counted value by value from each list's total, since total may be capped.
 */
async function countBy(
	table: { databaseId: string; tableId: string },
	column: string,
	values: string[],
	rowsPerRead: number
): Promise<Map<string, number>> {
	const counts = new Map<string, number>();
	const count = (queries: string[]) =>
		read(() => tablesDB.listRows<Models.Row>({ ...table, queries }));
	await Promise.all(
		chunks(values).map(async (chunk) => {
			const list = await count([
				Query.equal(column, chunk),
				Query.select([column]),
				Query.limit(rowsPerRead)
			]);
			// total may be capped, so only a full read says there may be more.
			if (list.rows.length >= rowsPerRead) {
				const totals = await Promise.all(
					chunk.map((value) =>
						count([Query.equal(column, value), Query.select([column]), Query.limit(1)])
					)
				);
				chunk.forEach((value, i) => counts.set(value, totals[i].total));
				return;
			}
			for (const value of chunk) counts.set(value, 0);
			for (const row of list.rows) {
				const value = (row as Record<string, unknown>)[column] as string;
				counts.set(value, (counts.get(value) ?? 0) + 1);
			}
		})
	);
	return new Map([...new Set(values)].map((value) => [value, counts.get(value) ?? 0]));
}

/**
 * How many replies each note has, 0 for none: one read per 50 notes, of
 * noteId only. A chunk with more replies than one read holds is counted note
 * by note from each list's total.
 */
export function replyCounts(noteIds: string[]): Promise<Map<string, number>> {
	return countBy(REPLIES, 'noteId', noteIds, REPLY_COUNT_ROWS);
}

/**
 * How many notes you may read at each place, 0 for none, every place asked
 * present: one read per 50 places, of place only (index by_place). A chunk
 * with more notes than one read holds is counted place by place.
 */
export function countNotesAt(places: string[]): Promise<Map<string, number>> {
	return countBy(NOTES, 'place', places, NOTE_COUNT_ROWS);
}

/**
 * The newest rows of a table whose `column` holds any of `values`: one read
 * of UPDATES_READ per 50 values, merged newest first and cut to UPDATES_READ.
 */
async function newestIn<T extends Models.Row>(
	table: { databaseId: string; tableId: string },
	column: string,
	values: string[],
	notBy?: string
): Promise<T[]> {
	const lists = await Promise.all(
		chunks(values).map((chunk) =>
			read(() =>
				tablesDB.listRows<T>({
					...table,
					queries: [
						Query.equal(column, chunk),
						...(notBy ? [Query.notEqual('authorId', notBy)] : []),
						Query.orderDesc('$createdAt'),
						Query.limit(UPDATES_READ)
					]
				})
			)
		)
	);
	return lists
		.flatMap((list) => list.rows)
		.sort((a, b) => Date.parse(b.$createdAt) - Date.parse(a.$createdAt))
		.slice(0, UPDATES_READ);
}

/** The newest replies to any of these notes, newest first, none by `notBy` (for Updates). */
export function repliesToMany(noteIds: string[], notBy?: string): Promise<ReplyRow[]> {
	return newestIn<ReplyRow>(REPLIES, 'noteId', noteIds, notBy);
}

/** The newest links to any of these notes, newest first, none by `notBy` (for Updates). */
export function linksToMany(noteIds: string[], notBy?: string): Promise<LinkRow[]> {
	return newestIn<LinkRow>(LINKS, 'toNoteId', noteIds, notBy);
}

/** The newest notes at any of these places, newest first, none by `notBy` (for Updates). */
export function notesAtMany(places: string[], notBy?: string): Promise<NoteRow[]> {
	return newestIn<NoteRow>(NOTES, 'place', places, notBy);
}

/** The links many notes make, oldest first within each read: one read per 50 notes. */
export async function linksFromMany(noteIds: string[]): Promise<LinkRow[]> {
	const lists = await Promise.all(
		chunks(noteIds).map((chunk) =>
			links([
				Query.equal('fromNoteId', chunk),
				Query.orderAsc('$createdAt'),
				Query.limit(chunk.length * LINKS_PER_NOTE)
			])
		)
	);
	return lists.flat();
}

async function links(queries: string[]): Promise<LinkRow[]> {
	const list = await read(() => tablesDB.listRows<LinkRow>({ ...LINKS, queries }));
	return list.rows;
}

/** The links a note makes (at most LINKS_PER_NOTE). */
export function linksFrom(noteId: string): Promise<LinkRow[]> {
	return links([Query.equal('fromNoteId', noteId), Query.limit(LINKS_READ)]);
}

/** The links other notes make to this note, newest first. */
export function linksTo(noteId: string): Promise<LinkRow[]> {
	return links([
		Query.equal('toNoteId', noteId),
		Query.orderDesc('$createdAt'),
		Query.limit(LINKS_READ)
	]);
}

/** The links notes make to this place, newest first. */
export function linksToPlace(place: string): Promise<LinkRow[]> {
	return links([
		Query.equal('toPlace', place),
		Query.orderDesc('$createdAt'),
		Query.limit(LINKS_READ)
	]);
}

/**
 * "Linked here": notes at other places that link to this place or to a note
 * here, one entry per note with its newest such link, newest first.
 */
export async function linkedHere(place: string): Promise<LinkedNote[]> {
	const here = await read(() =>
		tablesDB.listRows<NoteRow>({
			...NOTES,
			queries: [
				Query.equal('place', place),
				Query.orderDesc('$createdAt'),
				Query.select(['$id']),
				Query.limit(LINKED_HERE_NOTES)
			]
		})
	);
	const hereIds = new Set(here.rows.map((n) => n.$id));
	const idChunks = chunks([...hereIds]);
	const lists = await Promise.all([
		linksToPlace(place),
		...idChunks.map((chunk) =>
			links([
				Query.equal('toNoteId', chunk),
				Query.orderDesc('$createdAt'),
				Query.limit(LINKS_READ)
			])
		)
	]);

	// One link per note elsewhere: the newest.
	const newest = new Map<string, LinkRow>();
	for (const link of lists.flat()) {
		if (hereIds.has(link.fromNoteId)) continue;
		const seen = newest.get(link.fromNoteId);
		if (!seen || link.$createdAt > seen.$createdAt) newest.set(link.fromNoteId, link);
	}
	// Only the notes still there come back: a link whose note is gone is left out.
	const notes = await getNotes([...newest.keys()]);
	return notes
		.filter((note) => note.place !== place)
		.map((note) => ({ note, link: newest.get(note.$id)! }))
		.sort((a, b) => b.link.$createdAt.localeCompare(a.link.$createdAt));
}

async function runNotes(body: object): Promise<unknown> {
	const run = await read(() =>
		functions.createExecution({
			functionId: FUNCTIONS.notes,
			body: JSON.stringify(body),
			method: ExecutionMethod.POST,
			async: false
		})
	);
	return readExecution(run);
}

/** A new note id, for one draft: make it once and send it with every try of that draft. */
export function newNoteId(): string {
	return ID.unique();
}

/**
 * Leaves a note under its draft's id, with its photo and its first link if
 * given. Sent again with the same noteId it writes nothing new and hands back
 * the note already there (with its link). Throws DataError
 * 'too-many' (with nextAt) past notes a day, 'not-allowed' for a photo that is
 * not yours or is already on a note, 'not-found' for a photo or a linked note
 * that is not there, 'invalid' (with problems) for values the rules refuse.
 */
export async function postNote(input: NewNote): Promise<{ note: NoteRow; link: LinkRow | null }> {
	const { note, link } = (await runNotes({ action: 'note', ...input })) as {
		note: NoteRow;
		link?: LinkRow;
	};
	return { note, link: link ?? null };
}

/** Replies to a note. Throws 'not-found' when the note is gone, 'invalid' for the text. */
export async function postReply(input: NewReply): Promise<ReplyRow> {
	const { reply } = (await runNotes({ action: 'reply', ...input })) as { reply: ReplyRow };
	return reply;
}

/** A run whose 404 means it was already done (a retry after a run cut short). */
async function doneIfGone<T>(run: () => Promise<T>, gone: T): Promise<T> {
	try {
		return await run();
	} catch (e) {
		if (e instanceof DataError && e.code === 'not-found') return gone;
		throw e;
	}
}

/**
 * Deletes your note (D-045). Nobody else replied: it goes, with its photo and
 * every link to and from it (`removed` false). Someone else replied: it stays
 * as a removed note, its text, photo and writer gone and the replies kept
 * (`removed` true). A note already gone counts as deleted. Throws
 * 'not-allowed' for a note that is not yours.
 */
export async function deleteNote(noteId: string): Promise<{ removed: boolean }> {
	return doneIfGone(
		async () => {
			const { removed } = (await runNotes({ action: 'delete', noteId })) as { removed: boolean };
			return { removed: removed === true };
		},
		{ removed: false }
	);
}

/**
 * Deletes your reply. `noteGone` is true when it was the last under a removed
 * note, which went with it (D-045). A reply already gone counts as deleted.
 * Throws 'not-allowed' for a reply that is not yours.
 */
export async function deleteReply(replyId: string): Promise<{ noteGone: boolean }> {
	return doneIfGone(
		async () => {
			const { noteGone } = (await runNotes({ action: 'deleteReply', replyId })) as {
				noteGone: boolean;
			};
			return { noteGone: noteGone === true };
		},
		{ noteGone: false }
	);
}

/**
 * Links your note to another note or a place. Throws 'linked' when that link
 * (or one back the other way) is there, 'too-many' past LINKS_PER_NOTE,
 * 'not-allowed' for a note that is not yours, 'not-found', 'invalid' (with
 * problems.link 'link-private' when either end is at a private station).
 */
export async function linkNotes(input: NewLink): Promise<LinkRow> {
	const { link } = (await runNotes({ action: 'link', ...input })) as { link: LinkRow };
	return link;
}

/**
 * Calls `onNote` for each note left at this place from now on, `onGone`
 * with the id of each note deleted here, and `onRemoved` with each note here
 * that became a removed note (D-045), until the returned function is called.
 * `onError` hears when the live updates could not start.
 */
export function watchNotes(
	place: string,
	onNote: (note: NoteRow) => void,
	onError?: (error: DataError) => void,
	onGone?: (noteId: string) => void,
	onRemoved?: (note: NoteRow) => void
): () => void {
	let stopped = false;
	const rows = () => Channel.tablesdb(DATABASE_ID).table(TABLES.notes).row();
	const is = (event: RealtimeResponseEvent<NoteRow>, what: string) =>
		event.events.some((name) => name.endsWith(`.${what}`));
	const channels = [rows().create(), rows().delete()];
	if (onRemoved) channels.push(rows().update());
	const subscription = realtime.subscribe(
		channels,
		(event: RealtimeResponseEvent<NoteRow>) => {
			if (stopped) return;
			if (event.payload.place !== place) return;
			if (is(event, 'create')) onNote(event.payload);
			else if (is(event, 'delete')) onGone?.(event.payload.$id);
			else if (is(event, 'update') && isRemoved(event.payload)) onRemoved?.(event.payload);
		},
		[Query.equal('place', [place])]
	);
	subscription.catch((e: unknown) => {
		if (!stopped) onError?.(toDataError(e));
	});
	return () => {
		stopped = true;
		subscription.then((s) => s.unsubscribe()).catch(() => undefined);
	};
}

/** Something new written anywhere you may read: a note, a reply or a link. */
export type Arrival =
	| { kind: 'note'; row: NoteRow }
	| { kind: 'reply'; row: ReplyRow }
	| { kind: 'link'; row: LinkRow };

/**
 * Calls `onArrival` for each note, reply and link written from now on that
 * you may read, until the returned function is called. Updates sorts out
 * which concern you. `onError` hears when the live updates could not start.
 */
export function watchArrivals(
	onArrival: (arrival: Arrival) => void,
	onError?: (error: DataError) => void
): () => void {
	let stopped = false;
	const create = (table: string) => Channel.tablesdb(DATABASE_ID).table(table).row().create();
	const kinds: [string, Arrival['kind']][] = [
		[TABLES.notes, 'note'],
		[TABLES.replies, 'reply'],
		[TABLES.links, 'link']
	];
	const subscription = realtime.subscribe(
		kinds.map(([table]) => create(table)),
		(event: RealtimeResponseEvent<Models.Row>) => {
			if (stopped) return;
			for (const [table, kind] of kinds) {
				const made = event.events.some(
					(name) => name.includes(`.tables.${table}.rows.`) && name.endsWith('.create')
				);
				if (made) return onArrival({ kind, row: event.payload } as Arrival);
			}
		}
	);
	subscription.catch((e: unknown) => {
		if (!stopped) onError?.(toDataError(e));
	});
	return () => {
		stopped = true;
		subscription.then((s) => s.unsubscribe()).catch(() => undefined);
	};
}
