import { AppwriteException, Permission, Query, Role } from 'node-appwrite';
import { describe, expect, it } from 'vitest';
import { BUCKETS, DATABASE_ID, TABLES } from '../../../../../src/lib/data/ids.ts';
import { ownerDelete, readFor } from './handler.ts';
import {
	BODIES,
	LETTERS,
	MEMBERS,
	PHOTOS,
	POSTS,
	lettersStore,
	type LettersFiles,
	type LettersTables
} from './store.ts';

const aw = (code: number, type: string) => new AppwriteException('raw server text', code, type);
const row = { $id: 'l-1', $createdAt: '2026-12-06T10:00:00.000+00:00', fromId: 'user-rin' };
const file = { $id: 'pic-1', $permissions: ['read("user:u")'], name: 'photo.jpg', sizeOriginal: 9 };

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
	} as unknown as LettersTables;
	const files = {
		getFile: (p: object) => answer('getFile', p, file),
		updateFile: (p: object) => answer('updateFile', p, file),
		deleteFile: (p: object) => answer('deleteFile', p, {})
	} as unknown as LettersFiles;
	return { store: lettersStore(tables, files), calls };
}

describe('the letters store on TablesDB and Storage', () => {
	it('uses the app database, its tables and the photos bucket', () => {
		expect(LETTERS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.letters });
		expect(BODIES).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.letterBodies });
		expect(MEMBERS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.stationMembers });
		expect(PHOTOS).toEqual({ bucketId: BUCKETS.photos });
	});

	// D-046: records of letters sent, readable by no client.
	it('reads, writes and prunes a writer’s letter records in the posts table', async () => {
		expect(POSTS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.posts });
		const { store, calls } = fakes();
		await store.recentPostsBy('user-rin', '2026-12-05T12:00:00.000Z', 6);
		await store.createPost('draft-l', { writerId: 'user-rin', kind: 'letter' });
		await store.prunePosts('user-rin', '2026-12-05T12:00:00.000Z');
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...POSTS,
					queries: [
						Query.equal('writerId', 'user-rin'),
						Query.equal('kind', 'letter'),
						Query.createdAfter('2026-12-05T12:00:00.000Z'),
						Query.orderDesc('$createdAt'),
						Query.limit(6)
					],
					total: false
				}
			},
			{
				op: 'createRow',
				params: {
					...POSTS,
					rowId: 'draft-l',
					data: { writerId: 'user-rin', kind: 'letter' },
					permissions: []
				}
			},
			{
				op: 'listRows',
				params: {
					...POSTS,
					queries: [
						Query.equal('writerId', 'user-rin'),
						Query.equal('kind', 'letter'),
						Query.createdBefore('2026-12-05T12:00:00.000Z'),
						Query.limit(100)
					],
					total: false
				}
			},
			{ op: 'deleteRow', params: { ...POSTS, rowId: row.$id } }
		]);
		const missing = fakes(aw(404, 'row_not_found')).store;
		expect(await missing.getPost('draft-l')).toBeNull();
		await expect(missing.deletePost('draft-l')).resolves.toBeUndefined();
		const taken = fakes(aw(409, 'row_already_exists')).store;
		expect(await taken.createPost('draft-l', { writerId: 'u', kind: 'letter' })).toBeNull();
	});

	it('writes permissions in the form Appwrite reads them', () => {
		expect(readFor('user-rin')).toBe(Permission.read(Role.user('user-rin')));
		expect(ownerDelete('user-rin')).toBe(Permission.delete(Role.user('user-rin')));
	});

	it('reads a station’s people and a writer’s letters since a time, newest first', async () => {
		const { store, calls } = fakes();
		await store.membersOf('st-1');
		await store.recentLettersBy('user-rin', '2026-12-05T12:00:00.000Z', 5);
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...MEMBERS,
					queries: [Query.equal('stationId', 'st-1'), Query.limit(100)],
					total: false
				}
			},
			{
				op: 'listRows',
				params: {
					...LETTERS,
					queries: [
						Query.equal('fromId', 'user-rin'),
						Query.createdAfter('2026-12-05T12:00:00.000Z'),
						Query.orderDesc('$createdAt'),
						Query.limit(5)
					],
					total: false
				}
			}
		]);
	});

	it('reads, writes, changes and deletes envelopes and bodies by id', async () => {
		const { store, calls } = fakes();
		const env = { stationId: 's', fromId: 'a', toId: 'b', opensAt: 't', openedAt: null };
		const words = { letterId: 'l-1', text: 'Hi', photoId: null };
		await store.getLetter('l-1');
		await store.createLetter('l-1', env, [readFor('a'), readFor('b')]);
		await store.updateLetter('l-1', { openedAt: 't2' });
		await store.deleteLetter('l-1');
		await store.getBody('l-1');
		await store.createBody('l-1', words, [readFor('a')]);
		await store.updateBody('l-1', { permissions: [readFor('a'), readFor('b')] });
		await store.updateBody('l-1', { data: { text: 'Hey' } });
		await store.deleteBody('l-1');
		expect(calls).toEqual([
			{ op: 'getRow', params: { ...LETTERS, rowId: 'l-1' } },
			{
				op: 'createRow',
				params: { ...LETTERS, rowId: 'l-1', data: env, permissions: [readFor('a'), readFor('b')] }
			},
			{ op: 'updateRow', params: { ...LETTERS, rowId: 'l-1', data: { openedAt: 't2' } } },
			{ op: 'deleteRow', params: { ...LETTERS, rowId: 'l-1' } },
			{ op: 'getRow', params: { ...BODIES, rowId: 'l-1' } },
			{
				op: 'createRow',
				params: { ...BODIES, rowId: 'l-1', data: words, permissions: [readFor('a')] }
			},
			{
				op: 'updateRow',
				params: { ...BODIES, rowId: 'l-1', permissions: [readFor('a'), readFor('b')] }
			},
			{ op: 'updateRow', params: { ...BODIES, rowId: 'l-1', data: { text: 'Hey' } } },
			{ op: 'deleteRow', params: { ...BODIES, rowId: 'l-1' } }
		]);
	});

	it('gives null for a missing row, or a create under a taken id', async () => {
		const missing = fakes(aw(404, 'row_not_found')).store;
		expect(await missing.getLetter('x')).toBeNull();
		expect(await missing.getBody('x')).toBeNull();
		const taken = fakes(aw(409, 'row_already_exists')).store;
		expect(await taken.createLetter('x', {} as never, [])).toBeNull();
		expect(await taken.createBody('x', {} as never, [])).toBeNull();
	});

	it('reads, renames and deletes a photo; one gone is null, and deleting it is done', async () => {
		const { store, calls } = fakes();
		expect(await store.getPhoto('pic-1')).toEqual({
			$id: 'pic-1',
			name: 'photo.jpg',
			$permissions: ['read("user:u")']
		});
		await store.updatePhoto('pic-1', { name: 'n.jpg', permissions: [readFor('a')] });
		await store.deletePhoto('pic-1');
		expect(calls).toEqual([
			{ op: 'getFile', params: { ...PHOTOS, fileId: 'pic-1' } },
			{
				op: 'updateFile',
				params: { ...PHOTOS, fileId: 'pic-1', name: 'n.jpg', permissions: [readFor('a')] }
			},
			{ op: 'deleteFile', params: { ...PHOTOS, fileId: 'pic-1' } }
		]);
		const gone = fakes(aw(404, 'storage_file_not_found')).store;
		expect(await gone.getPhoto('pic-1')).toBeNull();
		await expect(gone.deletePhoto('pic-1')).resolves.toBeUndefined();
	});

	it('passes any other failure through', async () => {
		const failure = aw(500, 'general_server_error');
		const { store } = fakes(failure);
		await expect(store.getLetter('l-1')).rejects.toBe(failure);
		await expect(store.deletePhoto('pic-1')).rejects.toBe(failure);
		await expect(store.createBody('l-1', {} as never, [])).rejects.toBe(failure);
	});
});
