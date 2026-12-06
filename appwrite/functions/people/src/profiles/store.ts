// The profiles table in TablesDB, behind the small store handler.ts asks for.
// A 409 (the unique index on handle, or a row id already taken) becomes a
// ConflictError; a missing row is null; anything else is thrown as it came.
import { AppwriteException } from 'node-appwrite';
import type { TablesDB } from 'node-appwrite';
import { ConflictError, type ProfileStore, type StoredProfile } from './handler.ts';

/** Where profiles live: the same ids as src/lib/data/ids.ts (a test holds them equal). */
export const PROFILES = { databaseId: 'syokspace', tableId: 'profiles' } as const;

export type ProfileTables = Pick<TablesDB, 'getRow' | 'createRow' | 'updateRow'>;

const isStatus = (e: unknown, code: number) => e instanceof AppwriteException && e.code === code;

async function orConflict(write: Promise<StoredProfile>): Promise<StoredProfile> {
	try {
		return await write;
	} catch (e) {
		if (isStatus(e, 409)) throw new ConflictError({ cause: e });
		throw e;
	}
}

export function tablesStore(tables: ProfileTables): ProfileStore {
	return {
		async get(id) {
			try {
				return await tables.getRow({ ...PROFILES, rowId: id });
			} catch (e) {
				if (isStatus(e, 404)) return null;
				throw e;
			}
		},
		create: (id, data, permissions) =>
			orConflict(tables.createRow({ ...PROFILES, rowId: id, data, permissions })),
		update: (id, data) => orConflict(tables.updateRow({ ...PROFILES, rowId: id, data }))
	};
}
