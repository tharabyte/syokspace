import { AppwriteException, Channel, ExecutionMethod, Query } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STATION_MAX_MEMBERS } from '../limits.ts';
import { isAppwriteId } from '../note.ts';
import { DataError } from './errors.ts';
import { DATABASE_ID, FUNCTIONS, TABLES } from './ids.ts';
import type { StationMemberRow, StationRow } from './types.ts';

// The one Appwrite client (./client.ts) is replaced by recording fakes, so
// these tests see exactly which calls stations.ts makes and never reach Appwrite.
const fake = vi.hoisted(() => ({
	listRows: vi.fn(),
	getRow: vi.fn(),
	createExecution: vi.fn(),
	subscribe: vi.fn()
}));
vi.mock('./client.ts', () => ({
	tablesDB: { listRows: fake.listRows, getRow: fake.getRow },
	functions: { createExecution: fake.createExecution },
	realtime: { subscribe: fake.subscribe }
}));

const {
	MEMBERS_READ,
	MEMBERSHIPS_READ,
	STATIONS_READ,
	acceptInvite,
	declineInvite,
	foundStation,
	getStation,
	handOver,
	inviteToStation,
	leaveStation,
	listMembers,
	listVisibleStations,
	myMemberships,
	newStationId,
	watchStations
} = await import('./stations.ts');

const STATIONS = { databaseId: DATABASE_ID, tableId: TABLES.stations };
const MEMBERS = { databaseId: DATABASE_ID, tableId: TABLES.stationMembers };

const stationRow = (id: string) =>
	({ $id: id, name: 'Harbour', place: 'star:0', visibility: 'public' }) as unknown as StationRow;
const memberRow = (id: string, role = 'member') =>
	({ $id: id, stationId: 'st-1', userId: 'user-rin', role }) as unknown as StationMemberRow;

const ran = (status: number, body: unknown) => ({
	status: 'completed',
	responseStatusCode: status,
	responseBody: JSON.stringify(body)
});

async function refusal(call: Promise<unknown>): Promise<DataError> {
	try {
		await call;
	} catch (e) {
		if (e instanceof DataError) return e;
		throw e;
	}
	throw new Error('expected a DataError');
}

/** What the last run of Fn people at /stations was sent. */
function sent(): unknown {
	const params = fake.createExecution.mock.calls.at(-1)?.[0] as {
		functionId: string;
		xpath: string;
		method: string;
		async: boolean;
		body: string;
	};
	expect([params.functionId, params.xpath, params.method, params.async]).toEqual([
		FUNCTIONS.people,
		'/stations',
		ExecutionMethod.POST,
		false
	]);
	return JSON.parse(params.body);
}

beforeEach(() => {
	vi.resetAllMocks();
	fake.listRows.mockResolvedValue({ total: 0, rows: [] });
});

describe('reading stations', () => {
	it(`lists every station you may read, newest first, up to ${500}`, async () => {
		fake.listRows.mockResolvedValue({ total: 2, rows: [stationRow('b'), stationRow('a')] });
		expect((await listVisibleStations()).map((s) => s.$id)).toEqual(['b', 'a']);
		expect(STATIONS_READ).toBe(500);
		expect(fake.listRows).toHaveBeenCalledWith({
			...STATIONS,
			queries: [Query.orderDesc('$createdAt'), Query.limit(STATIONS_READ)]
		});
	});

	it('reads one station, or null when it is not there or not yours to read', async () => {
		fake.getRow.mockResolvedValueOnce(stationRow('st-1'));
		expect(await getStation('st-1')).toEqual(stationRow('st-1'));
		expect(fake.getRow).toHaveBeenCalledWith({ ...STATIONS, rowId: 'st-1' });
		fake.getRow.mockRejectedValueOnce(new AppwriteException('raw', 404, 'row_not_found'));
		expect(await getStation('gone')).toBeNull();
	});

	it('lists a station’s people, invited ones too, oldest first, all of them', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [memberRow('m-1')] });
		expect(await listMembers('st-1')).toEqual([memberRow('m-1')]);
		expect(MEMBERS_READ).toBeGreaterThan(STATION_MAX_MEMBERS);
		expect(fake.listRows).toHaveBeenCalledWith({
			...MEMBERS,
			queries: [
				Query.equal('stationId', 'st-1'),
				Query.orderAsc('$createdAt'),
				Query.limit(MEMBERS_READ)
			]
		});
	});

	it('lists your own rows, invitations too, newest first', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [memberRow('m-1', 'invited')] });
		expect(await myMemberships('user-rin')).toEqual([memberRow('m-1', 'invited')]);
		expect(fake.listRows).toHaveBeenCalledWith({
			...MEMBERS,
			queries: [
				Query.equal('userId', 'user-rin'),
				Query.orderDesc('$createdAt'),
				Query.limit(MEMBERSHIPS_READ)
			]
		});
	});

	it('words any failure as a DataError', async () => {
		fake.listRows.mockRejectedValue(new TypeError('Failed to fetch'));
		expect((await refusal(listVisibleStations())).code).toBe('offline');
		expect((await refusal(listMembers('st-1'))).code).toBe('offline');
		fake.getRow.mockRejectedValue(new AppwriteException('raw', 500, 'general_server_error'));
		expect((await refusal(getStation('st-1'))).code).toBe('unknown');
	});
});

