// The notes, replies and links tables in TablesDB and the photos bucket in
// Storage, behind the small store handler.ts asks for. A missing row or file
// is null, and so is a note or link whose id is taken (409); anything else is
// thrown as it came.
import { AppwriteException, ID, Query } from 'node-appwrite';
import type { Storage, TablesDB } from 'node-appwrite';
import type { NotesStore, StoredFile, StoredRow } from './handler.ts';

// The same ids as src/lib/data/ids.ts (a test holds them equal).
export const NOTES = { databaseId: 'syokspace', tableId: 'notes' } as const;
export const REPLIES = { databaseId: 'syokspace', tableId: 'replies' } as const;
export const LINKS = { databaseId: 'syokspace', tableId: 'links' } as const;
export const PHOTOS = { bucketId: 'photos' } as const;

/** More than LINKS_PER_NOTE, so a note somehow past the limit still shows as full. */
const LINKS_READ = 25;

export type NotesTables = Pick<TablesDB, 'listRows' | 'getRow' | 'createRow' | 'deleteRow'>;
export type NotesFiles = Pick<Storage, 'getFile' | 'updateFile'>;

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

/** Writes a row under this id, or gives null when the id is taken. */
async function createUnder(
	tables: NotesTables,
	where: typeof NOTES | typeof LINKS,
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
		getNote: (id) => orNull(tables.getRow({ ...NOTES, rowId: id }) as Promise<StoredRow>),
		createNote: (id, data, permissions) => createUnder(tables, NOTES, id, data, permissions),
		async deleteNote(id) {
			await tables.deleteRow({ ...NOTES, rowId: id });
		},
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
		async deleteLink(id) {
			await tables.deleteRow({ ...LINKS, rowId: id });
		},
		async getPhoto(id) {
			const file = await orNull(files.getFile({ ...PHOTOS, fileId: id }));
			return file
				? ({ $id: file.$id, name: file.name, $permissions: file.$permissions } satisfies StoredFile)
				: null;
		},
		async updatePhoto(id, { name, permissions }) {
			await files.updateFile({ ...PHOTOS, fileId: id, name, permissions });
		}
	};
}
