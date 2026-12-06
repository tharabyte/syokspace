import { AppwriteException, Query } from 'node-appwrite';
import { describe, expect, it } from 'vitest';
import { BUCKETS, DATABASE_ID, TABLES } from '../../../../../src/lib/data/ids.ts';
import { readFor } from '../stations/handler.ts';
import {
	PAGE,
	PHOTOS,
	WATCHES,
	accountStore,
	tableOf,
	type AccountFiles,
	type AccountPresences,
	type AccountTables,
	type AccountUsers,
	type CallerTables
} from './store.ts';

const aw = (code: number, type: string) => new AppwriteException('raw server text', code, type);
const rowOf = (id: string) => ({ $id: id, $createdAt: '2026-12-07T10:00:00.000+00:00' });

// Records every call; `fail` makes each one reject with that error; `pages`
// are the lists listRows answers, one after another.
function fakes(options: { fail?: AppwriteException; pages?: { $id: string }[][] } = {}) {
	const calls: { op: string; params: object }[] = [];
	const pages = [...(options.pages ?? [])];
	const answer = (op: string, params: object, value: unknown) => {
		calls.push({ op, params });
		return options.fail ? Promise.reject(options.fail) : Promise.resolve(value);
	};
	const tables = {
		listRows: (p: object) => answer('listRows', p, { total: 0, rows: pages.shift() ?? [] }),
		getRow: (p: object) => answer('getRow', p, rowOf('r-1')),
		updateRow: (p: object) => answer('updateRow', p, rowOf('r-1')),
		deleteRow: (p: object) => answer('deleteRow', p, {})
	} as unknown as AccountTables;
	const files = {
		deleteFile: (p: object) => answer('deleteFile', p, {}),
		updateFile: (p: object) => answer('updateFile', p, {})
	} as unknown as AccountFiles;
	const users = { delete: (p: object) => answer('users.delete', p, {}) } as unknown as AccountUsers;
	const caller = {
		tables: {
			listRows: (p: object) => answer('caller.listRows', p, { total: 0, rows: pages.shift() ?? [] })
		} as unknown as CallerTables,
		presences: {
			delete: (p: object) => answer('caller.presences.delete', p, {})
		} as unknown as AccountPresences
	};
	return { store: accountStore({ tables, files, users, caller }), calls };
}

