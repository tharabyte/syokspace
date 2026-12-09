import { describe, expect, it } from 'vitest';
import { memberRowId, PUBLIC_READ, readFor, type StationsStore } from '../stations/handler.ts';
import { REMOVED_NOTE, isAppwriteId } from '../shared/note.ts';
import {
	BUDGET_MS,
	NO_LONGER_HERE,
	handleAccount,
	type AccountRequest,
	type AccountStore,
	type AccountTable,
	type StoredRow
} from './handler.ts';

const NOW = new Date('2026-12-07T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR).toISOString();

const ANA = 'user-ana'; // deletes her account
const RIN = 'user-rin';
const CAI = 'user-cai';
const DOV = 'user-dov';

type Tables = Record<AccountTable, Map<string, StoredRow>>;

/** Everything the fakes hold: rows by table, photos with their reads, watches, presences and users. */
type World = {
	tables: Tables;
	photos: Map<string, string[]>;
	presences: Set<string>;
	users: Set<string>;
};

const r = (
	$id: string,
	fields: Record<string, unknown>,
	$permissions: string[] = [],
	$createdAt = ago(100)
): StoredRow => ({ $id, $createdAt, $permissions, ...fields });

const mem = (
	stationId: string,
	userId: string,
	role: string,
	joinedHoursAgo: number | null,
	permissions: string[] = []
) =>
	r(
		memberRowId(stationId, userId),
		{
			stationId,
			userId,
			role,
			joinedAt: joinedHoursAgo === null ? null : ago(joinedHoursAgo)
		},
		permissions,
		ago(joinedHoursAgo ?? 1)
	);

const station = (
	id: string,
	visibility: 'public' | 'private',
	founderId: string,
	reads: string[]
) =>
	r(
		id,
		{ name: id, place: 'star:91262', model: 'rotor-nexus', hue: 220, visibility, founderId },
		reads
	);

const reads = (...ids: string[]) => ids.map(readFor);
const ownerDelete = (id: string) => `delete("user:${id}")`;
/** A watch as the app writes it: read and delete for its person alone. */
const watchOf = (id: string, place: string, owner: string) =>
	r(id, { place }, [readFor(owner), ownerDelete(owner)]);
/** Public watch rows someone planted: more than a page. */
const PLANTED = 250;

/**
 * A small world around Ana, who deletes her account:
 * - her note n1 (photo p1) with Rin's reply r1, her link l1 from it, Rin's link l2 to it:
 *   it stays as a removed note (D-045);
 * - her note n5 nobody replied to, Rin's link l6 to it; her note n6 with only her own reply r5;
 * - removed notes n7 (only Ana's reply r6 left under it, Rin's link l7 to it) and n8
 *   (Ana's reply r7 and Cai's r8);
 *   Rin's note n2 with Ana's reply r2; a link l3 Ana left from a note never written;
 * - records of notes and letters posted (D-046): po1, po2 (Ana's), po3 (Rin's);
 * - reports rep1 (Ana's) and rep2 (Rin's); watches w1, w2 (Ana's), w3 (Rin's), w4 and w5
 *   (Rin's and Dov's, at S2) and PLANTED public rows nobody may delete but their maker;
 * - letters: L1 Ana to Rin, not opened (photo lp1); L2 Ana to Rin, opened (photo lp2);
 *   L3 Rin to Ana (photo lp3); L4 Rin to Cai;
 * - S1, private, Ana's once and handed to Rin (D-045): Rin founds it, Ana and Cai are
 *   members, Dov is invited; its board n3 (photo p3) and r3;
 * - S2, public, Ana's, nobody else in but Dov invited; its board n4 (photo p4), r4, l4,
 *   and Rin's link l5 from her sky note n2 to S2's place;
 * - S3, private, Rin's, with Ana and Cai; S4, public, Rin's, Ana invited.
 */
function seed(): World {
	const t = (rows: StoredRow[]) => new Map(rows.map((x) => [x.$id, x]));
	const s1 = [ANA, RIN, CAI];
	return {
		tables: {
			profiles: t([ANA, RIN, CAI, DOV].map((id) => r(id, { handle: id.slice(5), hue: 220 }))),
			notes: t([
				r(
					'n1',
					{ authorId: ANA, place: 'star:1', placeName: 'Vega', text: 'mine', photoId: 'p1' },
					[PUBLIC_READ]
				),
				r('n5', { authorId: ANA, place: 'star:1', photoId: null }, [PUBLIC_READ]),
				r('n6', { authorId: ANA, place: 'star:1', photoId: null }, [PUBLIC_READ]),
				r('n7', { place: 'star:1', placeName: 'Vega', ...REMOVED_NOTE }, [PUBLIC_READ]),
				r('n8', { place: 'star:1', placeName: 'Vega', ...REMOVED_NOTE }, [PUBLIC_READ]),
				r('n2', { authorId: RIN, place: 'star:1', photoId: null }, [PUBLIC_READ]),
				r('n3', { authorId: RIN, place: 'st:S1', photoId: 'p3' }, reads(...s1)),
				r('n4', { authorId: RIN, place: 'st:S2', photoId: 'p4' }, [PUBLIC_READ])
			]),
			replies: t([
				r('r1', { noteId: 'n1', authorId: RIN }, [PUBLIC_READ]),
				r('r2', { noteId: 'n2', authorId: ANA }, [PUBLIC_READ]),
				r('r3', { noteId: 'n3', authorId: CAI }, reads(...s1)),
				r('r4', { noteId: 'n4', authorId: RIN }, [PUBLIC_READ]),
				r('r5', { noteId: 'n6', authorId: ANA }, [PUBLIC_READ]),
				r('r6', { noteId: 'n7', authorId: ANA }, [PUBLIC_READ]),
				r('r7', { noteId: 'n8', authorId: ANA }, [PUBLIC_READ]),
				r('r8', { noteId: 'n8', authorId: CAI }, [PUBLIC_READ])
			]),
			links: t([
				r('l1', { fromNoteId: 'n1', toNoteId: null, toPlace: 'star:2', authorId: ANA }),
				r('l2', { fromNoteId: 'n2', toNoteId: 'n1', toPlace: null, authorId: RIN }),
				r('l3', { fromNoteId: 'never', toNoteId: null, toPlace: 'star:3', authorId: ANA }),
				r('l4', { fromNoteId: 'n4', toNoteId: null, toPlace: 'star:4', authorId: RIN }),
				r('l5', { fromNoteId: 'n2', toNoteId: null, toPlace: 'st:S2', authorId: RIN }),
				r('l6', { fromNoteId: 'n2', toNoteId: 'n5', toPlace: null, authorId: RIN }),
				r('l7', { fromNoteId: 'n3', toNoteId: 'n7', toPlace: null, authorId: RIN })
			]),
			watches: t([
				watchOf('w1', 'star:1', ANA),
				watchOf('w2', 'st:S3', ANA),
				watchOf('w3', 'star:1', RIN),
				watchOf('w4', 'st:S2', RIN),
				watchOf('w5', 'st:S2', DOV),
				// planted by someone else, readable by anyone, never Ana's to delete
				...Array.from({ length: PLANTED }, (_, i) =>
					r(`pub${String(i).padStart(3, '0')}`, { place: 'star:1' }, [PUBLIC_READ])
				)
			]),
			posts: t([
				r('po1', { writerId: ANA, kind: 'note' }),
				r('po2', { writerId: ANA, kind: 'letter' }),
				r('po3', { writerId: RIN, kind: 'note' })
			]),
			reports: t([
				r('rep1', { targetType: 'note', targetId: 'n2', reporterId: ANA }),
				r('rep2', { targetType: 'reply', targetId: 'r2', reporterId: RIN })
			]),
			letters: t([
				r('L1', { stationId: 'S3', fromId: ANA, toId: RIN, openedAt: null }, reads(ANA, RIN)),
				r('L2', { stationId: 'S3', fromId: ANA, toId: RIN, openedAt: ago(2) }, reads(ANA, RIN)),
				r('L3', { stationId: 'S3', fromId: RIN, toId: ANA, openedAt: null }, reads(RIN, ANA)),
				r('L4', { stationId: 'S3', fromId: RIN, toId: CAI, openedAt: null }, reads(RIN, CAI))
			]),
			letter_bodies: t([
				r('L1', { letterId: 'L1', photoId: 'lp1' }, reads(ANA)),
				r('L2', { letterId: 'L2', photoId: 'lp2' }, reads(ANA, RIN)),
				r('L3', { letterId: 'L3', photoId: 'lp3' }, reads(RIN)),
				r('L4', { letterId: 'L4', photoId: null }, reads(RIN))
			]),
			stations: t([
				station('S1', 'private', RIN, reads(ANA, RIN, CAI, DOV)),
				station('S2', 'public', ANA, [PUBLIC_READ]),
				station('S3', 'private', RIN, reads(RIN, ANA, CAI)),
				station('S4', 'public', RIN, [PUBLIC_READ])
			]),
			station_members: t([
				mem('S1', ANA, 'member', 100, reads(ANA, RIN, CAI, DOV)),
				mem('S1', RIN, 'founder', 50, reads(ANA, RIN, CAI, DOV)),
				mem('S1', CAI, 'member', 20, reads(ANA, RIN, CAI, DOV)),
				mem('S1', DOV, 'invited', null, reads(ANA, RIN, CAI, DOV)),
				mem('S2', ANA, 'founder', 100, reads(ANA)),
				mem('S2', DOV, 'invited', null, reads(ANA, DOV)),
				mem('S3', RIN, 'founder', 100, reads(RIN, ANA, CAI)),
				mem('S3', ANA, 'member', 60, reads(RIN, ANA, CAI)),
				mem('S3', CAI, 'member', 30, reads(RIN, ANA, CAI)),
				mem('S4', RIN, 'founder', 100, reads(RIN)),
				mem('S4', ANA, 'invited', null, reads(RIN, ANA))
			])
		},
		photos: new Map([
			['p1', [PUBLIC_READ]],
			['p3', reads(ANA, RIN, CAI)],
			['p4', [PUBLIC_READ]],
			['lp1', reads(ANA)],
			['lp2', reads(ANA, RIN)],
			['lp3', reads(RIN)],
			['other', [PUBLIC_READ]]
		]),
		presences: new Set([ANA, RIN]),
		users: new Set([ANA, RIN, CAI, DOV])
	};
}

/** As a store answers: never at once, a throw becoming a rejection. */
const later = <T>(f: () => T): Promise<T> => Promise.resolve().then(f);

/** Rows a fake caller page holds. */
const WATCH_PAGE = 100;

const gone = () => Object.assign(new Error('row_not_found'), { code: 404 });

/**
 * Fake stores over one world. Every write is counted and named in `writes`;
 * with `cutAt`, the write with that number throws instead, as a run cut short.
 */
function fakes(
	world: World,
	options: { cutAt?: number; presenceFails?: boolean; afterWrite?: () => void } = {}
) {
	const writes: string[] = [];
	const write = (name: string) => {
		if (writes.length === options.cutAt) throw new Error(`cut at ${name}`);
		writes.push(name);
		options.afterWrite?.();
	};
	const copy = (row: StoredRow | undefined) => (row ? structuredClone(row) : null);
	const byAge = (a: StoredRow, b: StoredRow) =>
		a.$createdAt === b.$createdAt
			? a.$id.localeCompare(b.$id)
			: a.$createdAt.localeCompare(b.$createdAt);
	const { tables } = world;

	const account: AccountStore = {
		rowsWhere: (table, column, values) =>
			later(() =>
				[...tables[table].values()]
					.filter((x) => values.includes(x[column] as string))
					.sort((a, b) => a.$id.localeCompare(b.$id))
					.map((x) => structuredClone(x))
			),
		getRow: (table, id) => later(() => copy(tables[table].get(id))),
		deleteRow: (table, id) =>
			later(() => {
				write(`delete ${table} ${id}`);
				tables[table].delete(id);
			}),
		updateRow: (table, id, { data, permissions }) =>
			later(() => {
				write(`update ${table} ${id}`);
				const there = tables[table].get(id);
				if (!there) return;
				Object.assign(there, data ?? {});
				if (permissions) there.$permissions = [...permissions];
			}),
		deletePhoto: (id) =>
			later(() => {
				write(`delete photo ${id}`);
				world.photos.delete(id);
			}),
		setPhotoReads: (id, permissions) =>
			later(() => {
				write(`reads photo ${id}`);
				if (world.photos.has(id)) world.photos.set(id, [...permissions]);
			}),
		// as Ana's session reads them: rows she may read, a page at a time in id order
		callerWatches: (after) =>
			later(() => {
				const readable = [...tables.watches.values()]
					.filter((w) =>
						(w.$permissions ?? []).some((p) => p === PUBLIC_READ || p === readFor(ANA))
					)
					.sort((a, b) => a.$id.localeCompare(b.$id));
				const start = after === null ? 0 : readable.findIndex((w) => w.$id === after) + 1;
				return readable.slice(start, start + WATCH_PAGE).map((w) => structuredClone(w));
			}),
		// as Ana's session deletes: Appwrite refuses a row she has no delete right on
		deleteWatch: (id) =>
			later(() => {
				const there = tables.watches.get(id);
				if (there && !(there.$permissions ?? []).includes(ownerDelete(ANA)))
					throw Object.assign(new Error('user_unauthorized'), { code: 401 });
				write(`delete watch ${id}`);
				tables.watches.delete(id);
			}),
		deletePresence: (userId) =>
			later(() => {
				// best effort (it expires on its own): its failure is its own test, never a cut
				if (options.presenceFails) throw new Error('presence service down');
				writes.push(`delete presence ${userId}`);
				world.presences.delete(userId);
			}),
		deleteUser: (userId) =>
			later(() => {
				write(`delete user ${userId}`);
				world.users.delete(userId);
			})
	};

	const unused = () => Promise.reject(new Error('not used by /account'));
	const stations: StationsStore = {
		getProfile: unused,
		createStation: unused,
		stationsFoundedBy: unused,
		createMember: unused,
		setFounder: unused,
		getStation: (id) => later(() => copy(tables.stations.get(id))),
		getMember: (id) => later(() => copy(tables.station_members.get(id))),
		membersOf: (stationId) =>
			later(() =>
				[...tables.station_members.values()]
					.filter((m) => m.stationId === stationId)
					.sort(byAge)
					.map((m) => structuredClone(m))
			),
		deleteStation: (id) =>
			later(() => {
				write(`delete stations ${id}`);
				tables.stations.delete(id);
			}),
		setStationReads: (id, permissions) =>
			later(() => {
				write(`reads stations ${id}`);
				tables.stations.get(id)!.$permissions = [...permissions];
			}),
		updateMember: (id, { data, permissions }) =>
			later(() => {
				write(`update station_members ${id}`);
				const there = tables.station_members.get(id);
				if (!there) throw gone();
				Object.assign(there, data ?? {});
				if (permissions) there.$permissions = [...permissions];
				return structuredClone(there);
			}),
		deleteMember: (id) =>
			later(() => {
				write(`delete station_members ${id}`);
				if (!tables.station_members.delete(id)) throw gone();
			}),
		setMemberReads: (id, permissions) =>
			later(() => {
				write(`reads station_members ${id}`);
				const there = tables.station_members.get(id);
				if (there) there.$permissions = [...permissions];
			}),
		boardPage: (table, column, values, after) =>
			later(() => {
				const all = [...tables[table].values()]
					.filter((x) => values.includes(x[column] as string))
					.sort((a, b) => a.$id.localeCompare(b.$id));
				const start = after === null ? 0 : all.findIndex((x) => x.$id === after) + 1;
				return all.slice(start, start + 50).map((x) => structuredClone(x));
			}),
		setBoardReads: (table, id, permissions) =>
			later(() => {
				write(`reads ${table} ${id}`);
				const there = tables[table].get(id);
				if (there) there.$permissions = [...permissions];
			}),
		setPhotoReads: (id, permissions) =>
			later(() => {
				write(`reads photo ${id}`);
				if (world.photos.has(id)) world.photos.set(id, [...permissions]);
			})
	};
	return { account, stations, writes };
}

const request = (over: Partial<AccountRequest> = {}): AccountRequest => ({
	method: 'POST',
	userId: ANA,
	hasJwt: true,
	bodyText: JSON.stringify({ action: 'delete' }),
	...over
});

async function run(
	world: World,
	options: {
		cutAt?: number;
		presenceFails?: boolean;
		afterWrite?: () => void;
		req?: Partial<AccountRequest>;
		/** How far the clock moves each time the run looks at it (each store call). */
		msPerCall?: number;
	} = {}
) {
	const { account, stations, writes } = fakes(world, options);
	const logged: string[] = [];
	let clock = 0;
	const answer = await handleAccount(request(options.req), {
		store: account,
		stations,
		now: () => (clock += options.msPerCall ?? 0),
		logError: (m) => logged.push(m)
	});
	return { answer, writes, logged };
}

const ids = (map: Map<string, unknown>) => [...map.keys()].sort();
const sorted = (xs: readonly string[] | undefined) => [...(xs ?? [])].sort();

/** The world as plain data, to compare two runs. */
const snapshot = (world: World) =>
	JSON.parse(
		JSON.stringify({
			tables: Object.fromEntries(
				Object.entries(world.tables).map(([name, rows]) => [
					name,
					[...rows.values()]
						.map((x) => ({ ...x, $permissions: sorted(x.$permissions) }))
						.sort((a, b) => a.$id.localeCompare(b.$id))
				])
			),
			photos: [...world.photos.entries()]
				.map(([id, p]) => [id, sorted(p)])
				.sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
			presences: [...world.presences].sort(),
			users: [...world.users].sort()
		})
	) as unknown;

describe('Fn people /account: the request', () => {
	it('takes only POST', async () => {
		const { answer, writes } = await run(seed(), { req: { method: 'GET' } });
		expect(answer).toEqual({ status: 405, body: { error: 'method' } });
		expect(writes).toEqual([]);
	});

	it('refuses a guest, and a run with no user session to act as', async () => {
		for (const req of [{ userId: '' }, { hasJwt: false }]) {
			const { answer, writes } = await run(seed(), { req });
			expect(answer).toEqual({ status: 401, body: { error: 'not-signed-in' } });
			expect(writes).toEqual([]);
		}
	});

	it.each(['', '{}', '{"action":"remove"}', 'not json', '[]'])(
		'refuses %j without the delete action, deleting nothing',
		async (bodyText) => {
			const { answer, writes } = await run(seed(), { req: { bodyText } });
			expect(answer).toEqual({
				status: 400,
				body: { error: 'invalid', problems: { action: 'action' } }
			});
			expect(writes).toEqual([]);
		}
	);

	it('deletes only the caller, whatever user id the body names', async () => {
		const world = seed();
		const { answer } = await run(world, {
			req: { bodyText: JSON.stringify({ action: 'delete', userId: RIN, $id: RIN }) }
		});
		expect(answer.status).toBe(200);
		expect(world.users.has(RIN)).toBe(true);
		expect(world.tables.profiles.has(RIN)).toBe(true);
		expect(world.users.has(ANA)).toBe(false);
	});
});

describe('Fn people /account: what goes and what stays', () => {
	it('answers 200 deleted, removing the profile and, last of all, the account', async () => {
		const world = seed();
		const { answer, writes } = await run(world);
		expect(answer).toEqual({ status: 200, body: { deleted: true } });
		expect(world.users.has(ANA)).toBe(false);
		expect(world.tables.profiles.has(ANA)).toBe(false);
		expect(writes.at(-1)).toBe(`delete user ${ANA}`);
		expect(writes.at(-2)).toBe(`delete profiles ${ANA}`);
	});

	it('removes her notes nobody else replied to, with their own replies, links and photos, and her replies and links', async () => {
		const world = seed();
		await run(world);
		// n2, n3 Rin's; n1 and n8 removed notes; n4 went with S2; n5, n6 hers; n7 lost its last reply
		expect(ids(world.tables.notes)).toEqual(['n1', 'n2', 'n3', 'n8']);
		expect(ids(world.tables.replies)).toEqual(['r1', 'r3', 'r8']);
		expect(ids(world.tables.links)).toEqual(['l2']);
		expect(world.photos.has('p1')).toBe(false);
		expect(world.photos.has('other')).toBe(true);
	});

	// D-045: others' replies are theirs; her words, photo and name go, the note stays.
	it('keeps a note of hers someone replied to as a removed note: no words, no photo, no writer', async () => {
		const world = seed();
		await run(world);
		expect(world.tables.notes.get('n1')).toMatchObject({
			...REMOVED_NOTE,
			place: 'star:1',
			placeName: 'Vega'
		});
		expect(world.tables.notes.get('n1')!.$permissions).toEqual([PUBLIC_READ]);
		expect(world.tables.replies.get('r1')).toMatchObject({ noteId: 'n1', authorId: RIN });
		expect(world.tables.links.has('l1')).toBe(false); // hers, from it
		expect(world.tables.links.has('l2')).toBe(true); // Rin's, to it
	});

	it('changes a removed note’s row last, after its photo and her links from it', async () => {
		const world = seed();
		const { writes } = await run(world);
		const at = (w: string) => writes.indexOf(w);
		expect(at('update notes n1')).toBeGreaterThan(at('delete photo p1'));
		expect(at('update notes n1')).toBeGreaterThan(at('delete links l1'));
		expect(writes.filter((w) => w.endsWith(' n1'))).toEqual(['update notes n1']);
	});

	it('takes a removed note her reply was the last under, with the links to it; keeps one others replied under', async () => {
		const world = seed();
		const { writes } = await run(world);
		expect(world.tables.notes.has('n7')).toBe(false);
		expect(world.tables.links.has('l7')).toBe(false);
		expect(world.tables.replies.has('r6')).toBe(false);
		// the note goes before her reply, so a cut run finds the reply again by her
		expect(writes.indexOf('delete notes n7')).toBeLessThan(writes.indexOf('delete replies r6'));
		expect(world.tables.notes.has('n8')).toBe(true);
		expect(world.tables.replies.has('r8')).toBe(true);
	});

	it('removes her records of notes and letters posted and keeps everyone else’s', async () => {
		const world = seed();
		await run(world);
		expect(ids(world.tables.posts)).toEqual(['po3']);
	});

	it('removes the reports she made and keeps the ones others made', async () => {
		const world = seed();
		await run(world);
		expect(ids(world.tables.reports)).toEqual(['rep2']);
	});

	it('removes her presence and her watches, found page by page as her and deleted as her', async () => {
		const world = seed();
		await run(world);
		expect([...world.presences]).toEqual([RIN]);
		expect(world.tables.watches.has('w1')).toBe(false);
		expect(world.tables.watches.has('w2')).toBe(false);
		expect(world.tables.watches.has('w3')).toBe(true);
	});

	it('leaves alone watches she can read but did not make (public rows planted past a page)', async () => {
		const world = seed();
		const { answer, writes } = await run(world);
		expect(answer.status).toBe(200);
		const planted = [...world.tables.watches.keys()].filter((id) => id.startsWith('pub'));
		expect(planted).toHaveLength(PLANTED);
		expect(writes.filter((w) => w.startsWith('delete watch '))).toEqual([
			'delete watch w1',
			'delete watch w2'
		]);
	});

	it('finds her watches on a page after the planted ones', async () => {
		const world = seed();
		world.tables.watches.set('zz-late', watchOf('zz-late', 'star:9', ANA));
		await run(world);
		expect(world.tables.watches.has('zz-late')).toBe(false);
	});

	it('still removes everything else when the presence cannot be removed (it expires on its own), logging why', async () => {
		const world = seed();
		const { answer, logged } = await run(world, { presenceFails: true });
		expect(answer.status).toBe(200);
		expect(world.users.has(ANA)).toBe(false);
		expect(logged.join('\n')).toMatch(/presence/);
	});

	it('removes letters to her and unopened letters from her, envelope, body and photo', async () => {
		const world = seed();
		await run(world);
		expect(ids(world.tables.letters)).toEqual(['L2', 'L4']);
		expect(ids(world.tables.letter_bodies)).toEqual(['L2', 'L4']);
		expect(world.photos.has('lp1')).toBe(false);
		expect(world.photos.has('lp3')).toBe(false);
	});

	it('keeps an opened letter she wrote for its recipient alone, her reads taken off', async () => {
		const world = seed();
		await run(world);
		expect(world.tables.letters.get('L2')).toMatchObject({ fromId: NO_LONGER_HERE, toId: RIN });
		expect(world.tables.letters.get('L2')!.$permissions).toEqual(reads(RIN));
		expect(world.tables.letter_bodies.get('L2')!.$permissions).toEqual(reads(RIN));
		expect(world.photos.get('lp2')).toEqual(reads(RIN));
	});

	it('names the writer of a letter it keeps as nobody who could sign in again under her id', () => {
		// Appwrite lets a client pick its user id, so her id could come back as someone else
		expect(isAppwriteId(NO_LONGER_HERE)).toBe(false);
		expect(NO_LONGER_HERE.length).toBeLessThanOrEqual(36);
	});

	it('changes the kept letter’s envelope last: its body and photo first, so a cut run finds it again by her', async () => {
		const world = seed();
		const { writes } = await run(world);
		const at = (w: string) => writes.indexOf(w);
		expect(at('update letters L2')).toBeGreaterThan(at('update letter_bodies L2'));
		expect(at('update letters L2')).toBeGreaterThan(at('reads photo lp2'));
	});

	it('takes her out of a station she handed over like any member, reads rewritten without her', async () => {
		const world = seed();
		await run(world);
		const s1 = world.tables.stations.get('S1')!;
		expect(s1.founderId).toBe(RIN);
		expect(sorted(s1.$permissions)).toEqual(sorted(reads(RIN, CAI, DOV)));
		const rows = [...world.tables.station_members.values()].filter((m) => m.stationId === 'S1');
		expect(rows.map((m) => [m.userId, m.role]).sort()).toEqual([
			[CAI, 'member'],
			[DOV, 'invited'],
			[RIN, 'founder']
		]);
		for (const m of rows) expect(sorted(m.$permissions)).toEqual(sorted(reads(RIN, CAI, DOV)));
		expect(sorted(world.tables.notes.get('n3')!.$permissions)).toEqual(sorted(reads(RIN, CAI)));
		expect(sorted(world.tables.replies.get('r3')!.$permissions)).toEqual(sorted(reads(RIN, CAI)));
		expect(sorted(world.photos.get('p3'))).toEqual(sorted(reads(RIN, CAI)));
	});

	it('closes a station only she is in, invited people not counting, with its board', async () => {
		const world = seed();
		await run(world);
		expect(world.tables.stations.has('S2')).toBe(false);
		const left = [...world.tables.station_members.values()].filter((m) => m.stationId === 'S2');
		expect(left).toEqual([]);
		expect(world.tables.notes.has('n4')).toBe(false);
		expect(world.tables.replies.has('r4')).toBe(false);
		expect(world.tables.links.has('l4')).toBe(false);
		expect(world.photos.has('p4')).toBe(false);
	});

	it('closing a station also removes links to its place and everyone’s watches on it', async () => {
		const world = seed();
		await run(world);
		expect(world.tables.links.has('l5')).toBe(false);
		expect(world.tables.watches.has('w4')).toBe(false);
		expect(world.tables.watches.has('w5')).toBe(false);
		expect(world.tables.notes.has('n2')).toBe(true); // l5's note is Rin's own, on the sky
	});

	it('closing a station takes its reads away first, before its board or any member row goes', async () => {
		const world = seed();
		const { writes } = await run(world);
		const s2Rows = [memberRowId('S2', ANA), memberRowId('S2', DOV)];
		const first = writes.findIndex(
			(w) =>
				w.includes(' S2') ||
				s2Rows.some((id) => w.endsWith(id)) ||
				/\b(n4|r4|l4|l5|p4|w4|w5)$/.test(w)
		);
		expect(writes[first]).toBe('update stations S2');
		const cut = seed();
		await run(cut, { cutAt: first + 1 });
		expect(cut.tables.stations.get('S2')!.$permissions).toEqual([]);
		expect(cut.tables.station_members.has(memberRowId('S2', DOV))).toBe(true);
	});

	it('takes her out of stations others built, and declines invitations to her', async () => {
		const world = seed();
		await run(world);
		expect(world.tables.station_members.has(memberRowId('S3', ANA))).toBe(false);
		expect(world.tables.station_members.has(memberRowId('S4', ANA))).toBe(false);
		expect(world.tables.stations.get('S3')!.founderId).toBe(RIN);
		expect(sorted(world.tables.stations.get('S3')!.$permissions)).toEqual(sorted(reads(RIN, CAI)));
		for (const id of [memberRowId('S3', RIN), memberRowId('S3', CAI)])
			expect(sorted(world.tables.station_members.get(id)!.$permissions)).toEqual(
				sorted(reads(RIN, CAI))
			);
		expect(world.tables.station_members.get(memberRowId('S4', RIN))!.$permissions).toEqual(
			reads(RIN)
		);
	});

	it('leaves her id nowhere: no row names her, no right reads for her', async () => {
		const world = seed();
		await run(world);
		const fields = Object.values(world.tables).flatMap((t) =>
			[...t.values()].map((x) => JSON.stringify({ ...x, $permissions: [] }))
		);
		for (const f of fields) expect(f).not.toContain(ANA);
	});

	it('leaves no read for her anywhere', async () => {
		const world = seed();
		await run(world);
		const all = [
			...Object.values(world.tables).flatMap((t) =>
				[...t.values()].flatMap((x) => x.$permissions ?? [])
			),
			...[...world.photos.values()].flat()
		];
		expect(all).not.toContain(readFor(ANA));
	});

	// D-045: she hands a station others are in over herself; nothing is deleted until she has.
	/** The world with S1 still Ana's: Rin and Cai members, Dov invited. */
	function stillHers() {
		const world = seed();
		world.tables.stations.get('S1')!.founderId = ANA;
		world.tables.station_members.get(memberRowId('S1', ANA))!.role = 'founder';
		world.tables.station_members.get(memberRowId('S1', RIN))!.role = 'member';
		return world;
	}

	it('refuses while she built a station another member is in (409 hand-over-first, its id), deleting nothing', async () => {
		const world = stillHers();
		const before = snapshot(world);
		const { answer, writes } = await run(world);
		expect(answer).toEqual({ status: 409, body: { error: 'hand-over-first', stationIds: ['S1'] } });
		expect(writes).toEqual([]);
		expect(snapshot(world)).toEqual(before);
		expect(world.presences.has(ANA)).toBe(true);
	});

	it('never hands a station over itself any more: S1 stays hers and the run stops', async () => {
		const world = stillHers();
		await run(world);
		expect(world.tables.stations.get('S1')!.founderId).toBe(ANA);
		expect(world.users.has(ANA)).toBe(true);
	});

	it('stops with hand-over-first when a station of hers gains a member while it runs', async () => {
		const world = seed();
		// Dov accepts his invitation to S2 once the run is under way (after its first write)
		const { answer } = await run(world, {
			afterWrite: () => {
				world.tables.station_members.get(memberRowId('S2', DOV))!.role = 'member';
			}
		});
		expect(answer).toEqual({ status: 409, body: { error: 'hand-over-first', stationIds: ['S2'] } });
		expect(world.tables.stations.has('S2')).toBe(true);
		expect(world.users.has(ANA)).toBe(true);
		expect(world.tables.profiles.has(ANA)).toBe(true);
	});

	it('finds a station she founded even with her own member row gone', async () => {
		const world = seed();
		world.tables.station_members.delete(memberRowId('S2', ANA));
		await run(world);
		expect(world.tables.stations.has('S2')).toBe(false);
	});

	it('sent again once everything is gone, answers 200 and finds nothing to do', async () => {
		const world = seed();
		await run(world);
		const after = snapshot(world);
		const again = await run(world);
		expect(again.answer).toEqual({ status: 200, body: { deleted: true } });
		expect(snapshot(world)).toEqual(after);
	});

	it('answers 500 unknown when a step fails, logging the cause but never sending it', async () => {
		const { answer, logged } = await run(seed(), { cutAt: 3 });
		expect(answer).toEqual({ status: 500, body: { error: 'unknown' } });
		expect(logged.join('\n')).toMatch(/cut at/);
	});
});

describe('Fn people /account: a run cut short, sent again', () => {
	const clean = seed();
	const cleanRun = run(clean);

	it('makes the account the very last write', async () => {
		const { writes } = await cleanRun;
		expect(writes.filter((w) => w.startsWith('delete user'))).toEqual([`delete user ${ANA}`]);
		expect(writes.at(-1)).toBe(`delete user ${ANA}`);
	});

	it('cut at every write, then sent again, ends exactly where an uncut run does', async () => {
		const { writes } = await cleanRun;
		expect(writes.length).toBeGreaterThan(20);
		const want = snapshot(clean);
		for (let cutAt = 0; cutAt < writes.length; cutAt++) {
			if (writes[cutAt].includes('presence')) continue; // best effort, never a cut
			const world = seed();
			const first = await run(world, { cutAt });
			expect(first.answer.status, `cut at ${writes[cutAt]}`).toBe(500);
			// a cut before the account keeps the account, so the person can send it again
			expect(world.users.has(ANA), `cut at ${writes[cutAt]}`).toBe(true);
			const again = await run(world);
			expect(again.answer.status, `again after ${writes[cutAt]}`).toBe(200);
			expect(snapshot(world), `again after a cut at ${writes[cutAt]}`).toEqual(want);
		}
	});

	it('cut twice in a row, then sent a third time, still finishes', async () => {
		const { writes } = await cleanRun;
		const want = snapshot(clean);
		for (const [a, b] of [
			[5, 5],
			[Math.floor(writes.length / 2), 2],
			[writes.length - 2, 0]
		]) {
			const world = seed();
			await run(world, { cutAt: a });
			await run(world, { cutAt: b });
			const third = await run(world);
			expect(third.answer.status).toBe(200);
			expect(snapshot(world)).toEqual(want);
		}
	});
});

describe('Fn people /account: a run out of time', () => {
	it('stops between writes once BUDGET_MS has passed and answers more, keeping the account', async () => {
		const world = seed();
		const { answer, logged } = await run(world, { msPerCall: 1000 });
		expect(answer).toEqual({ status: 200, body: { more: true } });
		expect(world.users.has(ANA)).toBe(true);
		expect(world.tables.profiles.has(ANA)).toBe(true);
		expect(logged.join('\n')).not.toMatch(/presence/);
	});

	it('leaves time to spare: the budget is well inside the 30 s a waiting run is given', () => {
		expect(BUDGET_MS).toBeLessThanOrEqual(20_000);
	});

	it('sent again while it answers more, ends exactly where an uncut run does', async () => {
		const clean = seed();
		await run(clean);
		const world = seed();
		let rounds = 0;
		for (; rounds < 30; rounds++) {
			const { answer } = await run(world, { msPerCall: 250 });
			expect(answer.status).toBe(200);
			if (answer.body.deleted) break;
			expect(answer.body).toEqual({ more: true });
		}
		expect(rounds).toBeGreaterThan(0);
		expect(rounds).toBeLessThan(30);
		expect(snapshot(world)).toEqual(snapshot(clean));
	});
});
