import { AppwriteException, Query } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from './errors.ts';
import { DATABASE_ID, TABLES } from './ids.ts';

// The one Appwrite client (./client.ts) is replaced by a recording fake.
const fake = vi.hoisted(() => ({ listRows: vi.fn() }));
vi.mock('./client.ts', () => ({ tablesDB: { listRows: fake.listRows } }));

const { getProfiles } = await import('./profiles.ts');
const { IDS_PER_QUERY } = await import('./byIds.ts');

const PROFILES = { databaseId: DATABASE_ID, tableId: TABLES.profiles };
const profile = (id: string) => ({ $id: id, handle: id, name: id, hue: 40 });

beforeEach(() => {
	vi.resetAllMocks();
});

describe('getProfiles', () => {
	it('asks nothing for no ids', async () => {
		expect(await getProfiles([])).toEqual(new Map());
		expect(fake.listRows).not.toHaveBeenCalled();
	});

	it('reads everyone in one query, asking for as many rows as ids, keyed by user id', async () => {
		fake.listRows.mockResolvedValue({ total: 2, rows: [profile('rin'), profile('ana')] });
		const found = await getProfiles(['rin', 'ana', 'rin', 'nobody']);
		expect(fake.listRows).toHaveBeenCalledExactlyOnceWith({
			...PROFILES,
			queries: [Query.equal('$id', ['rin', 'ana', 'nobody']), Query.limit(3)]
		});
		expect([...found.keys()]).toEqual(['rin', 'ana']);
		expect(found.get('ana')).toEqual(profile('ana'));
	});

	it('splits a long list into chunks', async () => {
		fake.listRows.mockResolvedValue({ total: 0, rows: [] });
		const ids = Array.from({ length: IDS_PER_QUERY * 2 + 1 }, (_, i) => `u${i}`);
		await getProfiles(ids);
		expect(fake.listRows.mock.calls.map((c) => (c[0] as { queries: string[] }).queries)).toEqual([
			[Query.equal('$id', ids.slice(0, IDS_PER_QUERY)), Query.limit(IDS_PER_QUERY)],
			[Query.equal('$id', ids.slice(IDS_PER_QUERY, IDS_PER_QUERY * 2)), Query.limit(IDS_PER_QUERY)],
			[Query.equal('$id', ids.slice(IDS_PER_QUERY * 2)), Query.limit(1)]
		]);
	});

	it('words a failure as a DataError', async () => {
		fake.listRows.mockRejectedValue(new AppwriteException('raw', 500, 'general_server_error'));
		await expect(getProfiles(['rin'])).rejects.toBeInstanceOf(DataError);
	});
});
