// The tables Fn people /letters reads and writes in TablesDB (station members read
// only; letter envelopes and bodies) and the photos bucket in Storage, behind
// the small store handler.ts asks for. A missing row or file is null, and so
// is a create under an id that is taken (409); a photo already gone counts as
// deleted; anything else is thrown as it came.
import { AppwriteException, Query } from 'node-appwrite';
import type { Storage, TablesDB } from 'node-appwrite';
import type { LettersStore, StoredFile, StoredRow } from './handler.ts';

// The same ids as src/lib/data/ids.ts (a test holds them equal).
const DATABASE = 'syokspace';
export const LETTERS = { databaseId: DATABASE, tableId: 'letters' } as const;
export const BODIES = { databaseId: DATABASE, tableId: 'letter_bodies' } as const;
export const MEMBERS = { databaseId: DATABASE, tableId: 'station_members' } as const;
export const PHOTOS = { bucketId: 'photos' } as const;
/** Records of letters sent (D-046): no permissions, so only the function's key reads them. */
export const POSTS = { databaseId: DATABASE, tableId: 'posts' } as const;
/** Old records deleted per letter sent. */
const PRUNE_PAGE = 100;

/** Member rows read at once: more than STATION_MAX_MEMBERS, so every row comes back. */
const MEMBERS_READ = 100;

export type LettersTables = Pick<
	TablesDB,
	'listRows' | 'getRow' | 'createRow' | 'updateRow' | 'deleteRow'
>;
export type LettersFiles = Pick<Storage, 'getFile' | 'updateFile' | 'deleteFile'>;

type Where = typeof LETTERS | typeof BODIES | typeof POSTS;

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

export function lettersStore(tables: LettersTables, files: LettersFiles): LettersStore {
	const get = (where: Where, rowId: string) =>
		orNull(tables.getRow({ ...where, rowId }) as Promise<StoredRow>);
	const createUnder = async (where: Where, rowId: string, data: object, permissions: string[]) => {
		try {
			return (await tables.createRow({ ...where, rowId, data, permissions })) as StoredRow;
		} catch (e) {
			if (isTaken(e)) return null;
			throw e;
		}
	};
	const list = async (where: Where | typeof MEMBERS, queries: string[]) =>
		(await tables.listRows({ ...where, queries, total: false })).rows as StoredRow[];

	return {
		membersOf: (stationId) =>
			list(MEMBERS, [Query.equal('stationId', stationId), Query.limit(MEMBERS_READ)]),
		recentLettersBy: (fromId, since, limit) =>
			list(LETTERS, [
				Query.equal('fromId', fromId),
				Query.createdAfter(since),
				Query.orderDesc('$createdAt'),
				Query.limit(limit)
			]),
		recentPostsBy: (writerId, since, limit) =>
			list(POSTS, [
				Query.equal('writerId', writerId),
				Query.equal('kind', 'letter'),
				Query.createdAfter(since),
				Query.orderDesc('$createdAt'),
				Query.limit(limit)
			]),
		getPost: (id) => get(POSTS, id),
		createPost: (id, data) => createUnder(POSTS, id, data, []),
		async deletePost(id) {
			try {
				await tables.deleteRow({ ...POSTS, rowId: id });
			} catch (e) {
				if (!isMissing(e)) throw e;
			}
		},
		async prunePosts(writerId, before) {
			const old = await list(POSTS, [
				Query.equal('writerId', writerId),
				Query.equal('kind', 'letter'),
				Query.createdBefore(before),
				Query.limit(PRUNE_PAGE)
			]);
			for (const { $id } of old) {
				try {
					await tables.deleteRow({ ...POSTS, rowId: $id });
				} catch (e) {
					if (!isMissing(e)) throw e;
				}
			}
		},
		getLetter: (id) => get(LETTERS, id),
		createLetter: (id, data, permissions) => createUnder(LETTERS, id, data, permissions),
		async updateLetter(id, data) {
			return await tables.updateRow({ ...LETTERS, rowId: id, data });
		},
		async deleteLetter(id) {
			await tables.deleteRow({ ...LETTERS, rowId: id });
		},
		getBody: (id) => get(BODIES, id),
		createBody: (id, data, permissions) => createUnder(BODIES, id, data, permissions),
		async updateBody(id, { data, permissions }) {
			return await tables.updateRow({
				...BODIES,
				rowId: id,
				...(data ? { data } : {}),
				...(permissions ? { permissions } : {})
			});
		},
		async deleteBody(id) {
			await tables.deleteRow({ ...BODIES, rowId: id });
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
		async deletePhoto(id) {
			try {
				await files.deleteFile({ ...PHOTOS, fileId: id });
			} catch (e) {
				if (!isMissing(e)) throw e;
			}
		}
	};
}
