// Fn people /account, as pure logic: deleting the caller's account and what
// goes with it (D-044, docs/data-model.md "Deleting an account"). main.ts wires
// it to the runtime, TablesDB, Storage, Users, and to the caller's own session
// (the run's user JWT) for the rows that carry no user id; tests pass fakes.
// The caller is only ever the user id the runtime sets (x-appwrite-user-id),
// never anything in the body.
//
// Action (POST, JSON body): { action: 'delete' }
// Answers: 200 { deleted: true }; 200 { more: true } when a run stops at
// BUDGET_MS with work left (the app sends it again at once); 400 invalid
// (problems.action); 401; 405; 409 hand-over-first with stationIds, before
// anything is deleted, while the caller built a station another member is in
// (they hand it over first, D-045); 500 unknown, the cause only in the log.
//
// The order makes a run cut short safe to send again: every step finds its
// rows again by whose they are (author, reporter, writer, recipient, member,
// founder), a row is deleted only after what hangs on it (a note after its
// replies, links and photo; a letter after its photo and body; a station after
// its board and member rows), a note someone else replied to becomes a removed
// note in one last write (D-045), and the profile and then the account go last,
// so the person can still send it again until everything else is gone. A run
// out of time stops before its next store call, which is safe for the same
// reason: it is a cut at a moment of the run's own choosing.
import { NO_LONGER_HERE, REMOVED_NOTE, isRemoved } from '../shared/note.ts';
import { canWriteAt, stationPlace } from '../shared/station.ts';
import {
	memberRowId,
	readFor,
	roleOf,
	settle,
	takeOut,
	type StationsStore,
	type StoredRow
} from '../stations/handler.ts';

export type { StoredRow };
export { NO_LONGER_HERE };

/** Values in one `equal` query, as Fn people /stations reads a board. */
export const VALUES_PER_QUERY = 50;
/** Writes made at once. */
const AT_ONCE = 10;
/**
 * How long one run works before it answers more: a waiting (sync) execution
 * gets 30 s, so this leaves time for the calls already under way to finish.
 */
export const BUDGET_MS = 20_000;

export type AccountRequest = {
	method: string;
	/** From the x-appwrite-user-id header; empty for a guest. */
	userId: string;
	/** Whether the run carries the caller's session (x-appwrite-user-jwt), to act as them. */
	hasJwt: boolean;
	bodyText: string;
};

export type Answer = { status: number; body: Record<string, unknown> };

export type AccountTable =
	| 'profiles'
	| 'notes'
	| 'replies'
	| 'links'
	| 'reports'
	| 'posts'
	| 'letters'
	| 'letter_bodies'
	| 'stations'
	| 'station_members'
	| 'watches';

export type AccountStore = {
	/** Every row of a table whose `column` holds any of `values` (at most VALUES_PER_QUERY). */
	rowsWhere(table: AccountTable, column: string, values: string[]): Promise<StoredRow[]>;
	getRow(table: AccountTable, id: string): Promise<StoredRow | null>;
	/** Deletes a row; one already gone counts as done. */
	deleteRow(table: AccountTable, id: string): Promise<void>;
	/** Changes a row's columns or permissions; a row gone counts as done. */
	updateRow(
		table: AccountTable,
		id: string,
		change: { data?: Record<string, unknown>; permissions?: string[] }
	): Promise<void>;
	/** Deletes a photo; one already gone counts as done. */
	deletePhoto(id: string): Promise<void>;
	/** Replaces a photo's permissions; one gone counts as done. */
	setPhotoReads(id: string, permissions: string[]): Promise<void>;
	/**
	 * A page of the watch rows the caller may read, read as the caller, in id
	 * order after the row `after` (a watch has no user id column). Not all are
	 * theirs: anyone may write a watch anyone can read.
	 */
	callerWatches(after: string | null): Promise<StoredRow[]>;
	/** Deletes a watch as the caller, so only their own can go; one already gone counts as done. */
	deleteWatch(id: string): Promise<void>;
	/** Deletes the caller's presence, as the caller; none there counts as done. */
	deletePresence(userId: string): Promise<void>;
	/** Deletes the Appwrite account; one already gone counts as done. */
	deleteUser(userId: string): Promise<void>;
};

export type Deps = {
	store: AccountStore;
	/** Fn people /stations' store, to take the person out of stations as a leave does. */
	stations: StationsStore;
	/** Milliseconds, to keep a run inside BUDGET_MS. */
	now: () => number;
	logError: (message: string) => void;
};

/** A run that reached BUDGET_MS: it stops and answers more. */
class OutOfTime extends Error {}

