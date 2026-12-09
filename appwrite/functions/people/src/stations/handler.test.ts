import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { STATION_MAX_MEMBERS, STATIONS_FOUNDED_MAX } from '../shared/limits.ts';
import { isAppwriteId } from '../shared/note.ts';
import {
	BOARD_PAGE,
	PUBLIC_READ,
	handleStations,
	memberRowId,
	readFor,
	type BoardTable,
	type StationsRequest,
	type StationsStore,
	type StoredRow
} from './handler.ts';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR).toISOString();

const ANA = 'user-ana'; // founds
const RIN = 'user-rin'; // a member
const CAI = 'user-cai'; // invited
const DOV = 'user-dov'; // a stranger with a profile
const EVE = 'user-eve'; // no profile

type Write = { op: string; table: string; id: string; data?: object; permissions?: string[] };

const sorted = (xs: readonly string[] | undefined) => [...(xs ?? [])].sort();

// In-memory tables keyed by id as Appwrite keys them: a create under a taken
// id answers null, as the real store does for a 409. Every write is recorded
// so a test sees exactly what the function sent and in what order; `race`
// runs inside a create, as a parallel run would.
function fakeStore(
	seed: {
		stations?: StoredRow[];
		members?: StoredRow[];
		notes?: StoredRow[];
		replies?: StoredRow[];
		links?: StoredRow[];
		photos?: Record<string, string[]>;
		race?: { on: 'createStation' | 'createMember' | 'setStationReads'; run: () => void };
		failOn?: string;
	} = {}
) {
	const profiles = new Set([ANA, RIN, CAI, DOV]);
	const byId = (rows: StoredRow[] = []) => new Map(rows.map((r) => [r.$id, { ...r }]));
	const stations = byId(seed.stations);
	const members = byId(seed.members);
	const board: Record<BoardTable, Map<string, StoredRow>> = {
		notes: byId(seed.notes),
		replies: byId(seed.replies),
		links: byId(seed.links)
	};
	const photos = new Map(Object.entries(seed.photos ?? {}));
	const writes: Write[] = [];
	const row = (id: string, data: object, permissions: string[]): StoredRow => ({
		$id: id,
		$createdAt: NOW.toISOString(),
		$permissions: [...permissions],
		...data
	});
	const copy = (value: StoredRow | undefined) => Promise.resolve(value ? { ...value } : null);
	const fail = (op: string) => {
		if (seed.failOn === op) throw new Error(`${op} broke: database on fire`);
	};
	const byAge = (a: StoredRow, b: StoredRow) =>
		a.$createdAt === b.$createdAt
			? a.$id.localeCompare(b.$id)
			: a.$createdAt.localeCompare(b.$createdAt);

	const store: StationsStore = {
		getProfile: (id) =>
			Promise.resolve(profiles.has(id) ? { $id: id, $createdAt: ago(500), hue: 220 } : null),
		getStation: (id) => copy(stations.get(id)),
		createStation: (id, data, permissions) => {
			writes.push({ op: 'create', table: 'stations', id, data, permissions });
			if (seed.race?.on === 'createStation') seed.race.run();
			if (stations.has(id)) return Promise.resolve(null);
			stations.set(id, row(id, data, permissions));
			return copy(stations.get(id));
		},
		deleteStation: (id) => {
			writes.push({ op: 'delete', table: 'stations', id });
			stations.delete(id);
			return Promise.resolve();
		},
		setStationReads: (id, permissions) => {
			writes.push({ op: 'reads', table: 'stations', id, permissions });
			fail('setStationReads');
			if (seed.race?.on === 'setStationReads') seed.race.run();
			stations.get(id)!.$permissions = [...permissions];
			return Promise.resolve();
		},
		stationsFoundedBy: (userId) =>
			Promise.resolve(
				[...stations.values()]
					.filter((s) => s.founderId === userId)
					.sort(byAge)
					.map((s) => ({ ...s }))
			),
		getMember: (id) => copy(members.get(id)),
		membersOf: (stationId) =>
			Promise.resolve(
				[...members.values()]
					.filter((m) => m.stationId === stationId)
					.sort(byAge)
					.map((m) => ({ ...m }))
			),
		createMember: (id, data, permissions) => {
			writes.push({ op: 'create', table: 'station_members', id, data, permissions });
			if (seed.race?.on === 'createMember') seed.race.run();
			if (members.has(id)) return Promise.resolve(null);
			members.set(id, row(id, data, permissions));
			return copy(members.get(id));
		},
		updateMember: (id, { data, permissions }) => {
			writes.push({ op: 'update', table: 'station_members', id, data, permissions });
			fail('updateMember');
			const there = members.get(id);
			// as Appwrite answers a row deleted meanwhile
			if (!there) return Promise.reject(Object.assign(new Error('row_not_found'), { code: 404 }));
			Object.assign(there, data ?? {});
			if (permissions) there.$permissions = [...permissions];
			return Promise.resolve({ ...there });
		},
		setMemberReads: (id, permissions) => {
			writes.push({ op: 'update', table: 'station_members', id, permissions });
			fail('setMemberReads');
			const there = members.get(id);
			if (there) there.$permissions = [...permissions];
			return Promise.resolve();
		},
		deleteMember: (id) => {
			writes.push({ op: 'delete', table: 'station_members', id });
			members.delete(id);
			return Promise.resolve();
		},
		boardPage: (table, column, values, after) => {
			const all = [...board[table].values()]
				.filter((r) => values.includes(r[column] as string))
				.sort((a, b) => a.$id.localeCompare(b.$id));
			const start = after === null ? 0 : all.findIndex((r) => r.$id === after) + 1;
			return Promise.resolve(all.slice(start, start + BOARD_PAGE).map((r) => ({ ...r })));
		},
		setBoardReads: (table, id, permissions) => {
			writes.push({ op: 'reads', table, id, permissions });
			fail(`setBoardReads:${table}`);
			board[table].get(id)!.$permissions = [...permissions];
			return Promise.resolve();
		},
		setPhotoReads: (id, permissions) => {
			writes.push({ op: 'reads', table: 'photos', id, permissions });
			photos.set(id, [...permissions]);
			return Promise.resolve();
		}
	};
	return { store, stations, members, board, photos, writes, seed };
}

