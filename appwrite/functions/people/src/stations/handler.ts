// Fn people /stations, as pure logic: what to answer and what to write for one call.
// main.ts wires it to the runtime, TablesDB and Storage; tests pass a fake
// store. The caller is only ever the user id the runtime sets
// (x-appwrite-user-id), never anything in the body.
//
// Actions (POST, JSON body with `action`):
//   found   { stationId, name, place, model, visibility }
//   invite  { stationId, userId }
//   accept  { stationId }
//   decline { stationId }
//   leave   { stationId }
//   handOver { stationId, userId }
// Answers: 200 with what was written; 400 invalid with problems (userId
// 'not-member' for a hand-over to someone who is not a member); 401; 403
// not-allowed (not the founder, no profile, not invited, someone else's
// station id) or founder-stays (the founder cannot leave: they hand the
// station over first); 404 not-found; 405; 409 already-in, or over-limit (a
// hand-over to someone who founded STATIONS_FOUNDED_MAX already); 429
// too-many (stations founded, people in a station); 500 unknown, the cause
// only in the log.
//
// Who reads what (docs/data-model.md, "Stations and letters"): a public
// station is read by anyone, its member rows by its people (an invited row
// also by its invitee). A private station and its member rows are read by its
// people and invited people; the notes at its place, their replies, links and
// photos by its people only. Every right is a read for one person; nothing
// grants update or delete. Each change of who is in rewrites these reads, in
// an order that makes the same request sent again finish the job.
import { createHash } from 'node:crypto';
import { PLACE_KEY_MAX, STATION_MAX_MEMBERS, STATIONS_FOUNDED_MAX } from '../shared/limits.ts';
import { isAppwriteId } from '../shared/note.ts';
import { parsePlace } from '../shared/places.ts';
import { canWriteAt, checkStation, stationPlace } from '../shared/station.ts';

/** Anyone may read it: a public station. */
export const PUBLIC_READ = 'read("any")';

/** A read for one person, as Appwrite writes it. */
export const readFor = (userId: string) => `read("user:${userId}")`;

/** Rows read or rewritten at once on a station's board. */
export const BOARD_PAGE = 50;

/** Writes made at once while rewriting reads. */
const AT_ONCE = 10;

export type StationsRequest = {
	method: string;
	/** From the x-appwrite-user-id header; empty for a guest. */
	userId: string;
	bodyText: string;
};

export type Answer = { status: number; body: Record<string, unknown> };

/** A row as the store hands it back. */
export type StoredRow = { $id: string; $createdAt: string; $permissions?: string[] } & Record<
	string,
	unknown
>;

export type StationData = {
	name: string;
	place: string;
	model: string;
	hue: number;
	visibility: 'public' | 'private';
	founderId: string;
};
export type MemberData = {
	stationId: string;
	userId: string;
	role: 'founder' | 'member' | 'invited';
	joinedAt: string | null;
};

/** The tables on a station's board whose reads follow its people. */
export type BoardTable = 'notes' | 'replies' | 'links';

export type StationsStore = {
	/** The person's profile row, or null when they have none. */
	getProfile(userId: string): Promise<StoredRow | null>;
	getStation(id: string): Promise<StoredRow | null>;
	/** Writes a station under this id; null when the id is taken. */
	createStation(id: string, data: StationData, permissions: string[]): Promise<StoredRow | null>;
	deleteStation(id: string): Promise<void>;
	setStationReads(id: string, permissions: string[]): Promise<void>;
	/** Names the station's founder. */
	setFounder(id: string, founderId: string): Promise<void>;
	/** Every station this person founded, oldest first. */
	stationsFoundedBy(userId: string): Promise<StoredRow[]>;
	getMember(id: string): Promise<StoredRow | null>;
	/** Every member row of a station, oldest first. */
	membersOf(stationId: string): Promise<StoredRow[]>;
	/** Writes a member row under this id; null when the id is taken. */
	createMember(id: string, data: MemberData, permissions: string[]): Promise<StoredRow | null>;
	updateMember(
		id: string,
		change: { data?: Partial<MemberData>; permissions?: string[] }
	): Promise<StoredRow>;
	deleteMember(id: string): Promise<void>;
	/** Replaces a member row's reads; a row deleted meanwhile (someone left) counts as done. */
	setMemberReads(id: string, permissions: string[]): Promise<void>;
	/**
	 * Up to BOARD_PAGE rows of a board table whose `column` holds any of
	 * `values` (at most BOARD_PAGE), in id order, after the row with id `after`.
	 */
	boardPage(
		table: BoardTable,
		column: string,
		values: string[],
		after: string | null
	): Promise<StoredRow[]>;
	setBoardReads(table: BoardTable, id: string, permissions: string[]): Promise<void>;
	setPhotoReads(id: string, permissions: string[]): Promise<void>;
};