/** Stations the caller built that another member is in: they hand these over first. */
class HandOverFirst extends Error {
	readonly stationIds: string[];
	constructor(stationIds: string[]) {
		super('hand over first');
		this.stationIds = stationIds;
	}
}

/** Whether a member row is someone other than `me` who is in (a member, or a founder). */
const otherMember = (row: StoredRow, me: string) => row.userId !== me && canWriteAt(roleOf(row));

/** The store with every call checking the clock first. */
function timed<T extends object>(store: T, check: () => void): T {
	return new Proxy(store, {
		get(target, key, receiver) {
			const value: unknown = Reflect.get(target, key, receiver);
			if (typeof value !== 'function') return value;
			return (...args: unknown[]) => {
				check();
				return (value as (...a: unknown[]) => unknown).apply(target, args);
			};
		}
	});
}

const invalid = (problems: Record<string, string>): Answer => ({
	status: 400,
	body: { error: 'invalid', problems }
});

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

const message = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** Runs the steps AT_ONCE at a time. */
async function inBatches<T>(items: T[], step: (item: T) => Promise<void>) {
	for (let i = 0; i < items.length; i += AT_ONCE)
		await Promise.all(items.slice(i, i + AT_ONCE).map(step));
}

function chunks<T>(items: T[]): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += VALUES_PER_QUERY)
		out.push(items.slice(i, i + VALUES_PER_QUERY));
	return out;
}

const deleteAll = (store: AccountStore, table: AccountTable, rows: StoredRow[]) =>
	inBatches(rows, (row) => store.deleteRow(table, row.$id));

const photoOf = (row: StoredRow | null) =>
	typeof row?.photoId === 'string' && row.photoId ? row.photoId : null;

/**
 * Deletes notes with all that hangs on them: their replies, the links from
 * and to them, and their photos; each note after those, so a cut run finds it
 * again and finishes. For a closing station's board, and the caller's notes
 * nobody else replied to.
 */
async function deleteNotes(store: AccountStore, notes: StoredRow[]) {
	for (const chunk of chunks(notes)) {
		const ids = chunk.map((n) => n.$id);
		await deleteAll(store, 'replies', await store.rowsWhere('replies', 'noteId', ids));
		await deleteAll(store, 'links', await store.rowsWhere('links', 'fromNoteId', ids));
		await deleteAll(store, 'links', await store.rowsWhere('links', 'toNoteId', ids));
		const photos = chunk.map(photoOf).filter((p): p is string => p !== null);
		await inBatches(photos, (id) => store.deletePhoto(id));
		await deleteAll(store, 'notes', chunk);
	}
}

/**
 * The caller's notes (D-045): one someone else replied to becomes a removed
 * note (its photo and the caller's links from and to it go, then the row
 * changes in one write, by which a cut run no longer finds it as theirs);
 * one nobody else replied to goes with all on it.
 */
async function takeNotes(store: AccountStore, notes: StoredRow[], me: string) {
	for (const chunk of chunks(notes)) {
		const replies = await store.rowsWhere(
			'replies',
			'noteId',
			chunk.map((n) => n.$id)
		);
		const answered = new Set(replies.filter((r) => r.authorId !== me).map((r) => String(r.noteId)));
		const keep = chunk.filter((n) => answered.has(n.$id));
		if (keep.length > 0) {
			const ids = keep.map((n) => n.$id);
			const photos = keep.map(photoOf).filter((p): p is string => p !== null);
			await inBatches(photos, (id) => store.deletePhoto(id));
			await deleteAll(store, 'links', await store.rowsWhere('links', 'fromNoteId', ids));
			const to = await store.rowsWhere('links', 'toNoteId', ids);
			await deleteAll(
				store,
				'links',
				to.filter((l) => l.authorId === me)
			);
			await inBatches(keep, (n) => store.updateRow('notes', n.$id, { data: { ...REMOVED_NOTE } }));
		}
		await deleteNotes(
			store,
			chunk.filter((n) => !answered.has(n.$id))
		);
	}
}

/** Deletes removed notes nobody's reply is under: the links to them, then the notes. */
async function dropRemoved(store: AccountStore, notes: StoredRow[]) {
	if (notes.length === 0) return;
	const ids = notes.map((n) => n.$id);
	await deleteAll(store, 'links', await store.rowsWhere('links', 'toNoteId', ids));
	await deleteAll(store, 'notes', notes);
}

/**
 * The caller's replies. A removed note they were the last to reply under goes
 * first (D-045), with the links to it, so a cut run still finds the replies by
 * their writer; then the replies; then a removed note left with none (others'
 * replies went meanwhile) goes too.
 */
