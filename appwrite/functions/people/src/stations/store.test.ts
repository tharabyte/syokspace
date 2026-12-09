import { AppwriteException, Permission, Query, Role } from 'node-appwrite';
import { describe, expect, it } from 'vitest';
import { BUCKETS, DATABASE_ID, TABLES } from '../../../../../src/lib/data/ids.ts';
import { BOARD_PAGE, PUBLIC_READ, readFor } from './handler.ts';
import {
	BOARD,
	MEMBERS,
	PHOTOS,
	PROFILES,
	STATIONS,
	stationsStore,
	type StationsFiles,
	type StationsTables
} from './store.ts';

const aw = (code: number, type: string) => new AppwriteException('raw server text', code, type);
const row = { $id: 'st-1', $createdAt: '2026-12-06T10:00:00.000+00:00', founderId: 'user-ana' };

// Records every call; `fail` makes each one reject with that error.
function fakes(fail?: AppwriteException) {
	const calls: { op: string; params: object }[] = [];
	const answer = (op: string, params: object, value: unknown) => {
		calls.push({ op, params });
		return fail ? Promise.reject(fail) : Promise.resolve(value);
	};
	const tables = {
		listRows: (p: object) => answer('listRows', p, { total: 1, rows: [row] }),
		getRow: (p: object) => answer('getRow', p, row),
		createRow: (p: object) => answer('createRow', p, row),
		updateRow: (p: object) => answer('updateRow', p, row),
		deleteRow: (p: object) => answer('deleteRow', p, {})
	} as unknown as StationsTables;
	const files = {
		updateFile: (p: object) => answer('updateFile', p, {})
	} as unknown as StationsFiles;
	return { store: stationsStore(tables, files), calls };
}

