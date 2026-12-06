import { AppwriteException, Permission, Query, Role } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from './errors.ts';
import { DATABASE_ID, TABLES } from './ids.ts';

// The one Appwrite client (./client.ts) is replaced by recording fakes.
const fake = vi.hoisted(() => ({
	listRows: vi.fn(),
	createRow: vi.fn(),
	deleteRow: vi.fn()
}));
vi.mock('./client.ts', () => ({
	tablesDB: { listRows: fake.listRows, createRow: fake.createRow, deleteRow: fake.deleteRow }
}));

const { WATCHES_READ, listWatches, unwatch, watchPlace } = await import('./watches.ts');

const WATCHES = { databaseId: DATABASE_ID, tableId: TABLES.watches };

beforeEach(() => {
	fake.listRows.mockReset();
	fake.createRow.mockReset();
	fake.deleteRow.mockReset();
});

describe('listWatches', () => {
	it('reads your watches, oldest first, up to WATCHES_READ', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [{ $id: 'w1', place: 'star:91262' }] });
		const rows = await listWatches();
		expect(rows.map((r) => r.place)).toEqual(['star:91262']);
		expect(fake.listRows).toHaveBeenCalledWith({
			...WATCHES,
			queries: [Query.orderAsc('$createdAt'), Query.limit(WATCHES_READ)]
		});
	});

	it('words a failure as a DataError', async () => {
		fake.listRows.mockRejectedValue(new AppwriteException('down', 0, 'general_unknown'));
		await expect(listWatches()).rejects.toBeInstanceOf(DataError);
	});
});

describe('watchPlace', () => {
	it('writes the place with read and delete for you alone, and nothing else', async () => {
		fake.createRow.mockResolvedValue({ $id: 'w2', place: 'star:91262' });
		const row = await watchPlace('star:91262', 'user-rin');
		expect(row.$id).toBe('w2');
		const call = fake.createRow.mock.calls[0][0] as { rowId: unknown; permissions: string[] };
		expect(call).toMatchObject({ ...WATCHES, data: { place: 'star:91262' } });
		expect(typeof call.rowId).toBe('string');
		expect(call.permissions).toEqual([
			Permission.read(Role.user('user-rin')),
			Permission.delete(Role.user('user-rin'))
		]);
	});

	it('refuses a place key longer than a key can be, without asking Appwrite', async () => {
		await expect(watchPlace(`star:${'9'.repeat(70)}`, 'user-rin')).rejects.toMatchObject({
			code: 'invalid'
		});
		expect(fake.createRow).not.toHaveBeenCalled();
	});
});

describe('unwatch', () => {
	it('deletes that watch', async () => {
		fake.deleteRow.mockResolvedValue({});
		await unwatch('w2');
		expect(fake.deleteRow).toHaveBeenCalledWith({ ...WATCHES, rowId: 'w2' });
	});

	it('counts a watch already gone as done', async () => {
		fake.deleteRow.mockRejectedValue(new AppwriteException('gone', 404, 'row_not_found'));
		await expect(unwatch('w2')).resolves.toBeUndefined();
	});
});
