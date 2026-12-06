// Fn people /account, as pure logic: deleting the caller's account and what
// goes with it (D-044, docs/data-model.md "Deleting an account"). main.ts wires
// it to the runtime, TablesDB, Storage, Users, and to the caller's own session
// (the run's user JWT) for the rows that carry no user id; tests pass fakes.
// The caller is only ever the user id the runtime sets (x-appwrite-user-id),
// never anything in the body.
//
// Action (POST, JSON body): { action: 'delete' }
// Answers: 200 { deleted: true }; 400 invalid (problems.action); 401; 405;
// 500 unknown, the cause only in the log.
//
// The order makes a run cut short safe to send again: every step finds its
// rows again by whose they are (author, reporter, writer, recipient, member,
// founder), a row is deleted only after what hangs on it (a note after its
// replies, links and photo; a letter after its photo and body; a station after
// its board and member rows), and the profile and then the account go last,
// so the person can still send it again until everything else is gone.
import { stationPlace } from '../shared/station.ts';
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

/** Values in one `equal` query, as Fn people /stations reads a board. */
export const VALUES_PER_QUERY = 50;
/** Writes made at once. */
const AT_ONCE = 10;
/** Pages of watches read and deleted at most: far more than WATCHES_MAX allows. */
const WATCH_PAGES = 20;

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
	| 'letters'
	| 'letter_bodies'
	| 'stations'
	| 'station_members';

export type AccountStore = {
	/** Every row of a table whose `column` holds any of `values` (at most VALUES_PER_QUERY). */
	rowsWhere(table: AccountTable, column: string, values: string[]): Promise<StoredRow[]>;
	getRow(table: AccountTable, id: string): Promise<StoredRow | null>;
	/** Deletes a row; one already gone counts as done. */
	deleteRow(table: AccountTable, id: string): Promise<void>;
	/** Replaces a row's permissions; a row gone counts as done. */
	setReads(table: AccountTable, id: string, permissions: string[]): Promise<void>;
	/** Makes this person the station's founder. */
	setFounder(stationId: string, userId: string): Promise<void>;
	/** Deletes a photo; one already gone counts as done. */
	deletePhoto(id: string): Promise<void>;
	/** Replaces a photo's permissions; one gone counts as done. */
	setPhotoReads(id: string, permissions: string[]): Promise<void>;
	/** A page of the caller's own watches, read as the caller (a watch has no user id column). */
	callerWatches(): Promise<StoredRow[]>;
	/** Deletes a watch; one already gone counts as done. */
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
	logError: (message: string) => void;
};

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
 * again and finishes.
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

/** Deletes a letter: its photo, its body, then the envelope it is found by. */
async function deleteLetter(store: AccountStore, letter: StoredRow) {
	const body = await store.getRow('letter_bodies', letter.$id);
	const photo = photoOf(body);
	if (photo) await store.deletePhoto(photo);
	if (body) await store.deleteRow('letter_bodies', body.$id);
	await store.deleteRow('letters', letter.$id);
}

/** An opened letter stays with its recipient, readable by them alone. */
async function leaveWithRecipient(store: AccountStore, letter: StoredRow) {
	const only = [readFor(String(letter.toId))];
	const same = (p: readonly string[] | undefined) =>
		p !== undefined && p.length === 1 && p[0] === only[0];
	const body = await store.getRow('letter_bodies', letter.$id);
	const photo = photoOf(body);
	if (photo) await store.setPhotoReads(photo, only);
	if (body && !same(body.$permissions)) await store.setReads('letter_bodies', body.$id, only);
	if (!same(letter.$permissions)) await store.setReads('letters', letter.$id, only);
}

async function deleteLetters(store: AccountStore, userId: string) {
	await inBatches(await store.rowsWhere('letters', 'toId', [userId]), (l) =>
		deleteLetter(store, l)
	);
	await inBatches(await store.rowsWhere('letters', 'fromId', [userId]), (l) =>
		l.openedAt ? leaveWithRecipient(store, l) : deleteLetter(store, l)
	);
}

