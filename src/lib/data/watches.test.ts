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
const stationRows = vi.hoisted(() => ({ rowsByIds: vi.fn() }));
vi.mock('./byIds.ts', () => ({ rowsByIds: stationRows.rowsByIds }));
vi.mock('./client.ts', () => ({
	tablesDB: { listRows: fake.listRows, createRow: fake.createRow, deleteRow: fake.deleteRow }
}));

const { WATCHES_READ, listWatchedPlaces, listWatches, unwatch, watchPlace } =
	await import('./watches.ts');

const WATCHES = { databaseId: DATABASE_ID, tableId: TABLES.watches };

beforeEach(() => {
	stationRows.rowsByIds.mockReset();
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

describe('listWatchedPlaces', () => {
	const watch = (id: string, place: string) => ({
		$id: id,
		$createdAt: `2026-12-0${id.slice(1)}T00:00:00.000+00:00`,
		place
	});
	const sky: Record<string, string> = { 'star:91262': 'Vega', 'gal:mw': 'Milky Way' };
	const nameOf = (key: string) => sky[key] ?? null;

	it('gives each place you watch with its name, oldest first, its watch row to stop watching by', async () => {
		fake.listRows.mockResolvedValue({
			total: 3,
			rows: [watch('w1', 'star:91262'), watch('w2', 'st:harbour'), watch('w3', 'gal:mw')]
		});
		stationRows.rowsByIds.mockResolvedValue([{ $id: 'harbour', name: 'Old Harbour' }]);
		expect(await listWatchedPlaces(nameOf)).toEqual([
			{ rowId: 'w1', place: 'star:91262', name: 'Vega', since: watch('w1', '').$createdAt },
			{ rowId: 'w2', place: 'st:harbour', name: 'Old Harbour', since: watch('w2', '').$createdAt },
			{ rowId: 'w3', place: 'gal:mw', name: 'Milky Way', since: watch('w3', '').$createdAt }
		]);
		expect(stationRows.rowsByIds).toHaveBeenCalledExactlyOnceWith(TABLES.stations, ['harbour']);
	});

	it('names a station from its row, never from the sky, and asks for no stations when none is watched', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [watch('w1', 'star:91262')] });
		await listWatchedPlaces(nameOf);
		expect(stationRows.rowsByIds).not.toHaveBeenCalled();
	});

	it('gives null for a name nobody can give: a station closed or no longer yours to read, a place the sky does not know', async () => {
		fake.listRows.mockResolvedValue({
			total: 2,
			rows: [watch('w1', 'st:closed'), watch('w2', 'star:1')]
		});
		stationRows.rowsByIds.mockResolvedValue([]);
		const places = await listWatchedPlaces(nameOf);
		expect(places.map((p) => p.name)).toEqual([null, null]);
	});

	it('words a failure as a DataError', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [watch('w1', 'st:harbour')] });
		stationRows.rowsByIds.mockRejectedValue(new AppwriteException('down', 0, 'general_unknown'));
		await expect(listWatchedPlaces(nameOf)).rejects.toBeInstanceOf(DataError);
	});
});
