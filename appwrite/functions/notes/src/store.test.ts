import { AppwriteException, Permission, Query, Role } from 'node-appwrite';
import { describe, expect, it } from 'vitest';
import { BUCKETS, DATABASE_ID, TABLES } from '../../../../src/lib/data/ids.ts';
import { PUBLIC_READ, ownerDelete } from './handler.ts';
import {
	LINKS,
	NOTES,
	PAGE,
	PHOTOS,
	POSTS,
	REPLIES,
	STATIONS,
	STATION_MEMBERS,
	notesStore,
	type NotesFiles,
	type NotesTables
} from './store.ts';

const aw = (code: number, type: string) => new AppwriteException('raw server text', code, type);
const row = { $id: 'note-a', $createdAt: '2026-12-06T10:00:00.000+00:00', authorId: 'user-rin' };
const file = { $id: 'pic-1', $permissions: ['read("any")'], name: 'photo.jpg' };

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
	} as unknown as NotesTables;
	const files = {
		getFile: (p: object) => answer('getFile', p, file),
		updateFile: (p: object) => answer('updateFile', p, file),
		deleteFile: (p: object) => answer('deleteFile', p, {})
	} as unknown as NotesFiles;
	return { store: notesStore(tables, files), calls };
}

describe('the notes store on TablesDB and Storage', () => {
	it('uses the app database, its tables and the photos bucket', () => {
		expect(NOTES).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.notes });
		expect(REPLIES).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.replies });
		expect(LINKS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.links });
		expect(STATIONS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.stations });
		expect(STATION_MEMBERS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.stationMembers });
		expect(PHOTOS).toEqual({ bucketId: BUCKETS.photos });
	});

	it('writes permissions in the form Appwrite reads them', () => {
		expect(PUBLIC_READ).toBe(Permission.read(Role.any()));
		expect(ownerDelete('user-rin')).toBe(Permission.delete(Role.user('user-rin')));
	});

	it('finds an author’s notes since a time, newest first, without counting them all', async () => {
		const { store, calls } = fakes();
		expect(await store.recentNotesBy('user-rin', '2026-12-05T12:00:00.000Z', 5)).toEqual([row]);
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...NOTES,
					queries: [
						Query.equal('authorId', 'user-rin'),
						Query.createdAfter('2026-12-05T12:00:00.000Z'),
						Query.orderDesc('$createdAt'),
						Query.limit(5)
					],
					total: false
				}
			}
		]);
	});

	// D-046: records of notes posted, readable by no client.
	it('reads a writer’s note records since a time, newest first, from the posts table', async () => {
		expect(POSTS).toEqual({ databaseId: DATABASE_ID, tableId: TABLES.posts });
		const { store, calls } = fakes();
		expect(await store.recentPostsBy('user-rin', '2026-12-05T12:00:00.000Z', 6)).toEqual([row]);
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...POSTS,
					queries: [
						Query.equal('writerId', 'user-rin'),
						Query.equal('kind', 'note'),
						Query.createdAfter('2026-12-05T12:00:00.000Z'),
						Query.orderDesc('$createdAt'),
						Query.limit(6)
					],
					total: false
				}
			}
		]);
	});

	it('writes a record under the note’s id with no permissions at all, null when taken', async () => {
		const { store, calls } = fakes();
		await store.createPost('draft-1', { writerId: 'user-rin', kind: 'note' });
		expect(calls).toEqual([
			{
				op: 'createRow',
				params: {
					...POSTS,
					rowId: 'draft-1',
					data: { writerId: 'user-rin', kind: 'note' },
					permissions: []
				}
			}
		]);
		const taken = fakes(aw(409, 'row_already_exists')).store;
		expect(await taken.createPost('draft-1', { writerId: 'u', kind: 'note' })).toBeNull();
		expect(await fakes(aw(404, 'row_not_found')).store.getPost('draft-1')).toBeNull();
		await expect(
			fakes(aw(404, 'row_not_found')).store.deletePost('draft-1')
		).resolves.toBeUndefined();
	});

	it('prunes a page of a writer’s note records made before a time', async () => {
		const { store, calls } = fakes();
		await store.prunePosts('user-rin', '2026-12-05T12:00:00.000Z');
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...POSTS,
					queries: [
						Query.equal('writerId', 'user-rin'),
						Query.equal('kind', 'note'),
						Query.createdBefore('2026-12-05T12:00:00.000Z'),
						Query.limit(PAGE)
					],
					total: false
				}
			},
			{ op: 'deleteRow', params: { ...POSTS, rowId: row.$id } }
		]);
	});

	it('reads a note by id, and gives null for a missing one', async () => {
		const { store, calls } = fakes();
		expect(await store.getNote('note-a')).toEqual(row);
		expect(calls).toEqual([{ op: 'getRow', params: { ...NOTES, rowId: 'note-a' } }]);
		expect(await fakes(aw(404, 'row_not_found')).store.getNote('note-a')).toBeNull();
	});

	it('creates a reply under a new id with the permissions it is given', async () => {
		const { store, calls } = fakes();
		const reply = { noteId: 'note-a', authorId: 'u', text: 'Hi' };
		await store.createReply(reply, [PUBLIC_READ]);
		const params = calls[0].params as { rowId: string };
		expect(calls.map((x) => x.op)).toEqual(['createRow']);
		expect(params).toEqual({
			...REPLIES,
			rowId: params.rowId,
			data: reply,
			permissions: [PUBLIC_READ]
		});
		expect(params.rowId).toMatch(/^[a-z0-9]{20}$/);
	});

	it('creates a note and a link under the id it is given', async () => {
		const { store, calls } = fakes();
		const note = { authorId: 'u', place: 'star:0', placeName: 'Sun', text: 'Hi', photoId: null };
		const link = { fromNoteId: 'note-a', toNoteId: null, toPlace: 'star:0', authorId: 'u' };
		expect(await store.createNote('draft-1', note, [PUBLIC_READ])).toEqual(row);
		expect(await store.createLink('p0123', link, [PUBLIC_READ])).toEqual(row);
		expect(calls).toEqual([
			{
				op: 'createRow',
				params: { ...NOTES, rowId: 'draft-1', data: note, permissions: [PUBLIC_READ] }
			},
			{
				op: 'createRow',
				params: { ...LINKS, rowId: 'p0123', data: link, permissions: [PUBLIC_READ] }
			}
		]);
	});

	it('gives null when a note or link with that id is already there (409)', async () => {
		const { store } = fakes(aw(409, 'row_already_exists'));
		const note = { authorId: 'u', place: 'star:0', placeName: 'Sun', text: 'Hi', photoId: null };
		const link = { fromNoteId: 'note-a', toNoteId: null, toPlace: 'star:0', authorId: 'u' };
		expect(await store.createNote('draft-1', note, [PUBLIC_READ])).toBeNull();
		expect(await store.createLink('p0123', link, [PUBLIC_READ])).toBeNull();
	});

	it('deletes a note by id', async () => {
		const { store, calls } = fakes();
		await store.deleteNote('note-a');
		expect(calls).toEqual([{ op: 'deleteRow', params: { ...NOTES, rowId: 'note-a' } }]);
	});

	it('reads a link by id, null for a missing one, and deletes one', async () => {
		const { store, calls } = fakes();
		expect(await store.getLink('p0123')).toEqual(row);
		await store.deleteLink('p0123');
		expect(calls).toEqual([
			{ op: 'getRow', params: { ...LINKS, rowId: 'p0123' } },
			{ op: 'deleteRow', params: { ...LINKS, rowId: 'p0123' } }
		]);
		expect(await fakes(aw(404, 'row_not_found')).store.getLink('p0123')).toBeNull();
	});

	it('lists the links from a note, enough to see past the limit', async () => {
		const { store, calls } = fakes();
		expect(await store.linksFrom('note-a')).toEqual([row]);
		expect(calls).toEqual([
			{
				op: 'listRows',
				params: {
					...LINKS,
					queries: [Query.equal('fromNoteId', 'note-a'), Query.limit(25)],
					total: false
				}
			}
		]);
	});

	it('reads a photo’s id and permissions, and gives null for a missing one', async () => {
		const { store, calls } = fakes();
		expect(await store.getPhoto('pic-1')).toEqual({
			$id: 'pic-1',
			name: 'photo.jpg',
			$permissions: ['read("any")']
		});
		expect(calls).toEqual([{ op: 'getFile', params: { ...PHOTOS, fileId: 'pic-1' } }]);
		expect(await fakes(aw(404, 'storage_file_not_found')).store.getPhoto('pic-1')).toBeNull();
	});

	it('replaces a photo’s name and permissions', async () => {
		const { store, calls } = fakes();
		await store.updatePhoto('pic-1', { name: 'note-x.jpg', permissions: [PUBLIC_READ] });
		expect(calls).toEqual([
			{
				op: 'updateFile',
				params: { ...PHOTOS, fileId: 'pic-1', name: 'note-x.jpg', permissions: [PUBLIC_READ] }
			}
		]);
	});

	it('reads a station by id, null for a missing one, and all of a station’s member rows', async () => {
		const { store, calls } = fakes();
		expect(await store.getStation('st-1')).toEqual(row);
		expect(await store.membersOf('st-1')).toEqual([row]);
		expect(calls).toEqual([
			{ op: 'getRow', params: { ...STATIONS, rowId: 'st-1' } },
			{
				op: 'listRows',
				params: {
					...STATION_MEMBERS,
					queries: [Query.equal('stationId', 'st-1'), Query.limit(100)],
					total: false
				}
			}
		]);
		expect(await fakes(aw(404, 'row_not_found')).store.getStation('st-1')).toBeNull();
	});

	it('replaces the reads of a note or a reply, taking one already gone as done', async () => {
		const { store, calls } = fakes();
		await store.setReads('notes', 'note-a', [PUBLIC_READ]);
		await store.setReads('replies', 'r-1', [PUBLIC_READ]);
		expect(calls).toEqual([
			{ op: 'updateRow', params: { ...NOTES, rowId: 'note-a', permissions: [PUBLIC_READ] } },
			{ op: 'updateRow', params: { ...REPLIES, rowId: 'r-1', permissions: [PUBLIC_READ] } }
		]);
		await expect(
			fakes(aw(404, 'row_not_found')).store.setReads('notes', 'note-a', [])
		).resolves.toBeUndefined();
		await expect(
			fakes(aw(500, 'general_server_error')).store.setReads('notes', 'note-a', [])
		).rejects.toThrow();
	});

	// D-045: deleting a note reads everything on it and takes what goes, each
	// delete taking a row or file already gone as done, so a run sent again finishes.
	it('reads every reply to a note and every link to it, a page at a time in id order', async () => {
		const page = Array.from({ length: PAGE }, (_, i) => ({
			...row,
			$id: `r${String(i).padStart(3, '0')}`
		}));
		const calls: object[] = [];
		const tables = {
			listRows: (p: { queries: string[] }) => {
				calls.push(p);
				return Promise.resolve({ total: 0, rows: calls.length === 1 ? page : [row] });
			}
		} as unknown as NotesTables;
		const store = notesStore(tables, {} as NotesFiles);
		expect(await store.repliesTo('note-a')).toHaveLength(PAGE + 1);
		expect(calls).toEqual([
			{
				...REPLIES,
				queries: [Query.equal('noteId', 'note-a'), Query.orderAsc('$id'), Query.limit(PAGE)],
				total: false
			},
			{
				...REPLIES,
				queries: [
					Query.equal('noteId', 'note-a'),
					Query.orderAsc('$id'),
					Query.limit(PAGE),
					Query.cursorAfter(page[PAGE - 1].$id)
				],
				total: false
			}
		]);
		const one = fakes();
		expect(await one.store.linksTo('note-a')).toEqual([row]);
		expect(one.calls).toEqual([
			{
				op: 'listRows',
				params: {
					...LINKS,
					queries: [Query.equal('toNoteId', 'note-a'), Query.orderAsc('$id'), Query.limit(PAGE)],
					total: false
				}
			}
		]);
	});

	it('reads a reply by id, and gives null for a missing one', async () => {
		const { store, calls } = fakes();
		expect(await store.getReply('r-1')).toEqual(row);
		expect(calls).toEqual([{ op: 'getRow', params: { ...REPLIES, rowId: 'r-1' } }]);
		expect(await fakes(aw(404, 'row_not_found')).store.getReply('r-1')).toBeNull();
	});

	it('changes a note’s columns in one write', async () => {
		const { store, calls } = fakes();
		await store.updateNote('note-a', { text: '', removed: true });
		expect(calls).toEqual([
			{ op: 'updateRow', params: { ...NOTES, rowId: 'note-a', data: { text: '', removed: true } } }
		]);
	});

	it('deletes a note, a reply, a link and a photo, taking one already gone as done', async () => {
		const { store, calls } = fakes();
		await store.deleteNote('note-a');
		await store.deleteReply('r-1');
		await store.deleteLink('p0123');
		await store.deletePhoto('pic-1');
		expect(calls).toEqual([
			{ op: 'deleteRow', params: { ...NOTES, rowId: 'note-a' } },
			{ op: 'deleteRow', params: { ...REPLIES, rowId: 'r-1' } },
			{ op: 'deleteRow', params: { ...LINKS, rowId: 'p0123' } },
			{ op: 'deleteFile', params: { ...PHOTOS, fileId: 'pic-1' } }
		]);
		const gone = fakes(aw(404, 'row_not_found')).store;
		await expect(gone.deleteNote('note-a')).resolves.toBeUndefined();
		await expect(gone.deleteReply('r-1')).resolves.toBeUndefined();
		await expect(gone.deleteLink('p0123')).resolves.toBeUndefined();
		await expect(gone.deletePhoto('pic-1')).resolves.toBeUndefined();
		const broken = fakes(aw(500, 'general_server_error')).store;
		await expect(broken.deleteReply('r-1')).rejects.toThrow();
		await expect(broken.deletePhoto('pic-1')).rejects.toThrow();
	});

	it('passes any other failure through', async () => {
		const failure = aw(500, 'general_server_error');
		const { store } = fakes(failure);
		await expect(store.getNote('note-a')).rejects.toBe(failure);
		await expect(store.getPhoto('pic-1')).rejects.toBe(failure);
		await expect(store.linksFrom('note-a')).rejects.toBe(failure);
		await expect(store.createNote('draft-1', {} as never, [])).rejects.toBe(failure);
		await expect(store.createLink('p0123', {} as never, [])).rejects.toBe(failure);
	});
});