describe('writing through Fn people at /stations', () => {
	it('makes a station id once per draft: an Appwrite id, new each time', () => {
		const a = newStationId();
		expect(isAppwriteId(a)).toBe(true);
		expect(newStationId()).not.toBe(a);
	});

	it('founds a station under the draft’s id and hands back it and your row', async () => {
		const input = {
			stationId: 'draft-st',
			name: 'Harbour',
			place: 'star:0',
			model: 'rotor-nexus' as const,
			visibility: 'private' as const
		};
		fake.createExecution.mockResolvedValue(
			ran(200, { station: stationRow('draft-st'), member: memberRow('m-1', 'founder') })
		);
		expect(await foundStation(input)).toEqual({
			station: stationRow('draft-st'),
			member: memberRow('m-1', 'founder')
		});
		expect(sent()).toEqual({ action: 'found', ...input });
	});

	it('invites, accepts, declines and leaves, each by its action', async () => {
		fake.createExecution.mockResolvedValue(ran(200, { member: memberRow('m-2', 'invited') }));
		expect(await inviteToStation({ stationId: 'st-1', userId: 'user-ana' })).toEqual(
			memberRow('m-2', 'invited')
		);
		expect(sent()).toEqual({ action: 'invite', stationId: 'st-1', userId: 'user-ana' });

		fake.createExecution.mockResolvedValue(ran(200, { member: memberRow('m-2') }));
		expect(await acceptInvite('st-1')).toEqual(memberRow('m-2'));
		expect(sent()).toEqual({ action: 'accept', stationId: 'st-1' });

		fake.createExecution.mockResolvedValue(ran(200, { stationId: 'st-1' }));
		await expect(declineInvite('st-1')).resolves.toBeUndefined();
		expect(sent()).toEqual({ action: 'decline', stationId: 'st-1' });
		await expect(leaveStation('st-1')).resolves.toBeUndefined();
		expect(sent()).toEqual({ action: 'leave', stationId: 'st-1' });
	});

	// D-045: the founder hands their station to a member.
	it('hands a station to a member and gives back the station with its new founder', async () => {
		const handed = { ...stationRow('st-1'), founderId: 'user-ana' } as StationRow;
		fake.createExecution.mockResolvedValue(ran(200, { station: handed }));
		expect(await handOver('st-1', 'user-ana')).toEqual(handed);
		expect(sent()).toEqual({ action: 'handOver', stationId: 'st-1', userId: 'user-ana' });
	});

	it('words the hand-over refusals: not yours, not a member, and past the limit', async () => {
		const cases: [number, object, string, object | undefined][] = [
			[403, { error: 'not-allowed' }, 'not-allowed', undefined],
			[
				400,
				{ error: 'invalid', problems: { userId: 'not-member' } },
				'invalid',
				{ userId: 'not-member' }
			],
			[409, { error: 'over-limit' }, 'over-limit', undefined]
		];
		for (const [status, body, code, problems] of cases) {
			fake.createExecution.mockResolvedValue(ran(status, body));
			const e = await refusal(handOver('st-1', 'user-ana'));
			expect([e.code, e.problems]).toEqual([code, problems]);
		}
	});

	it('takes a leave or decline answered 404 as done: you are already out (a retry after a cut run)', async () => {
		fake.createExecution.mockResolvedValue(ran(404, { error: 'not-found' }));
		await expect(leaveStation('st-1')).resolves.toBeUndefined();
		await expect(declineInvite('st-1')).resolves.toBeUndefined();
		expect((await refusal(acceptInvite('st-1'))).code).toBe('not-found');
	});

	it('words the refusals the UI must say', async () => {
		const cases: [number, object, string][] = [
			[409, { error: 'already-in' }, 'already-in'],
			[403, { error: 'founder-stays' }, 'founder-stays'],
			[429, { error: 'too-many' }, 'too-many'],
			[403, { error: 'not-allowed' }, 'not-allowed']
		];
		for (const [status, body, code] of cases) {
			fake.createExecution.mockResolvedValue(ran(status, body));
			expect((await refusal(leaveStation('st-1'))).code).toBe(code);
		}
		fake.createExecution.mockResolvedValue(
			ran(400, { error: 'invalid', problems: { name: 'name-empty' } })
		);
		const invalid = await refusal(
			foundStation({
				stationId: 'd',
				name: '',
				place: 'star:0',
				model: 'rotor-nexus',
				visibility: 'public'
			})
		);
		expect([invalid.code, invalid.problems]).toEqual(['invalid', { name: 'name-empty' }]);
	});

	it('says the outcome is unknown when the run could not answer', async () => {
		fake.createExecution.mockRejectedValue(new TypeError('Failed to fetch'));
		const e = await refusal(acceptInvite('st-1'));
		expect([e.code, e.outcomeUnknown]).toEqual(['offline', true]);
	});
});

