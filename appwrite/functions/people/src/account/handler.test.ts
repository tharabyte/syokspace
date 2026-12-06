import { describe, expect, it } from 'vitest';
import { memberRowId, PUBLIC_READ, readFor, type StationsStore } from '../stations/handler.ts';
import {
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
	watches: Map<string, string>;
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

/**
 * A small world around Ana, who deletes her account:
 * - her note n1 (photo p1) with Rin's reply r1, her link l1 from it, Rin's link l2 to it;
 *   Rin's note n2 with Ana's reply r2; a link l3 Ana left from a note never written;
 * - reports rep1 (Ana's) and rep2 (Rin's); watches w1, w2 (Ana's) and w3 (Rin's);
 * - letters: L1 Ana to Rin, not opened (photo lp1); L2 Ana to Rin, opened (photo lp2);
 *   L3 Rin to Ana (photo lp3); L4 Rin to Cai;
 * - S1, private, Ana's, with Rin (joined first), Cai and Dov invited; its board n3 (photo p3) and r3;
 * - S2, public, Ana's, nobody else in but Dov invited; its board n4 (photo p4), r4, l4;
 * - S3, private, Rin's, with Ana and Cai; S4, public, Rin's, Ana invited.
 */
function seed(): World {
	const t = (rows: StoredRow[]) => new Map(rows.map((x) => [x.$id, x]));
	const s1 = [ANA, RIN, CAI];
	return {
		tables: {
			profiles: t([ANA, RIN, CAI, DOV].map((id) => r(id, { handle: id.slice(5), hue: 220 }))),
			notes: t([
				r('n1', { authorId: ANA, place: 'star:1', photoId: 'p1' }, [PUBLIC_READ]),
				r('n2', { authorId: RIN, place: 'star:1', photoId: null }, [PUBLIC_READ]),
				r('n3', { authorId: RIN, place: 'st:S1', photoId: 'p3' }, reads(...s1)),
				r('n4', { authorId: RIN, place: 'st:S2', photoId: 'p4' }, [PUBLIC_READ])
			]),
			replies: t([
				r('r1', { noteId: 'n1', authorId: RIN }, [PUBLIC_READ]),
				r('r2', { noteId: 'n2', authorId: ANA }, [PUBLIC_READ]),
				r('r3', { noteId: 'n3', authorId: CAI }, reads(...s1)),
				r('r4', { noteId: 'n4', authorId: RIN }, [PUBLIC_READ])
			]),
			links: t([
				r('l1', { fromNoteId: 'n1', toNoteId: null, toPlace: 'star:2', authorId: ANA }),
				r('l2', { fromNoteId: 'n2', toNoteId: 'n1', toPlace: null, authorId: RIN }),
				r('l3', { fromNoteId: 'never', toNoteId: null, toPlace: 'star:3', authorId: ANA }),
				r('l4', { fromNoteId: 'n4', toNoteId: null, toPlace: 'star:4', authorId: RIN })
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
				station('S1', 'private', ANA, reads(ANA, RIN, CAI, DOV)),
				station('S2', 'public', ANA, [PUBLIC_READ]),
				station('S3', 'private', RIN, reads(RIN, ANA, CAI)),
				station('S4', 'public', RIN, [PUBLIC_READ])
			]),
			station_members: t([
				mem('S1', ANA, 'founder', 100, reads(ANA, RIN, CAI, DOV)),
				mem('S1', RIN, 'member', 50, reads(ANA, RIN, CAI, DOV)),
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
		watches: new Map([
			['w1', ANA],
			['w2', ANA],
			['w3', RIN]
		]),
		presences: new Set([ANA, RIN]),
		users: new Set([ANA, RIN, CAI, DOV])
	};
}

/** As a store answers: never at once, a throw becoming a rejection. */
const later = <T>(f: () => T): Promise<T> => Promise.resolve().then(f);

const gone = () => Object.assign(new Error('row_not_found'), { code: 404 });

/**
 * Fake stores over one world. Every write is counted and named in `writes`;
 * with `cutAt`, the write with that number throws instead, as a run cut short.
 */
function fakes(world: World, options: { cutAt?: number; presenceFails?: boolean } = {}) {
	const writes: string[] = [];
	const write = (name: string) => {
		if (writes.length === options.cutAt) throw new Error(`cut at ${name}`);
		writes.push(name);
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
		setReads: (table, id, permissions) =>
			later(() => {
				write(`reads ${table} ${id}`);
				const there = tables[table].get(id);
				if (there) there.$permissions = [...permissions];
			}),
		setFounder: (stationId, userId) =>
			later(() => {
				write(`founder ${stationId} ${userId}`);
				const there = tables.stations.get(stationId);
				if (!there) throw gone();
				there.founderId = userId;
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
		callerWatches: () =>
			later(() =>
				[...world.watches.entries()]
					.filter(([, owner]) => owner === ANA)
					.map(([id]) => r(id, { place: 'star:1' }))
			),
		deleteWatch: (id) =>
			later(() => {
				write(`delete watch ${id}`);
				world.watches.delete(id);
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
	options: { cutAt?: number; presenceFails?: boolean; req?: Partial<AccountRequest> } = {}
) {
	const { account, stations, writes } = fakes(world, options);
	const logged: string[] = [];
	const answer = await handleAccount(request(options.req), {
		store: account,
		stations,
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
			watches: ids(world.watches),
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

	it('removes her notes with every reply and link on them and their photos, her replies and links', async () => {
		const world = seed();
		await run(world);
		expect(ids(world.tables.notes)).toEqual(['n2', 'n3']); // both Rin's; n4 went with S2
		expect(ids(world.tables.replies)).toEqual(['r3']);
		expect(ids(world.tables.links)).toEqual([]);
		expect(world.photos.has('p1')).toBe(false);
		expect(world.photos.has('other')).toBe(true);
	});

	it('removes the reports she made and keeps the ones others made', async () => {
		const world = seed();
		await run(world);
		expect(ids(world.tables.reports)).toEqual(['rep2']);
	});

	it('removes her watches (read as her) and her presence, and nobody else’s', async () => {
		const world = seed();
		await run(world);
		expect(ids(world.watches)).toEqual(['w3']);
		expect([...world.presences]).toEqual([RIN]);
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
		expect(world.tables.letters.get('L2')).toMatchObject({ fromId: ANA, toId: RIN });
		expect(world.tables.letters.get('L2')!.$permissions).toEqual(reads(RIN));
		expect(world.tables.letter_bodies.get('L2')!.$permissions).toEqual(reads(RIN));
		expect(world.photos.get('lp2')).toEqual(reads(RIN));
	});

	it('hands a station others are in to the member who joined it earliest, reads rewritten without her', async () => {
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

	it('never hands a station to an invited person: one only she is in is closed with its board', async () => {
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

	it('hands a station to a member a cut run already made founder, before an earlier joiner', async () => {
		const world = seed();
		world.tables.station_members.get(memberRowId('S1', CAI))!.role = 'founder';
		await run(world);
		expect(world.tables.stations.get('S1')!.founderId).toBe(CAI);
		expect(world.tables.station_members.get(memberRowId('S1', RIN))!.role).toBe('member');
	});

	it('takes the earliest joiner by joinedAt, not by when their invitation was made', async () => {
		const world = seed();
		// Cai was invited first but joined after Rin
		world.tables.station_members.get(memberRowId('S1', CAI))!.$createdAt = ago(300);
		await run(world);
		expect(world.tables.stations.get('S1')!.founderId).toBe(RIN);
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
