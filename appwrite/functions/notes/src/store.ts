// The notes, replies and links tables in TablesDB (and the stations and their
// members, read only) and the photos bucket in Storage, behind the small store
// handler.ts asks for. A missing row or file
// is null, and so is a note or link whose id is taken (409); a delete of a row
// or file already gone is done; anything else is thrown as it came.
import { AppwriteException, ID, Query } from 'node-appwrite';
import type { Storage, TablesDB } from 'node-appwrite';
import type { NotesStore, StoredFile, StoredRow } from './handler.ts';

// The same ids as src/lib/data/ids.ts (a test holds them equal).
export const NOTES = { databaseId: 'syokspace', tableId: 'notes' } as const;
export const REPLIES = { databaseId: 'syokspace', tableId: 'replies' } as const;
export const LINKS = { databaseId: 'syokspace', tableId: 'links' } as const;
export const STATIONS = { databaseId: 'syokspace', tableId: 'stations' } as const;
export const STATION_MEMBERS = { databaseId: 'syokspace', tableId: 'station_members' } as const;
export const PHOTOS = { bucketId: 'photos' } as const;
/** Records of notes posted (D-046): no permissions, so only the function's key reads them. */
export const POSTS = { databaseId: 'syokspace', tableId: 'posts' } as const;

/** Member rows read at once: more than STATION_MAX_MEMBERS, so every row comes back. */
const MEMBERS_READ = 100;

/** More than LINKS_PER_NOTE, so a note somehow past the limit still shows as full. */
const LINKS_READ = 25;

/** Rows read at once when reading all of the replies or links on a note. */
export const PAGE = 100;

export type NotesTables = Pick<
	TablesDB,
	'listRows' | 'getRow' | 'createRow' | 'updateRow' | 'deleteRow'
>;
export type NotesFiles = Pick<Storage, 'getFile' | 'updateFile' | 'deleteFile'>;

const isMissing = (e: unknown) => e instanceof AppwriteException && e.code === 404;
/** row_already_exists: a row with the requested id is there. */
const isTaken = (e: unknown) => e instanceof AppwriteException && e.code === 409;

async function orNull<T>(read: Promise<T>): Promise<T | null> {
	try {
		return await read;
	} catch (e) {
		if (isMissing(e)) return null;
		throw e;
	}
}

async function goneIsDone(write: Promise<unknown>): Promise<void> {
	try {
		await write;
	} catch (e) {
		if (!isMissing(e)) throw e;
	}
}

/** Writes a row under this id, or gives null when the id is taken. */
async function createUnder(
	tables: NotesTables,
	where: typeof NOTES | typeof LINKS | typeof POSTS,
	rowId: string,
	data: object,
	permissions: string[]
): Promise<StoredRow | null> {
	try {
		return await tables.createRow({ ...where, rowId, data, permissions });
	} catch (e) {
		if (isTaken(e)) return null;
		throw e;
	}
}

export function notesStore(tables: NotesTables, files: NotesFiles): NotesStore {
	/** Every row whose column holds this value, a page at a time in id order. */
	const all = async (where: typeof REPLIES | typeof LINKS, column: string, value: string) => {
		const out: StoredRow[] = [];
		let after: string | null = null;
		for (;;) {
			const queries: string[] = [
				Query.equal(column, value),
				Query.orderAsc('$id'),
				Query.limit(PAGE),
				...(after === null ? [] : [Query.cursorAfter(after)])
			];
			const rows = (await tables.listRows({ ...where, queries, total: false })).rows as StoredRow[];
			out.push(...rows);
			if (rows.length < PAGE) return out;
			after = rows[rows.length - 1].$id;
		}
	};
	return {
		async recentNotesBy(authorId, since, limit) {
			const list = await tables.listRows({
				...NOTES,
				queries: [
					Query.equal('authorId', authorId),
					Query.createdAfter(since),
					Query.orderDesc('$createdAt'),
					Query.limit(limit)
				],
				total: false
			});
			return list.rows;
		},
		async recentPostsBy(writerId, since, limit) {
			const list = await tables.listRows({
				...POSTS,
				queries: [
					Query.equal('writerId', writerId),
					Query.equal('kind', 'note'),
					Query.createdAfter(since),
					Query.orderDesc('$createdAt'),
					Query.limit(limit)
				],
				total: false
			});
			return list.rows;
		},
		getPost: (id) => orNull(tables.getRow({ ...POSTS, rowId: id }) as Promise<StoredRow>),
		createPost: (id, data) => createUnder(tables, POSTS, id, data, []),
		deletePost: (id) => goneIsDone(tables.deleteRow({ ...POSTS, rowId: id })),
		async prunePosts(writerId, before) {
			const { rows } = await tables.listRows({
				...POSTS,
				queries: [
					Query.equal('writerId', writerId),
					Query.equal('kind', 'note'),
					Query.createdBefore(before),
					Query.limit(PAGE)
				],
				total: false
			});
			for (const row of rows) await goneIsDone(tables.deleteRow({ ...POSTS, rowId: row.$id }));
		},
		getNote: (id) => orNull(tables.getRow({ ...NOTES, rowId: id }) as Promise<StoredRow>),
		createNote: (id, data, permissions) => createUnder(tables, NOTES, id, data, permissions),
		deleteNote: (id) => goneIsDone(tables.deleteRow({ ...NOTES, rowId: id })),
		async updateNote(id, data) {
			await tables.updateRow({ ...NOTES, rowId: id, data });
		},
		getReply: (id) => orNull(tables.getRow({ ...REPLIES, rowId: id }) as Promise<StoredRow>),
		repliesTo: (noteId) => all(REPLIES, 'noteId', noteId),
		deleteReply: (id) => goneIsDone(tables.deleteRow({ ...REPLIES, rowId: id })),
		linksTo: (noteId) => all(LINKS, 'toNoteId', noteId),
		createReply: (data, permissions) =>
			tables.createRow({
				...REPLIES,
				rowId: ID.unique(),
				data,
				permissions
			}),
		async linksFrom(noteId) {
			const list = await tables.listRows({
				...LINKS,
				queries: [Query.equal('fromNoteId', noteId), Query.limit(LINKS_READ)],
				total: false
			});
			return list.rows;
		},
		getLink: (id) => orNull(tables.getRow({ ...LINKS, rowId: id }) as Promise<StoredRow>),
		createLink: (id, data, permissions) => createUnder(tables, LINKS, id, data, permissions),
		deleteLink: (id) => goneIsDone(tables.deleteRow({ ...LINKS, rowId: id })),
		async setReads(table, id, permissions) {
			try {
				await tables.updateRow({
					...(table === 'notes' ? NOTES : REPLIES),
					rowId: id,
					permissions
				});
			} catch (e) {
				if (!isMissing(e)) throw e;
			}
		},
		getStation: (id) => orNull(tables.getRow({ ...STATIONS, rowId: id }) as Promise<StoredRow>),
		async membersOf(stationId) {
			const list = await tables.listRows({
				...STATION_MEMBERS,
				queries: [Query.equal('stationId', stationId), Query.limit(MEMBERS_READ)],
				total: false
			});
			return list.rows;
		},
		async getPhoto(id) {
			const file = await orNull(files.getFile({ ...PHOTOS, fileId: id }));
			return file
				? ({ $id: file.$id, name: file.name, $permissions: file.$permissions } satisfies StoredFile)
				: null;
		},
		async updatePhoto(id, { name, permissions }) {
			await files.updateFile({ ...PHOTOS, fileId: id, name, permissions });
		},
		deletePhoto: (id) => goneIsDone(files.deleteFile({ ...PHOTOS, fileId: id }))
	};
}
