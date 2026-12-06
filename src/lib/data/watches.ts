import { WATCHES_MAX } from '#lib/limits.ts';
import { stationIdOf } from '#lib/station.ts';
import { ID, Permission, Query, Role } from 'appwrite';
import { PLACE_KEY_MAX } from '../limits.ts';
import { rowsByIds } from './byIds.ts';
import { tablesDB } from './client.ts';
import { DataError, toDataError } from './errors.ts';
import { DATABASE_ID, TABLES } from './ids.ts';
import type { StationRow, WatchRow } from './types.ts';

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

/** A place you watch, named, with the watch row that stops watching it (`unwatch(rowId)`). */
export type WatchedPlace = {
	rowId: string;
	place: string;
	/** The station's name, or the sky's; null when neither can say (a station closed or no longer yours to read). */
	name: string | null;
	/** When you started watching it. */
	since: string;
};

/**
 * The places you watch, oldest first, each with its name: a station's from
 * its row (one read for all of them), any other place's from `nameOf`, the
 * sky's names (the engine's describe(key)?.name).
 */
export async function listWatchedPlaces(
	nameOf: (key: string) => string | null
): Promise<WatchedPlace[]> {
	const rows = await listWatches();
	const stationIds = rows.map((r) => stationIdOf(r.place)).filter((id): id is string => !!id);
	let stations = new Map<string, string>();
	if (stationIds.length > 0) {
		try {
			const found = await rowsByIds<StationRow>(TABLES.stations, stationIds);
			stations = new Map(found.map((s) => [s.$id, s.name]));
		} catch (e) {
			throw toDataError(e);
		}
	}
	return rows.map((r) => {
		const stationId = stationIdOf(r.place);
		const name = stationId ? (stations.get(stationId) ?? null) : nameOf(r.place);
		return { rowId: r.$id, place: r.place, name, since: r.$createdAt };
	});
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