async function deleteReplies(store: AccountStore, me: string) {
	const mine = await store.rowsWhere('replies', 'authorId', [me]);
	const noteIds = [...new Set(mine.map((r) => String(r.noteId)))].sort();
	const removed: StoredRow[] = [];
	for (const ids of chunks(noteIds))
		removed.push(...(await store.rowsWhere('notes', '$id', ids)).filter((n) => isRemoved(n)));
	const repliesUnder = async (notes: StoredRow[]) => {
		const out: StoredRow[] = [];
		for (const part of chunks(notes))
			out.push(
				...(await store.rowsWhere(
					'replies',
					'noteId',
					part.map((n) => n.$id)
				))
			);
		return out;
	};
	const othersUnder = (replies: StoredRow[]) =>
		new Set(replies.filter((r) => r.authorId !== me).map((r) => String(r.noteId)));
	const before = othersUnder(await repliesUnder(removed));
	await dropRemoved(
		store,
		removed.filter((n) => !before.has(n.$id))
	);
	await deleteAll(store, 'replies', mine);
	const still = removed.filter((n) => before.has(n.$id));
	const left = new Set((await repliesUnder(still)).map((r) => String(r.noteId)));
	await dropRemoved(
		store,
		still.filter((n) => !left.has(n.$id))
	);
}

/** Deletes a letter: its photo, its body, then the envelope it is found by. */
async function deleteLetter(store: AccountStore, letter: StoredRow) {
	const body = await store.getRow('letter_bodies', letter.$id);
	const photo = photoOf(body);
	if (photo) await store.deletePhoto(photo);
	if (body) await store.deleteRow('letter_bodies', body.$id);
	await store.deleteRow('letters', letter.$id);
}

/**
 * An opened letter stays with its recipient, readable by them alone, its
 * writer named NO_LONGER_HERE. The envelope changes last, in one write: until
 * then a cut run finds the letter again by its writer.
 */
async function leaveWithRecipient(store: AccountStore, letter: StoredRow) {
	const only = [readFor(String(letter.toId))];
	const same = (p: readonly string[] | undefined) =>
		p !== undefined && p.length === 1 && p[0] === only[0];
	const body = await store.getRow('letter_bodies', letter.$id);
	const photo = photoOf(body);
	if (photo) await store.setPhotoReads(photo, only);
	if (body && !same(body.$permissions))
		await store.updateRow('letter_bodies', body.$id, { permissions: only });
	await store.updateRow('letters', letter.$id, {
		data: { fromId: NO_LONGER_HERE },
		permissions: only
	});
}

async function deleteLetters(store: AccountStore, userId: string) {
	await inBatches(await store.rowsWhere('letters', 'toId', [userId]), (l) =>
		deleteLetter(store, l)
	);
	await inBatches(await store.rowsWhere('letters', 'fromId', [userId]), (l) =>
		l.openedAt ? leaveWithRecipient(store, l) : deleteLetter(store, l)
	);
}

/**
 * Closes a station nobody else is in. Its reads go first, so a cut run never
 * leaves it readable by people whose rows are gone; then its board, the links
 * to its place and everyone's watches on it, its member rows, and the station
 * row last, by which a cut run finds it again (founderId).
 */
async function closeStation(
	store: AccountStore,
	station: StoredRow,
	rows: StoredRow[],
	me: string
) {
	const place = stationPlace(station.$id);
	if ((station.$permissions ?? []).length > 0)
		await store.updateRow('stations', station.$id, { permissions: [] });
	await deleteNotes(store, await store.rowsWhere('notes', 'place', [place]));
	await deleteAll(store, 'links', await store.rowsWhere('links', 'toPlace', [place]));
	await deleteAll(store, 'watches', await store.rowsWhere('watches', 'place', [place]));
	// the founder's own row last of the member rows, the station row after it
	const mineLast = [...rows].sort((a, b) => Number(a.userId === me) - Number(b.userId === me));
	for (const row of mineLast) await store.deleteRow('station_members', row.$id);
	await store.deleteRow('stations', station.$id);
}

/**
 * Takes the person out of one station: a station of theirs closes when nobody
 * else is in (invited people do not count); one someone joined meanwhile stops
 * the run (HandOverFirst), as it is theirs to hand over. Any other is left as
 * a leave or decline leaves it, reads first, row after, then settled.
 */