function call(body: object | string, store: StationsStore, req: Partial<StationsRequest> = {}) {
	const logged: string[] = [];
	const answer = handleStations(
		{
			method: 'POST',
			userId: ANA,
			bodyText: typeof body === 'string' ? body : JSON.stringify(body),
			...req
		},
		{ store, now: () => NOW, logError: (m) => logged.push(m) }
	);
	return Object.assign(answer, { logged });
}

const found = {
	action: 'found',
	stationId: 'draft-st',
	name: '  Old   Harbour ',
	place: 'star:91262',
	model: 'rotor-nexus',
	visibility: 'public'
};

const station = (id: string, visibility: 'public' | 'private', founderId = ANA): StoredRow => ({
	$id: id,
	$createdAt: ago(100),
	$permissions: visibility === 'public' ? [PUBLIC_READ] : [readFor(founderId)],
	name: 'Harbour',
	place: 'star:91262',
	model: 'rotor-nexus',
	hue: 220,
	visibility,
	founderId
});
const member = (stationId: string, userId: string, role: string, permissions: string[] = []) => ({
	$id: memberRowId(stationId, userId),
	$createdAt: ago(role === 'founder' ? 100 : 50),
	$permissions: permissions,
	stationId,
	userId,
	role,
	joinedAt: role === 'invited' ? null : ago(50)
});

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

describe('member row ids', () => {
	it('are fixed by station and person: m and the SHA-256 of both', () => {
		expect(memberRowId('st-1', ANA)).toBe(`m${sha(`st-1|${ANA}`).slice(0, 35)}`);
		expect(memberRowId('st-1', ANA)).not.toBe(memberRowId('st-1', RIN));
		expect(memberRowId('st-1', ANA)).toHaveLength(36);
		expect(isAppwriteId(memberRowId('st-1', ANA))).toBe(true);
	});
});