export type Deps = {
	store: StationsStore;
	now: () => Date;
	logError: (message: string) => void;
};

type Problems = Record<string, string>;

const invalid = (problems: Problems): Answer => ({
	status: 400,
	body: { error: 'invalid', problems }
});
const NOT_FOUND: Answer = { status: 404, body: { error: 'not-found' } };
const NOT_ALLOWED: Answer = { status: 403, body: { error: 'not-allowed' } };
const FOUNDER_STAYS: Answer = { status: 403, body: { error: 'founder-stays' } };
const ALREADY_IN: Answer = { status: 409, body: { error: 'already-in' } };
const TOO_MANY: Answer = { status: 429, body: { error: 'too-many' } };
const NOT_MEMBER: Answer = invalid({ userId: 'not-member' });
const OVER_LIMIT: Answer = { status: 409, body: { error: 'over-limit' } };

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * The id of a person's row in a station: 'm' and the first 35 hex characters
 * of the SHA-256 of both, so a second invite collides in Appwrite itself.
 */
export function memberRowId(stationId: string, userId: string): string {
	return `m${sha256(`${stationId}|${userId}`).slice(0, 35)}`;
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

/** A sky place: a star or a galaxy, generated ones too, never a station. */
function isSkyPlace(value: unknown): value is string {
	return typeof value === 'string' && value.length <= PLACE_KEY_MAX && parsePlace(value) !== null;
}

/** Oldest first, ties by id: the order in which rows count against a limit. */
const byAge = (a: StoredRow, b: StoredRow) =>
	a.$createdAt === b.$createdAt
		? a.$id.localeCompare(b.$id)
		: Date.parse(a.$createdAt) - Date.parse(b.$createdAt);

/** Whether the row with this id comes after the first `limit` rows to count. */
function pastLimit(rows: StoredRow[], id: string, limit: number): boolean {
	return [...rows].sort(byAge).findIndex((r) => r.$id === id) >= limit;
}

export const roleOf = (row: StoredRow | null) => (typeof row?.role === 'string' ? row.role : null);

/** Reads as a set: sorted, each once. */
const readsOf = (userIds: string[]) => [...new Set(userIds)].sort().map(readFor);

const same = (a: readonly string[] | undefined, b: readonly string[]) =>
	a !== undefined && a.length === b.length && [...a].sort().every((x, i) => x === b[i]);

/** Runs the steps AT_ONCE at a time. */
async function inBatches<T>(items: T[], step: (item: T) => Promise<void>) {
	for (let i = 0; i < items.length; i += AT_ONCE)
		await Promise.all(items.slice(i, i + AT_ONCE).map(step));
}

/** Who reads what at a station, from the rows of the people in it. */
function readsFor(station: StoredRow, rows: StoredRow[]) {
	const people = rows.filter((r) => canWriteAt(roleOf(r))).map((r) => r.userId as string);
	const invited = rows.filter((r) => roleOf(r) === 'invited').map((r) => r.userId as string);
	const members = readsOf(people);
	const everyone = readsOf([...people, ...invited]);
	const isPrivate = station.visibility === 'private';
	return {
		isPrivate,
		members,
		station: isPrivate ? everyone : [PUBLIC_READ],
		memberRow: (row: StoredRow) =>
			isPrivate
				? everyone
				: roleOf(row) === 'invited'
					? readsOf([...people, row.userId as string])
					: members
	};
}

/**
 * Brings every read at a station in line with `rows`, its people from now on.
 * A row whose reads are already right is left alone. With `board`, a private
 * station's notes, their replies, links and photos follow too, a page at a time.
 */
export async function rewrite(
	store: StationsStore,
	station: StoredRow,
	rows: StoredRow[],
	board: boolean
) {
	const reads = readsFor(station, rows);
	if (reads.isPrivate && !same(station.$permissions, reads.station))
		await store.setStationReads(station.$id, reads.station);
	await inBatches(rows, async (row) => {
		const want = reads.memberRow(row);
		if (!same(row.$permissions, want)) await store.setMemberReads(row.$id, want);
	});
	if (!reads.isPrivate || !board) return;

	const setAll = async (table: BoardTable, page: StoredRow[]) =>
		inBatches(page, async (row) => {
			if (!same(row.$permissions, reads.members))
				await store.setBoardReads(table, row.$id, reads.members);
		});
	/** Every row of a table whose column holds any of these values, a page at a time. */
	const each = async (
		table: BoardTable,
		column: string,
		values: string[],
		visit: (page: StoredRow[]) => Promise<void>
	) => {
		let after: string | null = null;
		for (;;) {
			const page = await store.boardPage(table, column, values, after);
			await visit(page);
			if (page.length < BOARD_PAGE) return;
			after = page[page.length - 1].$id;
		}
	};

	await each('notes', 'place', [stationPlace(station.$id)], async (notes) => {
		await setAll('notes', notes);
		const photoIds = notes.map((n) => n.photoId).filter((p): p is string => typeof p === 'string');
		await inBatches(photoIds, (id) => store.setPhotoReads(id, reads.members));
		if (notes.length === 0) return;
		const ids = notes.map((n) => n.$id);
		await each('replies', 'noteId', ids, (page) => setAll('replies', page));
		await each('links', 'fromNoteId', ids, (page) => setAll('links', page));
	});
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Passes `settle` makes at most before it leaves the rest to the next change. */
const SETTLE_PASSES = 5;

/** Who is in, and how: two reads of the rows agree when this does. */
const peopleOf = (rows: StoredRow[]) =>
	rows
		.map((r) => `${String(r.userId)}:${String(roleOf(r))}`)
		.sort()
		.join('|');

/**
 * Brings every read at a station in line with the people in it now, and
 * again while they changed during the pass (parallel runs invite, accept,
 * decline or leave meanwhile), at most SETTLE_PASSES times. Each run ends
 * with this, after its own writes, so the last run to finish leaves the reads
 * matching who is in at its end, whatever order parallel writes landed in.
 */
export async function settle(
	store: StationsStore,
	stationId: string,
	board: boolean,
	logError: (m: string) => void
) {
	for (let pass = 0; pass < SETTLE_PASSES; pass++) {
		const [station, before] = await Promise.all([
			store.getStation(stationId),
			store.membersOf(stationId)
		]);
		if (!station) return;
		await rewrite(store, station, before, board);
		if (peopleOf(await store.membersOf(stationId)) === peopleOf(before)) return;
	}
	logError(`stations: reads at ${stationId} still changing after ${SETTLE_PASSES} passes`);
}

async function foundStation(
	userId: string,
	body: Record<string, unknown>,
	{ store, now, logError }: Deps
): Promise<Answer> {
	const problems: Problems = {};
	const stationId = body.stationId;
	if (!isAppwriteId(stationId)) problems.stationId = 'station';
	const checked = checkStation(body);
	if (!checked.ok) Object.assign(problems, checked.problems);
	if (!isSkyPlace(body.place)) problems.place = 'place';
	if (!checked.ok || !isAppwriteId(stationId) || !isSkyPlace(body.place)) return invalid(problems);

	const memberId = memberRowId(stationId, userId);
	const founderRow = (): MemberData => ({
		stationId,
		userId,
		role: 'founder',
		joinedAt: now().toISOString()
	});

	// The same draft sent again: hand back what is there, finishing its founder row.
	const existing = await store.getStation(stationId);
	if (existing) {
		if (existing.founderId !== userId) return NOT_ALLOWED;
		const member =
			(await store.getMember(memberId)) ??
			(await store.createMember(memberId, founderRow(), [readFor(userId)])) ??
			(await store.getMember(memberId));
		return { status: 200, body: { station: existing, member } };
	}

	if ((await store.stationsFoundedBy(userId)).length >= STATIONS_FOUNDED_MAX) return TOO_MANY;
	const profile = await store.getProfile(userId);
	if (!profile || typeof profile.hue !== 'number') return NOT_ALLOWED;

	// The founder's row first, the station last: a run cut short leaves no
	// station without its founder, and the same draft sent again finishes.
	const madeMember = await store.createMember(memberId, founderRow(), [readFor(userId)]);
	const member = madeMember ?? (await store.getMember(memberId));
	const data: StationData = {
		name: checked.value.name,
		place: body.place,
		model: checked.value.model,
		hue: profile.hue,
		visibility: checked.value.visibility,
		founderId: userId
	};
	const reads = data.visibility === 'public' ? [PUBLIC_READ] : [readFor(userId)];
	const station = await store.createStation(stationId, data, reads);
	if (!station) {
		// A parallel run of the same draft wrote it first, or someone else's is there.
		const there = await store.getStation(stationId);
		if (there?.founderId === userId) return { status: 200, body: { station: there, member } };
		if (madeMember) await store.deleteMember(memberId);
		return NOT_ALLOWED;
	}

	// Count again: parallel runs may each have passed the first count.
	let founded: StoredRow[] = [];
	try {
		founded = await store.stationsFoundedBy(userId);
	} catch (e) {
		logError(`stations: kept station ${stationId} without counting again: ${message(e)}`);
	}
	if (
		founded.length > STATIONS_FOUNDED_MAX &&
		pastLimit(founded, stationId, STATIONS_FOUNDED_MAX)
	) {
		await store.deleteStation(stationId);
		await store.deleteMember(memberId);
		return TOO_MANY;
	}
	return { status: 200, body: { station, member } };
}

async function invite(
	userId: string,
	body: Record<string, unknown>,
	{ store, logError }: Deps
): Promise<Answer> {
	const problems: Problems = {};
	const { stationId, userId: inviteeId } = body;
	if (!isAppwriteId(stationId)) problems.stationId = 'station';
	if (!isAppwriteId(inviteeId)) problems.userId = 'user';
	if (!isAppwriteId(stationId) || !isAppwriteId(inviteeId)) return invalid(problems);

	const station = await store.getStation(stationId);
	if (!station) return NOT_FOUND;
	if (station.founderId !== userId) return NOT_ALLOWED;
	if (!(await store.getProfile(inviteeId))) return NOT_FOUND;

	const id = memberRowId(stationId, inviteeId);
	const rows = await store.membersOf(stationId);
	const there = rows.find((r) => r.userId === inviteeId);
	if (there && roleOf(there) !== 'invited') return ALREADY_IN;
	let member: StoredRow | null = there ?? null;
	if (!there) {
		if (rows.length >= STATION_MAX_MEMBERS) return TOO_MANY;
		const data: MemberData = { stationId, userId: inviteeId, role: 'invited', joinedAt: null };
		const draft: StoredRow = { $id: id, $createdAt: '', ...data };
		const made = await store.createMember(
			id,
			data,
			readsFor(station, [...rows, draft]).memberRow(draft)
		);
		if (!made) {
			// A parallel invite of the same person: the same row, unless they got in meanwhile.
			member = await store.getMember(id);
			if (!member || roleOf(member) !== 'invited') return ALREADY_IN;
		} else {
			member = made;
			// Count again: parallel invites of others may each have passed the first count.
			let now: StoredRow[] = [];
			try {
				now = await store.membersOf(stationId);
			} catch (e) {
				logError(`stations: kept invitation ${id} without counting again: ${message(e)}`);
			}
			if (now.length > STATION_MAX_MEMBERS && pastLimit(now, id, STATION_MAX_MEMBERS)) {
				await store.deleteMember(id);
				return TOO_MANY;
			}
		}
	}

	// The invitee's reads on the station (private) and the others' on their row.
	await settle(store, stationId, false, logError);
	return { status: 200, body: { member: (await store.getMember(id)) ?? member } };
}

/**
 * The station and the caller's row in it, or the answer when either is not
 * there. With `heal`, a station the caller has no row in gets its reads put
 * right first: a leave or decline cut short after deleting the row is
 * finished by sending it again, though the answer is then 404.
 */
async function mine(
	store: StationsStore,
	userId: string,
	body: Record<string, unknown>,
	heal?: (stationId: string) => Promise<void>
): Promise<Answer | { station: StoredRow; row: StoredRow; id: string }> {
	const stationId = body.stationId;
	if (!isAppwriteId(stationId)) return invalid({ stationId: 'station' });
	const id = memberRowId(stationId, userId);
	const [station, row] = await Promise.all([store.getStation(stationId), store.getMember(id)]);
	if (station && !row && heal) await heal(stationId);
	if (!station || !row) return NOT_FOUND;
	return { station, row, id };
}

const isAnswer = (value: object): value is Answer => 'status' in value;

async function accept(
	userId: string,
	body: Record<string, unknown>,
	{ store, now, logError }: Deps
) {
	const found = await mine(store, userId, body);
	if (isAnswer(found)) return found;
	const { station, row, id } = found;
	if (roleOf(row) === 'founder') return ALREADY_IN;
	// The role first, the reads after: a run cut short leaves a member short of
	// some reads, never anyone reading more than they should; sent again, it
	// finishes the reads.
	const member =
		roleOf(row) === 'invited'
			? await store.updateMember(id, {
					data: { role: 'member', joinedAt: now().toISOString() }
				})
			: row;
	await settle(store, station.$id, true, logError);
	return { status: 200, body: { member } };
}

/**
 * Takes someone out: every read without them first, their row after, so a
 * cut run can be sent again; then the reads are settled against who is in
 * now, as parallel runs may have written reads from older lists meanwhile.
 */
export async function takeOut(
	store: StationsStore,
	station: StoredRow,
	id: string,
	logError: (m: string) => void
): Promise<Answer> {
	const rest = (await store.membersOf(station.$id)).filter((r) => r.$id !== id);
	await rewrite(store, station, rest, true);
	await store.deleteMember(id);
	await settle(store, station.$id, true, logError);
	return { status: 200, body: { stationId: station.$id } };
}

const healer = (store: StationsStore, logError: (m: string) => void) => (stationId: string) =>
	settle(store, stationId, true, logError);

async function decline(userId: string, body: Record<string, unknown>, { store, logError }: Deps) {
	const found = await mine(store, userId, body, healer(store, logError));
	if (isAnswer(found)) return found;
	if (roleOf(found.row) !== 'invited') return NOT_ALLOWED;
	return takeOut(store, found.station, found.id, logError);
}

async function leave(userId: string, body: Record<string, unknown>, { store, logError }: Deps) {
	const found = await mine(store, userId, body, healer(store, logError));
	if (isAnswer(found)) return found;
	const role = roleOf(found.row);
	// founderId decides, as invite does: a hand-over cut short (handOver)
	// names the new founder there before their row says so.
	if (role === 'founder' || found.station.founderId === userId) return FOUNDER_STAYS;
	if (role !== 'member') return NOT_ALLOWED;
	return takeOut(store, found.station, found.id, logError);
}

/**
 * The founder hands the station to one of its members (D-045). founderId
 * first: invite and leave go by it, so from then on the new founder invites
 * and cannot leave, and the old one does neither. The new founder's stations
 * are counted again right after it (parallel hand-overs or founds); past the
 * limit, it goes back. Then the new founder's row says founder and the old
 * one's member, and the reads are settled. Sent again with founderId already
 * naming the person, it finishes the rows; a cut anywhere is finished so. If
 * the person is gone meanwhile, everything goes back.
 */
async function handOver(
	userId: string,
	body: Record<string, unknown>,
	{ store, logError }: Deps
): Promise<Answer> {
	const problems: Problems = {};
	const { stationId, userId: toId } = body;
	if (!isAppwriteId(stationId)) problems.stationId = 'station';
	if (!isAppwriteId(toId)) problems.userId = 'user';
	if (!isAppwriteId(stationId) || !isAppwriteId(toId)) return invalid(problems);

	const station = await store.getStation(stationId);
	if (!station) return NOT_FOUND;
	const myId = memberRowId(stationId, userId);
	const theirId = memberRowId(stationId, toId);
	const [mine, theirs] = await Promise.all([store.getMember(myId), store.getMember(theirId)]);
	const isMember = (row: StoredRow | null) => roleOf(row) === 'member' || roleOf(row) === 'founder';

	/** Puts the station back as it was before this hand-over, and refuses with `answer`. */
	const back = async (answer: Answer) => {
		await store.setFounder(stationId, userId);
		const me = await store.getMember(myId);
		if (me && roleOf(me) !== 'founder')
			await store.updateMember(myId, { data: { role: 'founder' } });
		const them = await store.getMember(theirId);
		if (them && roleOf(them) === 'founder')
			await store.updateMember(theirId, { data: { role: 'member' } });
		return answer;
	};
	const pastLimit = async () => (await store.stationsFoundedBy(toId)).length > STATIONS_FOUNDED_MAX;

	if (station.founderId === userId) {
		if (toId === userId || roleOf(theirs) !== 'member') return NOT_MEMBER;
		if ((await store.stationsFoundedBy(toId)).length >= STATIONS_FOUNDED_MAX) return OVER_LIMIT;
		await store.setFounder(stationId, toId);
		if (await pastLimit()) return back(OVER_LIMIT);
	} else if (station.founderId === toId && isMember(mine)) {
		// Sent again: the founder is named already. A run cut short is finished
		// (the old founder's row still says founder); one done hands back the station.
		if (roleOf(mine) === 'founder' && (await pastLimit())) return back(OVER_LIMIT);
	} else {
		return NOT_ALLOWED;
	}

	const them = await store.getMember(theirId);
	if (!isMember(them)) return back(NOT_MEMBER);
	if (roleOf(them) !== 'founder') await store.updateMember(theirId, { data: { role: 'founder' } });
	const me = await store.getMember(myId);
	if (me && roleOf(me) === 'founder') await store.updateMember(myId, { data: { role: 'member' } });
	// They may have left while the rows changed: a station never stays with a founder who is gone.
	if (!(await store.getMember(theirId))) return back(NOT_MEMBER);
	await settle(store, stationId, true, logError);
	return { status: 200, body: { station: (await store.getStation(stationId)) ?? station } };
}

const ACTIONS = { found: foundStation, invite, accept, decline, leave, handOver } as const;

export async function handleStations(req: StationsRequest, deps: Deps): Promise<Answer> {
	if (req.method !== 'POST') return { status: 405, body: { error: 'method' } };
	if (!req.userId) return { status: 401, body: { error: 'not-signed-in' } };

	const body = parseBody(req.bodyText);
	const action = typeof body.action === 'string' ? body.action : '';
	if (!Object.hasOwn(ACTIONS, action)) return invalid({ action: 'action' });

	try {
		return await ACTIONS[action as keyof typeof ACTIONS](req.userId, body, deps);
	} catch (e) {
		deps.logError(`stations: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
		return { status: 500, body: { error: 'unknown' } };
	}
}
