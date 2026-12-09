import { AppwriteException, ExecutionMethod, Query } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from './errors.ts';
import { DATABASE_ID, FUNCTIONS, NO_LONGER_HERE, TABLES } from './ids.ts';

// The one Appwrite client (./client.ts) is replaced by a recording fake.
const fake = vi.hoisted(() => ({ listRows: vi.fn(), createExecution: vi.fn() }));
vi.mock('./client.ts', () => ({
	tablesDB: { listRows: fake.listRows },
	functions: { createExecution: fake.createExecution }
}));

const { getProfiles, saveProfile, searchProfiles, SEARCH_NAME_MIN, SEARCH_RESULTS_MAX } =
	await import('./profiles.ts');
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

	it('never asks for a writer no longer here (NO_LONGER_HERE): they simply have no profile', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [profile('rin')] });
		const found = await getProfiles([NO_LONGER_HERE, 'rin']);
		expect(fake.listRows).toHaveBeenCalledExactlyOnceWith({
			...PROFILES,
			queries: [Query.equal('$id', ['rin']), Query.limit(1)]
		});
		expect(found.has(NO_LONGER_HERE)).toBe(false);
		fake.listRows.mockClear();
		expect(await getProfiles([NO_LONGER_HERE])).toEqual(new Map());
		expect(fake.listRows).not.toHaveBeenCalled();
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

describe('searchProfiles', () => {
	const queriesOf = (call: unknown[]) => (call[0] as { queries: string[] }).queries;
	/** Answers the handle query with `byHandle` and the name query with `byName`. */
	function answer(byHandle: string[], byName: string[]) {
		fake.listRows.mockImplementation((p: { queries: string[] }) => {
			const ids = p.queries[0].includes('startsWith') ? byHandle : byName;
			return Promise.resolve({ total: ids.length, rows: ids.map(profile) });
		});
	}

	// Fails if a blank box costs a request or brings back everyone.
	it('asks nothing for a blank query or a lone @', async () => {
		for (const q of ['', '   ', '@', ' @ ']) expect(await searchProfiles(q)).toEqual([]);
		expect(fake.listRows).not.toHaveBeenCalled();
	});

	// Fails if handles are matched with the @ or in capitals (handles are stored lowercase),
	// or if names are not searched.
	it('matches handles by prefix, lowercased without the @, and names by word', async () => {
		answer([], []);
		await searchProfiles('  @Rin_T ');
		// Fails if the default is a bare number apart from the named limit.
		expect(SEARCH_RESULTS_MAX).toBe(5);
		expect(fake.listRows).toHaveBeenCalledTimes(2);
		expect(fake.listRows).toHaveBeenCalledWith({
			...PROFILES,
			queries: [Query.startsWith('handle', 'rin_t'), Query.limit(SEARCH_RESULTS_MAX)]
		});
		expect(fake.listRows).toHaveBeenCalledWith({
			...PROFILES,
			queries: [Query.search('name', 'Rin_T'), Query.limit(SEARCH_RESULTS_MAX)]
		});
	});

	// Fails if a name match comes before a handle match, or someone shows twice.
	it('puts handle matches first, then name matches, each person once, at most limit', async () => {
		answer(['ana', 'anand'], ['mei', 'ana', 'rin']);
		const found = await searchProfiles('ana', 4);
		expect(found.map((p) => p.$id)).toEqual(['ana', 'anand', 'mei', 'rin']);
		expect(fake.listRows.mock.calls.map(queriesOf)).toContainEqual([
			Query.startsWith('handle', 'ana'),
			Query.limit(4)
		]);
		const fewer = await searchProfiles('ana', 3);
		expect(fewer.map((p) => p.$id)).toEqual(['ana', 'anand', 'mei']);
	});

	// Fails if a short query is sent to the name search, which Appwrite refuses under 3 characters.
	it('searches only handles while the query is shorter than SEARCH_NAME_MIN', async () => {
		expect(SEARCH_NAME_MIN).toBe(3);
		answer(['an'], []);
		expect((await searchProfiles('An')).map((p) => p.$id)).toEqual(['an']);
		expect(fake.listRows.mock.calls.map(queriesOf)).toEqual([
			[Query.startsWith('handle', 'an'), Query.limit(5)]
		]);
	});

	// Fails if a query no handle could hold (a space, a dot) still costs a handle request.
	it('searches only names when the query cannot be a handle', async () => {
		answer([], ['mei']);
		expect((await searchProfiles('Mei Lin')).map((p) => p.$id)).toEqual(['mei']);
		expect(fake.listRows.mock.calls.map(queriesOf)).toEqual([
			[Query.search('name', 'Mei Lin'), Query.limit(5)]
		]);
	});

	it('asks nothing for a query too short for names that cannot be a handle', async () => {
		expect(await searchProfiles('a.')).toEqual([]);
		expect(fake.listRows).not.toHaveBeenCalled();
	});

	it('words a failure as a DataError', async () => {
		fake.listRows.mockRejectedValue(new AppwriteException('raw', 500, 'general_server_error'));
		await expect(searchProfiles('rin')).rejects.toBeInstanceOf(DataError);
	});
});

describe('saveProfile', () => {
	const input = { name: 'Rin', handle: 'rin', hue: 40 };
	const ran = (status: number, body: unknown) => ({
		status: 'completed',
		responseStatusCode: status,
		responseBody: JSON.stringify(body)
	});

	it('runs Fn people at /profiles, waiting for its answer, and gives back the row', async () => {
		fake.createExecution.mockResolvedValue(ran(200, { profile: profile('rin') }));
		expect(await saveProfile(input)).toEqual(profile('rin'));
		expect(fake.createExecution).toHaveBeenCalledExactlyOnceWith({
			functionId: FUNCTIONS.people,
			xpath: '/profiles',
			body: JSON.stringify(input),
			method: ExecutionMethod.POST,
			async: false
		});
	});

	it('words a taken handle as a DataError', async () => {
		fake.createExecution.mockResolvedValue(ran(409, { error: 'taken' }));
		await expect(saveProfile(input)).rejects.toMatchObject({ code: 'taken' });
	});

	it('changes an existing profile through the same call: name, handle and colour (the function updates the row)', async () => {
		const changed = { name: 'Rin Tan', handle: 'rin_tan', hue: 270 };
		const row = { ...profile('rin'), ...changed, ship: 'kestrel', showPath: false };
		fake.createExecution.mockResolvedValue(ran(200, { profile: row }));
		expect(await saveProfile(changed)).toEqual(row);
		expect(fake.createExecution).toHaveBeenCalledWith(
			expect.objectContaining({ xpath: '/profiles', body: JSON.stringify(changed) })
		);
	});

	it('words the function refusing a handle someone else holds (409 handle-taken) as taken', async () => {
		fake.createExecution.mockResolvedValue(ran(409, { error: 'handle-taken' }));
		await expect(saveProfile(input)).rejects.toMatchObject({ code: 'taken' });
	});

	it('hands back the fields the function refused', async () => {
		fake.createExecution.mockResolvedValue(
			ran(400, { error: 'invalid', problems: { handle: 'handle-chars' } })
		);
		await expect(saveProfile(input)).rejects.toMatchObject({
			code: 'invalid',
			problems: { handle: 'handle-chars' }
		});
	});
});
