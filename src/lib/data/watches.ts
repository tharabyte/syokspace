import { WATCHES_MAX } from '#lib/limits.ts';
import { ID, Permission, Query, Role } from 'appwrite';
import { PLACE_KEY_MAX } from '../limits.ts';
import { tablesDB } from './client.ts';
import { DataError, toDataError } from './errors.ts';
import { DATABASE_ID, TABLES } from './ids.ts';
import type { WatchRow } from './types.ts';

// Watching a place: the one table people write straight from the browser
// (docs/data-model.md). A row holds only the place; it is yours because its
// permissions name you alone, so nobody else can read or remove it.

/** Watches read at once: far more places than anyone watches. */
/** All of a person's watches are read at once: as many as they may have. */
export const WATCHES_READ = WATCHES_MAX;

const WATCHES = { databaseId: DATABASE_ID, tableId: TABLES.watches };

/** The places you watch, oldest first. */
export async function listWatches(): Promise<WatchRow[]> {
	try {
		const list = await tablesDB.listRows<WatchRow>({
			...WATCHES,
			queries: [Query.orderAsc('$createdAt'), Query.limit(WATCHES_READ)]
		});
		return list.rows;
	} catch (e) {
		throw toDataError(e);
	}
}

/** Starts watching a place: a row only `userId` (you) can read and remove. */
export async function watchPlace(place: string, userId: string): Promise<WatchRow> {
	if (place.length === 0 || place.length > PLACE_KEY_MAX) throw new DataError('invalid');
	try {
		return await tablesDB.createRow<WatchRow>({
			...WATCHES,
			rowId: ID.unique(),
			data: { place },
			permissions: [Permission.read(Role.user(userId)), Permission.delete(Role.user(userId))]
		});
	} catch (e) {
		throw toDataError(e);
	}
}

/** Stops watching: deletes that watch. One already gone counts as done. */
export async function unwatch(rowId: string): Promise<void> {
	try {
		await tablesDB.deleteRow({ ...WATCHES, rowId });
	} catch (e) {
		const error = toDataError(e);
		if (error.code !== 'not-found') throw error;
	}
}