describe('Fn people /stations: every action', () => {
	it('takes only POST, and refuses a guest', async () => {
		const { store } = fakeStore();
		expect(await call(found, store, { method: 'GET' })).toEqual({
			status: 405,
			body: { error: 'method' }
		});
		expect(await call(found, store, { userId: '' })).toEqual({
			status: 401,
			body: { error: 'not-signed-in' }
		});
	});

	it('refuses a body that is not JSON, or an action it does not know', async () => {
		const { store, writes } = fakeStore();
		for (const body of ['not json', { action: 'close' }, { action: 'toString' }])
			expect(await call(body, store)).toEqual({
				status: 400,
				body: { error: 'invalid', problems: { action: 'action' } }
			});
		expect(writes).toEqual([]);
	});

	it('answers 500 unknown for anything else, logging the cause but never sending it', async () => {
		const { store } = fakeStore({
			stations: [station('st-1', 'private')],
			members: [member('st-1', ANA, 'founder'), member('st-1', CAI, 'invited')],
			failOn: 'updateMember'
		});
		const answer = call({ action: 'accept', stationId: 'st-1' }, store, { userId: CAI });
		expect(await answer).toEqual({ status: 500, body: { error: 'unknown' } });
		expect(answer.logged.join('\n')).toMatch(/database on fire/);
	});
});

describe('Fn people /stations: found', () => {
	it('writes the founder’s row, then the station in the founder’s hue, under the app’s id', async () => {
		const { store, writes } = fakeStore();
		const answer = await call(found, store);
		expect(answer.status).toBe(200);
		expect(writes).toEqual([
			{
				op: 'create',
				table: 'station_members',
				id: memberRowId('draft-st', ANA),
				data: { stationId: 'draft-st', userId: ANA, role: 'founder', joinedAt: NOW.toISOString() },
				permissions: [readFor(ANA)]
			},
			{
				op: 'create',
				table: 'stations',
				id: 'draft-st',
				data: {
					name: 'Old Harbour',
					place: 'star:91262',
					model: 'rotor-nexus',
					hue: 220,
					visibility: 'public',
					founderId: ANA
				},
				permissions: [PUBLIC_READ]
			}
		]);
		expect(answer.body).toMatchObject({
			station: { $id: 'draft-st', founderId: ANA },
			member: { role: 'founder', userId: ANA }
		});
	});

	it('gives a private station a read for its founder only', async () => {
		const { store, stations } = fakeStore();
		expect((await call({ ...found, visibility: 'private' }, store)).status).toBe(200);
		expect(stations.get('draft-st')?.$permissions).toEqual([readFor(ANA)]);
	});

	it('takes the founder from the caller only, whatever the body claims', async () => {
		const { store, stations } = fakeStore();
		await call({ ...found, founderId: RIN, hue: 10 }, store);
		expect(stations.get('draft-st')).toMatchObject({ founderId: ANA, hue: 220 });
	});

	it.each([
		[{ stationId: '_bad' }, { stationId: 'station' }],
		[{ name: ' ' }, { name: 'name-empty' }],
		[{ name: 'a'.repeat(41) }, { name: 'name-too-long' }],
		[{ model: 'kestrel' }, { model: 'model' }],
		[{ visibility: 'secret' }, { visibility: 'visibility' }],
		[{ place: 'st:other' }, { place: 'place' }],
		[{ place: 'moon:1' }, { place: 'place' }],
		[{ place: 7 }, { place: 'place' }]
	])('refuses %j, naming the problem and writing nothing', async (change, problems) => {
		const { store, writes } = fakeStore();
		expect(await call({ ...found, ...change }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems }
		});
		expect(writes).toEqual([]);
	});

	it.each(['gal:mw', 'gal:12', 'star:gl406', 'gen:s1.4.-2.7.3', 'gen:g1.0.-3.2'])(
		'founds a station at the sky place %s',
		async (place) => {
			const { store } = fakeStore();
			expect((await call({ ...found, place }, store)).status).toBe(200);
		}
	);

	it('refuses someone with no profile yet (403): a station takes its founder’s hue', async () => {
		const { store, writes } = fakeStore();
		expect(await call(found, store, { userId: EVE })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(writes).toEqual([]);
	});

	it(`refuses a station past ${STATIONS_FOUNDED_MAX} founded (429), writing nothing`, async () => {
		const mine = Array.from({ length: STATIONS_FOUNDED_MAX }, (_, i) => station(`s${i}`, 'public'));
		const { store, writes } = fakeStore({ stations: mine });
		expect(await call(found, store)).toEqual({ status: 429, body: { error: 'too-many' } });
		expect(writes).toEqual([]);
	});

	it('hands back the station when the same draft is sent again, writing nothing new', async () => {
		const { store, writes } = fakeStore();
		const first = await call(found, store);
		writes.length = 0;
		const again = await call(found, store);
		expect(again).toEqual(first);
		expect(writes).toEqual([]);
	});

	it('finishes a draft whose founder row is missing (a run cut short)', async () => {
		const { store, members } = fakeStore({ stations: [station('draft-st', 'public')] });
		const answer = await call(found, store);
		expect(answer.status).toBe(200);
		expect(members.get(memberRowId('draft-st', ANA))).toMatchObject({ role: 'founder' });
	});

	it('refuses the id of someone else’s station (403), and leaves it as it is', async () => {
		const { store, writes, stations } = fakeStore({
			stations: [station('draft-st', 'public', RIN)]
		});
		expect(await call(found, store)).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(writes).toEqual([]);
		expect(stations.get('draft-st')?.founderId).toBe(RIN);
	});

	it('takes the station back when parallel runs took the founder past the limit', async () => {
		const mine = Array.from({ length: STATIONS_FOUNDED_MAX - 1 }, (_, i) =>
			station(`s${i}`, 'public')
		);
		const fake = fakeStore({
			stations: mine,
			race: {
				on: 'createStation',
				run: () =>
					fake.stations.set('aaa-parallel', {
						...station('aaa-parallel', 'public'),
						$createdAt: ago(0.1)
					})
			}
		});
		expect(await call(found, fake.store)).toEqual({ status: 429, body: { error: 'too-many' } });
		expect(fake.stations.has('draft-st')).toBe(false);
		expect(fake.members.has(memberRowId('draft-st', ANA))).toBe(false);
	});
});

