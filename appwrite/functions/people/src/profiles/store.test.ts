import { AppwriteException } from 'node-appwrite';
import { describe, expect, it } from 'vitest';
import { DATABASE_ID, TABLES } from '../../../../../src/lib/data/ids.ts';
import { ConflictError } from './handler.ts';
import { PROFILES, tablesStore, type ProfileTables } from './store.ts';

const aw = (code: number, type: string) => new AppwriteException('raw server text', code, type);
const row = {
	$id: 'user-rin',
	name: 'Rin',
	handle: 'rin',
	hue: 220,
	ship: 'kestrel',
	showPath: false
};

function fakeTables(fail?: AppwriteException) {
	const calls: { op: string; params: object }[] = [];
	const answer = (op: string, params: object) => {
		calls.push({ op, params });
		return fail ? Promise.reject(fail) : Promise.resolve(row);
	};
	const tables = {
		getRow: (params: object) => answer('getRow', params),
		createRow: (params: object) => answer('createRow', params),
		updateRow: (params: object) => answer('updateRow', params)
	} as unknown as ProfileTables;
	return { tables, calls };
}

describe('the profiles store on TablesDB', () => {
	it('writes to the app database and its profiles table', () => {
		expect(PROFILES).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.profiles });
	});

	it('reads a row by id', async () => {
		const { tables, calls } = fakeTables();
		expect(await tablesStore(tables).get('user-rin')).toEqual(row);
		expect(calls).toEqual([{ op: 'getRow', params: { ...PROFILES, rowId: 'user-rin' } }]);
	});

	it('gives null for a missing row', async () => {
		const { tables } = fakeTables(aw(404, 'row_not_found'));
		expect(await tablesStore(tables).get('user-rin')).toBeNull();
	});

	it('creates with the id, data and permissions it is given', async () => {
		const { tables, calls } = fakeTables();
		const data = { name: 'Rin', handle: 'rin', hue: 220, ship: 'kestrel', showPath: false };
		await tablesStore(tables).create('user-rin', data, []);
		expect(calls).toEqual([
			{ op: 'createRow', params: { ...PROFILES, rowId: 'user-rin', data, permissions: [] } }
		]);
	});

	it('updates only the fields given and leaves permissions alone', async () => {
		const { tables, calls } = fakeTables();
		const data = { name: 'Rin', handle: 'rin', hue: 40 };
		await tablesStore(tables).update('user-rin', data);
		expect(calls).toEqual([{ op: 'updateRow', params: { ...PROFILES, rowId: 'user-rin', data } }]);
	});

	it('turns a 409 from the unique handle index into a ConflictError', async () => {
		const { tables } = fakeTables(aw(409, 'row_already_exists'));
		const store = tablesStore(tables);
		await expect(store.create('user-rin', { ...row }, [])).rejects.toBeInstanceOf(ConflictError);
		await expect(
			store.update('user-rin', { name: 'Rin', handle: 'rin', hue: 220 })
		).rejects.toBeInstanceOf(ConflictError);
	});

	it('passes any other failure through', async () => {
		const failure = aw(500, 'general_server_error');
		const { tables } = fakeTables(failure);
		const store = tablesStore(tables);
		await expect(store.get('user-rin')).rejects.toBe(failure);
		await expect(store.create('user-rin', { ...row }, [])).rejects.toBe(failure);
	});
});