/** Who passes a station on to: one a cut run already made founder, else the earliest to join. */
function successorOf(rows: StoredRow[], userId: string): StoredRow | null {
	const others = rows.filter((r) => r.userId !== userId);
	const founder = others.find((r) => roleOf(r) === 'founder');
	if (founder) return founder;
	const members = others.filter((r) => roleOf(r) === 'member');
	const joined = (r: StoredRow) =>
		typeof r.joinedAt === 'string' ? Date.parse(r.joinedAt) : Number.POSITIVE_INFINITY;
	members.sort(
		(a, b) =>
			joined(a) - joined(b) ||
			Date.parse(a.$createdAt) - Date.parse(b.$createdAt) ||
			a.$id.localeCompare(b.$id)
	);
	return members[0] ?? null;
}

/** Closes a station nobody else is in: its board, its member rows, then the station row. */
async function closeStation(
	store: AccountStore,
	station: StoredRow,
	rows: StoredRow[],
	me: string
) {
	await deleteNotes(store, await store.rowsWhere('notes', 'place', [stationPlace(station.$id)]));
	// the founder's own row last of the member rows, the station row after it
	const mineLast = [...rows].sort((a, b) => Number(a.userId === me) - Number(b.userId === me));
	for (const row of mineLast) await store.deleteRow('station_members', row.$id);
	await store.deleteRow('stations', station.$id);
}

/**
 * Takes the person out of one station: a station of theirs passes to its
 * earliest member, or closes when nobody else is in; any other is left as a
 * leave or decline leaves it, reads first, row after, then settled.
 */
async function leaveStation(deps: Deps, stationId: string, me: string) {
	const { store, stations, logError } = deps;
	const myRowId = memberRowId(stationId, me);
	let station = await stations.getStation(stationId);
	if (!station) {
		await store.deleteRow('station_members', myRowId);
		return;
	}
	if (station.founderId === me) {
		const rows = await stations.membersOf(stationId);
		const next = successorOf(rows, me);
		if (!next) return closeStation(store, station, rows, me);
		// The new founder's role first, then the station's founderId: a run cut
		// between the two finds that founder again and finishes.
		if (roleOf(next) !== 'founder')
			await stations.updateMember(next.$id, { data: { role: 'founder' } });
		await store.setFounder(stationId, String(next.userId));
		station = { ...station, founderId: next.userId };
	}
	if (await stations.getMember(myRowId)) await takeOut(stations, station, myRowId, logError);
	else await settle(stations, stationId, true, logError);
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

async function deleteWatches(store: AccountStore) {
	for (let page = 0; page < WATCH_PAGES; page++) {
		const watches = await store.callerWatches();
		if (watches.length === 0) return;
		await inBatches(watches, (w) => store.deleteWatch(w.$id));
	}
}

async function deleteAccount(deps: Deps, me: string): Promise<Answer> {
	const { store, logError } = deps;
	// The presence goes on its own when it is not told again; a failure here
	// must not keep the person from leaving.
	try {
		await store.deletePresence(me);
	} catch (e) {
		logError(`account: presence of ${me} left to expire: ${message(e)}`);
	}
	await deleteWatches(store);
	await deleteNotes(store, await store.rowsWhere('notes', 'authorId', [me]));
	await deleteAll(store, 'replies', await store.rowsWhere('replies', 'authorId', [me]));
	await deleteAll(store, 'links', await store.rowsWhere('links', 'authorId', [me]));
	await deleteAll(store, 'reports', await store.rowsWhere('reports', 'reporterId', [me]));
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

	try {
		return await deleteAccount(deps, req.userId);
	} catch (e) {
		deps.logError(`account: ${message(e)}`);
		return { status: 500, body: { error: 'unknown' } };
	}
}