describe('Fn people /stations: invite', () => {
	const invite = (userId: string, stationId = 'st-1') => ({ action: 'invite', stationId, userId });
	const pub = () =>
		fakeStore({
			stations: [station('st-1', 'public')],
			members: [member('st-1', ANA, 'founder', [readFor(ANA)])]
		});

	it('writes an invited row with no joinedAt, read by the people in and the invitee', async () => {
		const { store, writes } = pub();
		const answer = await call(invite(DOV), store);
		expect(answer.status).toBe(200);
		expect(answer.body.member).toMatchObject({ userId: DOV, role: 'invited', joinedAt: null });
		expect(writes).toEqual([
			{
				op: 'create',
				table: 'station_members',
				id: memberRowId('st-1', DOV),
				data: { stationId: 'st-1', userId: DOV, role: 'invited', joinedAt: null },
				permissions: [readFor(ANA), readFor(DOV)]
			}
		]);
	});

	it('at a private station lets the invitee read the station and every row, and the others theirs', async () => {
		const { store, stations, members } = fakeStore({
			stations: [station('st-1', 'private')],
			members: [member('st-1', ANA, 'founder', [readFor(ANA)])]
		});
		expect((await call(invite(DOV), store)).status).toBe(200);
		const everyone = sorted([readFor(ANA), readFor(DOV)]);
		expect(sorted(stations.get('st-1')?.$permissions as string[])).toEqual(everyone);
		for (const m of members.values()) expect(sorted(m.$permissions as string[])).toEqual(everyone);
	});

	it('is the founder’s alone (403)', async () => {
		const { store, writes } = fakeStore({
			stations: [station('st-1', 'public')],
			members: [member('st-1', ANA, 'founder'), member('st-1', RIN, 'member')]
		});
		expect(await call(invite(DOV), store, { userId: RIN })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(writes).toEqual([]);
	});

	it('answers 404 for a station or a person who is not there', async () => {
		const { store, writes } = pub();
		for (const body of [invite(DOV, 'gone'), invite(EVE)])
			expect(await call(body, store)).toEqual({ status: 404, body: { error: 'not-found' } });
		expect(writes).toEqual([]);
	});

	it('refuses bad ids, naming them', async () => {
		const { store } = pub();
		expect(await call({ action: 'invite', stationId: '', userId: '_x' }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { stationId: 'station', userId: 'user' } }
		});
	});

	it('answers 409 already-in for someone in the station, the founder too', async () => {
		const { store } = fakeStore({
			stations: [station('st-1', 'public')],
			members: [member('st-1', ANA, 'founder'), member('st-1', RIN, 'member')]
		});
		for (const who of [RIN, ANA])
			expect(await call(invite(who), store)).toEqual({
				status: 409,
				body: { error: 'already-in' }
			});
	});

	it('hands back the row it wrote even when a read of it comes back empty (a race)', async () => {
		const { store } = pub();
		const racing = { ...store, getMember: () => Promise.resolve(null) };
		const answer = await call(invite(DOV), racing);
		expect(answer.status).toBe(200);
		expect(answer.body.member).toMatchObject({ userId: DOV, role: 'invited' });
	});

	it('hands back an invitation sent again, writing no second row', async () => {
		const { store, members } = pub();
		await call(invite(DOV), store);
		const again = await call(invite(DOV), store);
		expect(again.status).toBe(200);
		expect([...members.values()].filter((m) => m.userId === DOV)).toHaveLength(1);
	});

	it(`refuses the person past ${STATION_MAX_MEMBERS}, invited ones counted (429)`, async () => {
		const people = Array.from({ length: STATION_MAX_MEMBERS - 1 }, (_, i) =>
			member('st-1', `user-${i}`, i % 2 ? 'member' : 'invited')
		);
		const { store, writes } = fakeStore({
			stations: [station('st-1', 'public')],
			members: [member('st-1', ANA, 'founder'), ...people]
		});
		expect(await call(invite(DOV), store)).toEqual({ status: 429, body: { error: 'too-many' } });
		expect(writes).toEqual([]);
	});

	it('takes the invitation back when parallel invites passed the limit', async () => {
		const people = Array.from({ length: STATION_MAX_MEMBERS - 2 }, (_, i) =>
			member('st-1', `user-${i}`, 'member')
		);
		const fake = fakeStore({
			stations: [station('st-1', 'public')],
			members: [member('st-1', ANA, 'founder'), ...people],
			race: {
				on: 'createMember',
				run: () => {
					const other = { ...member('st-1', 'user-x', 'invited'), $createdAt: ago(0.1) };
					fake.members.set(other.$id, other);
				}
			}
		});
		expect(await call(invite(DOV), fake.store)).toEqual({
			status: 429,
			body: { error: 'too-many' }
		});
		expect(fake.members.has(memberRowId('st-1', DOV))).toBe(false);
	});
});