describe('the stations store on TablesDB and Storage', () => {
	it('uses the app database, its tables and the photos bucket', () => {
		expect(PROFILES).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.profiles });
		expect(STATIONS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.stations });
		expect(MEMBERS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.stationMembers });
		expect(BOARD).toEqual({
			notes: { databaseId: DATABASE_ID, tableId: TABLES.notes },
			replies: { databaseId: DATABASE_ID, tableId: TABLES.replies },
			links: { databaseId: DATABASE_ID, tableId: TABLES.links }
		});
		expect(PHOTOS).toEqual({ bucketId: BUCKETS.photos });
	});

	it('writes permissions in the form Appwrite reads them', () => {
		expect(PUBLIC_READ).toBe(Permission.read(Role.any()));
		expect(readFor('user-rin')).toBe(Permission.read(Role.user('user-rin')));
	});

	it('reads a profile, a station and a member row by id, null for a missing one', async () => {
		const { store, calls } = fakes();
		await store.getProfile('user-ana');
		await store.getStation('st-1');
		await store.getMember('m-1');
		expect(calls).toEqual([
			{ op: 'getRow', params: { ...PROFILES, rowId: 'user-ana' } },
			{ op: 'getRow', params: { ...STATIONS, rowId: 'st-1' } },
			{ op: 'getRow', params: { ...MEMBERS, rowId: 'm-1' } }
		]);
		const missing = fakes(aw(404, 'row_not_found')).store;
		expect(await missing.getProfile('x')).toBeNull();
		expect(await missing.getStation('x')).toBeNull();
		expect(await missing.getMember('x')).toBeNull();
	});

	it('creates a station and a member row under their ids, null when taken (409)', async () => {
		const { store, calls } = fakes();
		const station = {
			name: 'H',
			place: 'star:0',
			model: 'rotor-nexus',
			hue: 1,
			visibility: 'public' as const,
			founderId: 'u'
		};
		const member = { stationId: 'st-1', userId: 'u', role: 'founder' as const, joinedAt: null };
		await store.createStation('st-1', station, [PUBLIC_READ]);
		await store.createMember('m-1', member, [readFor('u')]);
		expect(calls).toEqual([
			{
				op: 'createRow',
				params: { ...STATIONS, rowId: 'st-1', data: station, permissions: [PUBLIC_READ] }
			},
			{
				op: 'createRow',
				params: { ...MEMBERS, rowId: 'm-1', data: member, permissions: [readFor('u')] }
			}
		]);
		const taken = fakes(aw(409, 'row_already_exists')).store;
		expect(await taken.createStation('st-1', station, [])).toBeNull();
		expect(await taken.createMember('m-1', member, [])).toBeNull();
	});

	it('lists a founder’s stations and a station’s people, oldest first, every row', async () => {
		const { store, calls } = fakes();
		await store.stationsFoundedBy('user-ana');
		await store.membersOf('st-1');
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...STATIONS,
					queries: [
						Query.equal('founderId', 'user-ana'),
						Query.orderAsc('$createdAt'),
						Query.limit(25)
					],
					total: false
				}
			},
			{
				op: 'listRows',
				params: {
					...MEMBERS,
					queries: [
						Query.equal('stationId', 'st-1'),
						Query.orderAsc('$createdAt'),
						Query.limit(100)
					],
					total: false
				}
			}
		]);
	});

	it('changes reads and member rows, and deletes them', async () => {
		const { store, calls } = fakes();
		await store.setStationReads('st-1', [readFor('a')]);
		await store.updateMember('m-1', { data: { role: 'member' }, permissions: [readFor('a')] });
		await store.updateMember('m-2', { permissions: [readFor('b')] });
		await store.setBoardReads('replies', 'r-1', [readFor('a')]);
		await store.setPhotoReads('pic-1', [readFor('a')]);
		await store.deleteMember('m-1');
		await store.deleteStation('st-1');
		expect(calls).toEqual([
			{ op: 'updateRow', params: { ...STATIONS, rowId: 'st-1', permissions: [readFor('a')] } },
			{
				op: 'updateRow',
				params: { ...MEMBERS, rowId: 'm-1', data: { role: 'member' }, permissions: [readFor('a')] }
			},
			{ op: 'updateRow', params: { ...MEMBERS, rowId: 'm-2', permissions: [readFor('b')] } },
			{ op: 'updateRow', params: { ...BOARD.replies, rowId: 'r-1', permissions: [readFor('a')] } },
			{ op: 'updateFile', params: { ...PHOTOS, fileId: 'pic-1', permissions: [readFor('a')] } },
			{ op: 'deleteRow', params: { ...MEMBERS, rowId: 'm-1' } },
			{ op: 'deleteRow', params: { ...STATIONS, rowId: 'st-1' } }
		]);
	});

	it('names a station’s founder in one write of founderId alone (D-045)', async () => {
		const { store, calls } = fakes();
		await store.setFounder('st-1', 'user-rin');
		expect(calls).toEqual([
			{ op: 'updateRow', params: { ...STATIONS, rowId: 'st-1', data: { founderId: 'user-rin' } } }
		]);
		await expect(
			fakes(aw(500, 'general_server_error')).store.setFounder('st-1', 'user-rin')
		).rejects.toThrow();
	});

	it('reads a board a page at a time, in id order, after a cursor', async () => {
		const { store, calls } = fakes();
		await store.boardPage('notes', 'place', ['st:st-1'], null);
		await store.boardPage('replies', 'noteId', ['n-1', 'n-2'], 'r-9');
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...BOARD.notes,
					queries: [
						Query.equal('place', ['st:st-1']),
						Query.orderAsc('$id'),
						Query.limit(BOARD_PAGE)
					],
					total: false
				}
			},
			{
				op: 'listRows',
				params: {
					...BOARD.replies,
					queries: [
						Query.equal('noteId', ['n-1', 'n-2']),
						Query.orderAsc('$id'),
						Query.limit(BOARD_PAGE),
						Query.cursorAfter('r-9')
					],
					total: false
				}
			}
		]);
	});

	it('takes a photo or board row that is gone as done, and passes any other failure through', async () => {
		await expect(
			fakes(aw(404, 'storage_file_not_found')).store.setPhotoReads('pic-1', [])
		).resolves.toBeUndefined();
		await expect(
			fakes(aw(404, 'row_not_found')).store.setBoardReads('notes', 'n-1', [])
		).resolves.toBeUndefined();
		await expect(
			fakes(aw(404, 'row_not_found')).store.setMemberReads('m-1', [])
		).resolves.toBeUndefined();
		const failure = aw(500, 'general_server_error');
		const { store } = fakes(failure);
		await expect(store.getStation('st-1')).rejects.toBe(failure);
		await expect(store.setPhotoReads('pic-1', [])).rejects.toBe(failure);
		await expect(store.createMember('m-1', {} as never, [])).rejects.toBe(failure);
	});
});