describe('watching stations', () => {
	type Handler = (event: { events: string[]; payload: unknown }) => void;
	const event = (table: string, id: string, what: string) =>
		`tablesdb.${DATABASE_ID}.tables.${table}.rows.${id}.${what}`;

	it('hands on every change to a station or member row you may read, saying which', async () => {
		const unsubscribe = vi.fn(() => Promise.resolve());
		fake.subscribe.mockResolvedValue({ unsubscribe });
		const seen: string[] = [];
		const stop = watchStations((c) => seen.push(`${c.kind} ${c.event} ${c.row.$id}`));
		const [channels, handler] = fake.subscribe.mock.calls[0] as [unknown[], Handler];
		const rows = (table: string) => Channel.tablesdb(DATABASE_ID).table(table).row();
		expect(channels.map(String)).toEqual(
			[TABLES.stations, TABLES.stationMembers].flatMap((t) => [
				String(rows(t).create()),
				String(rows(t).update()),
				String(rows(t).delete())
			])
		);
		handler({ events: [event(TABLES.stations, 's1', 'create')], payload: { $id: 's1' } });
		handler({ events: [event(TABLES.stationMembers, 'm1', 'update')], payload: { $id: 'm1' } });
		handler({ events: [event(TABLES.stationMembers, 'm2', 'delete')], payload: { $id: 'm2' } });
		handler({ events: [event(TABLES.notes, 'n1', 'create')], payload: { $id: 'n1' } });
		expect(seen).toEqual(['station create s1', 'member update m1', 'member delete m2']);
		stop();
		handler({ events: [event(TABLES.stations, 's2', 'create')], payload: { $id: 's2' } });
		expect(seen).toHaveLength(3);
		await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
	});

	it('words a subscription that could not start', async () => {
		fake.subscribe.mockRejectedValue(new TypeError('Failed to fetch'));
		const onError = vi.fn<(e: DataError) => void>();
		watchStations(() => undefined, onError);
		await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
		expect(onError.mock.calls[0][0].code).toBe('offline');
	});
});