describe('Fn people /stations: accept, decline and leave', () => {
	/** A private station: ana founds, rin is in, cai is invited; notes, replies, links and a photo on its board. */
	function privateStation(extraNotes = 0) {
		const memberReads = [readFor(ANA), readFor(RIN)];
		const notes = [
			{
				$id: 'n-1',
				$createdAt: ago(5),
				$permissions: memberReads,
				place: 'st:st-1',
				photoId: 'pic-1'
			},
			{
				$id: 'n-2',
				$createdAt: ago(4),
				$permissions: memberReads,
				place: 'st:st-1',
				photoId: null
			},
			{
				$id: 'n-else',
				$createdAt: ago(4),
				$permissions: [PUBLIC_READ],
				place: 'star:0',
				photoId: null
			},
			...Array.from({ length: extraNotes }, (_, i) => ({
				$id: `n-x${String(i).padStart(4, '0')}`,
				$createdAt: ago(3),
				$permissions: memberReads,
				place: 'st:st-1',
				photoId: null
			}))
		];
		return fakeStore({
			stations: [{ ...station('st-1', 'private'), $permissions: [...memberReads, readFor(CAI)] }],
			members: [
				member('st-1', ANA, 'founder', [...memberReads, readFor(CAI)]),
				member('st-1', RIN, 'member', [...memberReads, readFor(CAI)]),
				member('st-1', CAI, 'invited', [...memberReads, readFor(CAI)])
			],
			notes,
			replies: [{ $id: 'r-1', $createdAt: ago(2), $permissions: memberReads, noteId: 'n-2' }],
			links: [{ $id: 'l-1', $createdAt: ago(2), $permissions: memberReads, fromNoteId: 'n-1' }],
			photos: { 'pic-1': memberReads }
		});
	}

	it('accept makes the invitee a member first, then gives them every read at a private station', async () => {
		const { store, writes, board, photos, stations, members } = privateStation();
		const answer = await call({ action: 'accept', stationId: 'st-1' }, store, { userId: CAI });
		expect(answer.status).toBe(200);
		expect(answer.body.member).toMatchObject({ role: 'member', joinedAt: NOW.toISOString() });
		expect(writes[0]).toMatchObject({
			op: 'update',
			table: 'station_members',
			id: memberRowId('st-1', CAI),
			data: { role: 'member', joinedAt: NOW.toISOString() }
		});
		const all = sorted([readFor(ANA), readFor(RIN), readFor(CAI)]);
		expect(sorted(stations.get('st-1')?.$permissions as string[])).toEqual(all);
		for (const m of members.values()) expect(sorted(m.$permissions as string[])).toEqual(all);
		for (const id of ['n-1', 'n-2'])
			expect(sorted(board.notes.get(id)?.$permissions as string[])).toEqual(all);
		expect(sorted(board.replies.get('r-1')?.$permissions as string[])).toEqual(all);
		expect(sorted(board.links.get('l-1')?.$permissions as string[])).toEqual(all);
		expect(sorted(photos.get('pic-1'))).toEqual(all);
		expect(board.notes.get('n-else')?.$permissions).toEqual([PUBLIC_READ]);
	});

	it(`pages through a board of more than ${BOARD_PAGE} notes`, async () => {
		const { store, board } = privateStation(BOARD_PAGE * 2 + 3);
		expect(
			(await call({ action: 'accept', stationId: 'st-1' }, store, { userId: CAI })).status
		).toBe(200);
		const atStation = [...board.notes.values()].filter((n) => n.place === 'st:st-1');
		expect(atStation).toHaveLength(BOARD_PAGE * 2 + 5);
		for (const n of atStation) expect(n.$permissions as string[]).toContain(readFor(CAI));
	});

	it('accept sent again finishes the reads a run cut short left out', async () => {
		const { store, board } = privateStation();
		await call({ action: 'accept', stationId: 'st-1' }, store, { userId: CAI });
		board.notes.get('n-2')!.$permissions = [readFor(ANA), readFor(RIN)];
		expect(
			(await call({ action: 'accept', stationId: 'st-1' }, store, { userId: CAI })).status
		).toBe(200);
		expect(board.notes.get('n-2')?.$permissions).toContain(readFor(CAI));
	});

	it('at a public station accept changes only the member rows, and rewrites none already right', async () => {
		const { store, writes } = fakeStore({
			stations: [station('st-1', 'public')],
			members: [
				member('st-1', ANA, 'founder', [readFor(ANA)]),
				member('st-1', CAI, 'invited', [readFor(ANA), readFor(CAI)])
			],
			notes: [{ $id: 'n-1', $createdAt: ago(1), $permissions: [PUBLIC_READ], place: 'st:st-1' }]
		});
		expect(
			(await call({ action: 'accept', stationId: 'st-1' }, store, { userId: CAI })).status
		).toBe(200);
		expect(writes.map((w) => `${w.op} ${w.table} ${w.id}`)).toEqual([
			`update station_members ${memberRowId('st-1', CAI)}`,
			`update station_members ${memberRowId('st-1', ANA)}`
		]);
		expect(sorted(writes[1].permissions)).toEqual(sorted([readFor(ANA), readFor(CAI)]));
	});

	it('accept answers 404 with no invitation, 409 for the founder', async () => {
		const { store } = privateStation();
		expect(await call({ action: 'accept', stationId: 'st-1' }, store, { userId: DOV })).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
		expect(await call({ action: 'accept', stationId: 'st-1' }, store)).toEqual({
			status: 409,
			body: { error: 'already-in' }
		});
	});

	it('decline takes the reads first and the row last; the station is no longer theirs to read', async () => {
		const { store, writes, stations, members } = privateStation();
		const answer = await call({ action: 'decline', stationId: 'st-1' }, store, { userId: CAI });
		expect(answer).toEqual({ status: 200, body: { stationId: 'st-1' } });
		// The station's reads without them first, their row after.
		const deleted = writes.findIndex((w) => w.op === 'delete' && w.id === memberRowId('st-1', CAI));
		const stationReads = writes.findIndex((w) => w.op === 'reads' && w.table === 'stations');
		expect(stationReads).toBeGreaterThanOrEqual(0);
		expect(deleted).toBeGreaterThan(stationReads);
		expect(writes.slice(deleted + 1).some((w) => w.permissions?.includes(readFor(CAI)))).toBe(
			false
		);
		const two = sorted([readFor(ANA), readFor(RIN)]);
		expect(sorted(stations.get('st-1')?.$permissions as string[])).toEqual(two);
		for (const m of members.values()) expect(sorted(m.$permissions as string[])).toEqual(two);
		expect(writes.some((w) => w.table === 'notes')).toBe(false);
	});

	it('decline is for invitations only: a member is refused (403), a stranger 404', async () => {
		const { store } = privateStation();
		expect(await call({ action: 'decline', stationId: 'st-1' }, store, { userId: RIN })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(await call({ action: 'decline', stationId: 'st-1' }, store, { userId: DOV })).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
	});

	it('leave takes every read from the leaver first, then deletes their row', async () => {
		const { store, writes, board, photos, stations, members } = privateStation();
		const answer = await call({ action: 'leave', stationId: 'st-1' }, store, { userId: RIN });
		expect(answer).toEqual({ status: 200, body: { stationId: 'st-1' } });
		// The station's reads without them first, their row after.
		const deleted = writes.findIndex((w) => w.op === 'delete' && w.id === memberRowId('st-1', RIN));
		const stationReads = writes.findIndex((w) => w.op === 'reads' && w.table === 'stations');
		expect(stationReads).toBeGreaterThanOrEqual(0);
		expect(deleted).toBeGreaterThan(stationReads);
		expect(writes.slice(deleted + 1).some((w) => w.permissions?.includes(readFor(RIN)))).toBe(
			false
		);
		expect(members.has(memberRowId('st-1', RIN))).toBe(false);
		for (const rows of [board.notes, board.replies, board.links])
			for (const r of rows.values()) expect(r.$permissions as string[]).not.toContain(readFor(RIN));
		expect(photos.get('pic-1')).toEqual([readFor(ANA)]);
		expect(sorted(stations.get('st-1')?.$permissions as string[])).toEqual(
			sorted([readFor(ANA), readFor(CAI)])
		);
	});

	it('a leave cut short keeps the leaver’s row, so sending it again finishes', async () => {
		const fake = privateStation();
		const broken = { ...fake.store, setStationReads: () => Promise.reject(new Error('cut')) };
		expect(
			(await call({ action: 'leave', stationId: 'st-1' }, broken, { userId: RIN })).status
		).toBe(500);
		expect(fake.members.has(memberRowId('st-1', RIN))).toBe(true);
		expect(
			(await call({ action: 'leave', stationId: 'st-1' }, fake.store, { userId: RIN })).status
		).toBe(200);
		expect(fake.members.has(memberRowId('st-1', RIN))).toBe(false);
	});

	it('the founder cannot leave (403 founder-stays); an invited person declines instead (403)', async () => {
		const { store, writes } = privateStation();
		expect(await call({ action: 'leave', stationId: 'st-1' }, store)).toEqual({
			status: 403,
			body: { error: 'founder-stays' }
		});
		expect(await call({ action: 'leave', stationId: 'st-1' }, store, { userId: CAI })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(writes).toEqual([]);
	});

	// A hand-over cut short (Fn people /account, D-044) names the new founder in
	// founderId before their row says founder: they are the founder already.
	it('whoever founderId names is the founder, whatever their row says: they invite and cannot leave', async () => {
		const fake = privateStation();
		fake.stations.get('st-1')!.founderId = RIN;
		expect(await call({ action: 'leave', stationId: 'st-1' }, fake.store, { userId: RIN })).toEqual(
			{ status: 403, body: { error: 'founder-stays' } }
		);
		expect(fake.members.has(memberRowId('st-1', RIN))).toBe(true);
		const invited = await call({ action: 'invite', stationId: 'st-1', userId: DOV }, fake.store, {
			userId: RIN
		});
		expect(invited.status).toBe(200);
		expect(fake.members.get(memberRowId('st-1', DOV))?.role).toBe('invited');
	});

	/** Every read left anywhere at st-1: the station, its rows, its board and the photo. */
	function allReads(fake: ReturnType<typeof fakeStore>): string[] {
		return [
			...(fake.stations.get('st-1')?.$permissions ?? []),
			...[...fake.members.values()].flatMap((m) => m.$permissions ?? []),
			...[fake.board.notes, fake.board.replies, fake.board.links].flatMap((rows) =>
				[...rows.values()].filter((r) => r.$id !== 'n-else').flatMap((r) => r.$permissions ?? [])
			),
			...(fake.photos.get('pic-1') ?? [])
		];
	}

	/** privateStation with dov a member too, and every read already including dov. */
	function withDov() {
		const fake = privateStation();
		const dov = member('st-1', DOV, 'member');
		fake.members.set(dov.$id, dov);
		const add = (r: StoredRow) =>
			(r.$permissions = sorted([...(r.$permissions ?? []), readFor(DOV)]));
		add(fake.stations.get('st-1')!);
		for (const m of fake.members.values())
			m.$permissions = sorted([readFor(ANA), readFor(RIN), readFor(CAI), readFor(DOV)]);
		for (const rows of [fake.board.notes, fake.board.replies, fake.board.links])
			for (const r of rows.values()) if (r.$id !== 'n-else') add(r);
		fake.photos.set('pic-1', sorted([readFor(ANA), readFor(RIN), readFor(DOV)]));
		return fake;
	}

	it('two leaves at once end with neither leaver reading anything at the station', async () => {
		const fake = withDov();
		const [a, b] = await Promise.all([
			call({ action: 'leave', stationId: 'st-1' }, fake.store, { userId: RIN }),
			call({ action: 'leave', stationId: 'st-1' }, fake.store, { userId: DOV })
		]);
		expect([a.status, b.status]).toEqual([200, 200]);
		const left = allReads(fake);
		expect(left).not.toContain(readFor(RIN));
		expect(left).not.toContain(readFor(DOV));
		expect(fake.board.notes.get('n-1')?.$permissions).toEqual([readFor(ANA)]);
	});

	// Fails if a member row deleted by someone else's leave, while this leave rewrites
	// the station's reads, makes this leave fail (seen live on develop as a 500).
	it('a leave carries on when another member row goes while it rewrites', async () => {
		const fake = withDov();
		const dovRow = memberRowId('st-1', DOV);
		let once = true;
		fake.seed.race = {
			on: 'setStationReads',
			run: () => {
				if (once) fake.members.delete(dovRow);
				once = false;
			}
		};
		const answer = await call({ action: 'leave', stationId: 'st-1' }, fake.store, { userId: RIN });
		expect(answer.status).toBe(200);
		expect(allReads(fake)).not.toContain(readFor(RIN));
	});

	it('a leave and a decline at once end with neither reading anything at the station', async () => {
		const fake = privateStation();
		await Promise.all([
			call({ action: 'leave', stationId: 'st-1' }, fake.store, { userId: RIN }),
			call({ action: 'decline', stationId: 'st-1' }, fake.store, { userId: CAI })
		]);
		const left = allReads(fake);
		expect(left).not.toContain(readFor(RIN));
		expect(left).not.toContain(readFor(CAI));
	});

	it('an invite during a leave ends with the leaver reading nothing and the invitee the station', async () => {
		const fake = privateStation();
		await Promise.all([
			call({ action: 'leave', stationId: 'st-1' }, fake.store, { userId: RIN }),
			call({ action: 'invite', stationId: 'st-1', userId: DOV }, fake.store)
		]);
		expect(allReads(fake)).not.toContain(readFor(RIN));
		expect(fake.stations.get('st-1')?.$permissions).toContain(readFor(DOV));
	});

	it('a leave whose row is already gone puts the reads right, then answers 404', async () => {
		const fake = privateStation();
		fake.members.delete(memberRowId('st-1', RIN));
		expect(await call({ action: 'leave', stationId: 'st-1' }, fake.store, { userId: RIN })).toEqual(
			{ status: 404, body: { error: 'not-found' } }
		);
		expect(allReads(fake)).not.toContain(readFor(RIN));
		expect(await call({ action: 'leave', stationId: 'st-x' }, fake.store, { userId: DOV })).toEqual(
			{ status: 404, body: { error: 'not-found' } }
		);
	});
});