async function leaveStation(deps: Deps, stationId: string, me: string) {
	const { store, stations, logError } = deps;
	const myRowId = memberRowId(stationId, me);
	const station = await stations.getStation(stationId);
	if (!station) {
		await store.deleteRow('station_members', myRowId);
		return;
	}
	if (station.founderId === me) {
		const rows = await stations.membersOf(stationId);
		if (rows.some((r) => otherMember(r, me))) throw new HandOverFirst([stationId]);
		return closeStation(store, station, rows, me);
	}
	const mine = await stations.getMember(myRowId);
	if (!mine) return settle(stations, stationId, true, logError);
	await takeOut(stations, station, myRowId, logError);
}

/** The stations the caller built that another member is in, by id. */
async function toHandOver(store: AccountStore, me: string): Promise<string[]> {
	const founded = await store.rowsWhere('stations', 'founderId', [me]);
	const out: string[] = [];
	for (const part of chunks(founded)) {
		const rows = await store.rowsWhere(
			'station_members',
			'stationId',
			part.map((s) => s.$id)
		);
		for (const st of part)
			if (rows.some((r) => r.stationId === st.$id && otherMember(r, me))) out.push(st.$id);
	}
	return out.sort();
}

async function leaveStations(deps: Deps, me: string) {
	const { store } = deps;
	const [rows, founded] = await Promise.all([
		store.rowsWhere('station_members', 'userId', [me]),
		store.rowsWhere('stations', 'founderId', [me])
	]);
	const ids = [...new Set([...rows.map((r) => String(r.stationId)), ...founded.map((s) => s.$id)])];
	// One station at a time: each rewrites many reads.
	for (const id of ids.sort()) await leaveStation(deps, id, me);
}

/**
 * The caller's watches: every row they may read, page by page, kept only when
 * it carries their own delete right (as watchPlace writes it), then deleted
 * as them, so a row anyone else made can never go.
 */
async function deleteWatches(store: AccountStore, me: string) {
	const own = `delete("user:${me}")`;
	const mine: string[] = [];
	let after: string | null = null;
	for (;;) {
		const page = await store.callerWatches(after);
		if (page.length === 0) break;
		for (const w of page) if ((w.$permissions ?? []).includes(own)) mine.push(w.$id);
		after = page[page.length - 1].$id;
	}
	await inBatches(mine, (id) => store.deleteWatch(id));
}

async function deleteAccount(deps: Deps, me: string): Promise<Answer> {
	const { store, logError } = deps;
	// Nothing goes while a station of theirs has someone in it to hand it to.
	const shared = await toHandOver(store, me);
	if (shared.length > 0) throw new HandOverFirst(shared);
	// The presence goes on its own when it is not told again; a failure here
	// must not keep the person from leaving.
	try {
		await store.deletePresence(me);
	} catch (e) {
		if (e instanceof OutOfTime) throw e;
		logError(`account: presence of ${me} left to expire: ${message(e)}`);
	}
	await deleteWatches(store, me);
	await takeNotes(store, await store.rowsWhere('notes', 'authorId', [me]), me);
	await deleteReplies(store, me);
	await deleteAll(store, 'links', await store.rowsWhere('links', 'authorId', [me]));
	await deleteAll(store, 'reports', await store.rowsWhere('reports', 'reporterId', [me]));
	// Her records of notes and letters posted (D-046) count for her alone.
	await deleteAll(store, 'posts', await store.rowsWhere('posts', 'writerId', [me]));
	await deleteLetters(store, me);
	await leaveStations(deps, me);
	await store.deleteRow('profiles', me);
	await store.deleteUser(me);
	return { status: 200, body: { deleted: true } };
}

export async function handleAccount(req: AccountRequest, deps: Deps): Promise<Answer> {
	if (req.method !== 'POST') return { status: 405, body: { error: 'method' } };
	if (!req.userId || !req.hasJwt) return { status: 401, body: { error: 'not-signed-in' } };
	if (parseBody(req.bodyText).action !== 'delete') return invalid({ action: 'action' });

	const start = deps.now();
	const check = () => {
		if (deps.now() - start >= BUDGET_MS) throw new OutOfTime();
	};
	const timedDeps: Deps = {
		...deps,
		store: timed(deps.store, check),
		stations: timed(deps.stations, check)
	};
	try {
		return await deleteAccount(timedDeps, req.userId);
	} catch (e) {
		if (e instanceof OutOfTime) return { status: 200, body: { more: true } };
		if (e instanceof HandOverFirst)
			return { status: 409, body: { error: 'hand-over-first', stationIds: e.stationIds } };
		deps.logError(`account: ${message(e)}`);
		return { status: 500, body: { error: 'unknown' } };
	}
}