describe('the account store on TablesDB, Storage, Users and the caller’s session', () => {
	it('uses the app database, its tables and the photos bucket', () => {
		for (const table of [
			'profiles',
			'notes',
			'replies',
			'links',
			'reports',
			'letters',
			'letter_bodies',
			'stations',
			'station_members'
		] as const) {
			expect(Object.values(TABLES)).toContain(tableOf(table).tableId);
			expect(tableOf(table).databaseId).toBe(DATABASE_ID);
		}
		expect(tableOf('letter_bodies')).toEqual({
			databaseId: DATABASE_ID,
			tableId: TABLES.letterBodies
		});
		expect(WATCHES).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.watches });
		expect(PHOTOS).toEqual({ bucketId: BUCKETS.photos });
	});

	it('reads every row where a column holds any of the values, a page at a time in id order', async () => {
		const full = Array.from({ length: PAGE }, (_, i) => rowOf(`n${String(i).padStart(3, '0')}`));
		const { store, calls } = fakes({ pages: [full, [rowOf('z')]] });
		const rows = await store.rowsWhere('notes', 'authorId', ['user-ana']);
		expect(rows.map((r) => r.$id)).toEqual([...full.map((r) => r.$id), 'z']);
		const where = { databaseId: DATABASE_ID, tableId: TABLES.notes };
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...where,
					queries: [
						Query.equal('authorId', ['user-ana']),
						Query.orderAsc('$id'),
						Query.limit(PAGE)
					],
					total: false
				}
			},
			{
				op: 'listRows',
				params: {
					...where,
					queries: [
						Query.equal('authorId', ['user-ana']),
						Query.orderAsc('$id'),
						Query.limit(PAGE),
						Query.cursorAfter(full.at(-1)!.$id)
					],
					total: false
				}
			}
		]);
	});

	it('asks nothing for no values', async () => {
		const { store, calls } = fakes();
		expect(await store.rowsWhere('replies', 'noteId', [])).toEqual([]);
		expect(calls).toEqual([]);
	});

	it('reads one row by id, null for a missing one', async () => {
		const { store, calls } = fakes();
		await store.getRow('letter_bodies', 'L1');
		expect(calls).toEqual([
			{
				op: 'getRow',
				params: { databaseId: DATABASE_ID, tableId: TABLES.letterBodies, rowId: 'L1' }
			}
		]);
		expect(await fakes({ fail: aw(404, 'row_not_found') }).store.getRow('notes', 'x')).toBeNull();
	});

	it('deletes rows and sets reads and founders, a row already gone counting as done', async () => {
		const { store, calls } = fakes();
		await store.deleteRow('reports', 'rep1');
		await store.setReads('letters', 'L2', [readFor('user-rin')]);
		await store.setFounder('S1', 'user-rin');
		expect(calls).toEqual([
			{
				op: 'deleteRow',
				params: { databaseId: DATABASE_ID, tableId: TABLES.reports, rowId: 'rep1' }
			},
			{
				op: 'updateRow',
				params: {
					databaseId: DATABASE_ID,
					tableId: TABLES.letters,
					rowId: 'L2',
					permissions: [readFor('user-rin')]
				}
			},
			{
				op: 'updateRow',
				params: {
					databaseId: DATABASE_ID,
					tableId: TABLES.stations,
					rowId: 'S1',
					data: { founderId: 'user-rin' }
				}
			}
		]);
		const missing = fakes({ fail: aw(404, 'row_not_found') }).store;
		await expect(missing.deleteRow('notes', 'x')).resolves.toBeUndefined();
		await expect(missing.setReads('notes', 'x', [])).resolves.toBeUndefined();
		await expect(missing.setFounder('x', 'y')).rejects.toBeInstanceOf(AppwriteException);
	});

	it('deletes photos and sets their reads, a photo already gone counting as done', async () => {
		const { store, calls } = fakes();
		await store.deletePhoto('p1');
		await store.setPhotoReads('p2', [readFor('user-rin')]);
		expect(calls).toEqual([
			{ op: 'deleteFile', params: { ...PHOTOS, fileId: 'p1' } },
			{ op: 'updateFile', params: { ...PHOTOS, fileId: 'p2', permissions: [readFor('user-rin')] } }
		]);
		const missing = fakes({ fail: aw(404, 'storage_file_not_found') }).store;
		await expect(missing.deletePhoto('x')).resolves.toBeUndefined();
		await expect(missing.setPhotoReads('x', [])).resolves.toBeUndefined();
	});

	it('reads watches as the caller (only theirs are readable) and deletes them with the key', async () => {
		const { store, calls } = fakes({ pages: [[rowOf('w1')]] });
		expect((await store.callerWatches()).map((w) => w.$id)).toEqual(['w1']);
		await store.deleteWatch('w1');
		expect(calls).toEqual([
			{ op: 'caller.listRows', params: { ...WATCHES, queries: [Query.limit(PAGE)], total: false } },
			{ op: 'deleteRow', params: { ...WATCHES, rowId: 'w1' } }
		]);
		await expect(
			fakes({ fail: aw(404, 'row_not_found') }).store.deleteWatch('w1')
		).resolves.toBeUndefined();
	});

	it('deletes the presence as the caller and the account with the key, either gone counting as done', async () => {
		const { store, calls } = fakes();
		await store.deletePresence('user-ana');
		await store.deleteUser('user-ana');
		expect(calls).toEqual([
			{ op: 'caller.presences.delete', params: { presenceId: 'user-ana' } },
			{ op: 'users.delete', params: { userId: 'user-ana' } }
		]);
		const missing = fakes({ fail: aw(404, 'user_not_found') }).store;
		await expect(missing.deletePresence('user-ana')).resolves.toBeUndefined();
		await expect(missing.deleteUser('user-ana')).resolves.toBeUndefined();
	});

	it('throws anything else as it came', async () => {
		const down = fakes({ fail: aw(500, 'general_unknown') }).store;
		await expect(down.deleteUser('user-ana')).rejects.toMatchObject({ code: 500 });
		await expect(down.deleteRow('notes', 'n1')).rejects.toMatchObject({ code: 500 });
		await expect(down.rowsWhere('notes', 'authorId', ['a'])).rejects.toMatchObject({ code: 500 });
	});
});
