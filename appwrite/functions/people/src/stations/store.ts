// The tables Fn people /stations reads and writes in TablesDB (profiles read only;
// stations and their member rows; the notes, replies and links on a station's
// board, whose reads it rewrites) and the photos bucket in Storage, behind the
// small store handler.ts asks for. A missing row is null, and so is a create
// under an id that is taken (409); a board row or photo gone while its reads
// are rewritten is taken as done; anything else is thrown as it came.
import { AppwriteException, Query } from 'node-appwrite';
import type { Storage, TablesDB } from 'node-appwrite';
import { BOARD_PAGE, type BoardTable, type StationsStore, type StoredRow } from './handler.ts';

// The same ids as src/lib/data/ids.ts (a test holds them equal).
const DATABASE = 'syokspace';
export const PROFILES = { databaseId: DATABASE, tableId: 'profiles' } as const;
export const STATIONS = { databaseId: DATABASE, tableId: 'stations' } as const;
export const MEMBERS = { databaseId: DATABASE, tableId: 'station_members' } as const;
export const BOARD = {
	notes: { databaseId: DATABASE, tableId: 'notes' },
	replies: { databaseId: DATABASE, tableId: 'replies' },
	links: { databaseId: DATABASE, tableId: 'links' }
} as const;
export const PHOTOS = { bucketId: 'photos' } as const;

/** Stations read when counting a founder's: more than STATIONS_FOUNDED_MAX. */
const FOUNDED_READ = 25;
/** Member rows read at once: more than STATION_MAX_MEMBERS, so every row comes back. */
const MEMBERS_READ = 100;

export type StationsTables = Pick<
	TablesDB,
	'listRows' | 'getRow' | 'createRow' | 'updateRow' | 'deleteRow'
>;
export type StationsFiles = Pick<Storage, 'updateFile'>;

type Where = { databaseId: string; tableId: string };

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

export function stationsStore(tables: StationsTables, files: StationsFiles): StationsStore {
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
	const list = async (where: Where, queries: string[]) =>
		(await tables.listRows({ ...where, queries, total: false })).rows as StoredRow[];

	return {
		getProfile: (userId) => get(PROFILES, userId),
		getStation: (id) => get(STATIONS, id),
		createStation: (id, data, permissions) => createUnder(STATIONS, id, data, permissions),
		async deleteStation(id) {
			await tables.deleteRow({ ...STATIONS, rowId: id });
		},
		async setStationReads(id, permissions) {
			await tables.updateRow({ ...STATIONS, rowId: id, permissions });
		},
		async setFounder(id, founderId) {
			await tables.updateRow({ ...STATIONS, rowId: id, data: { founderId } });
		},
		stationsFoundedBy: (userId) =>
			list(STATIONS, [
				Query.equal('founderId', userId),
				Query.orderAsc('$createdAt'),
				Query.limit(FOUNDED_READ)
			]),
		getMember: (id) => get(MEMBERS, id),
		membersOf: (stationId) =>
			list(MEMBERS, [
				Query.equal('stationId', stationId),
				Query.orderAsc('$createdAt'),
				Query.limit(MEMBERS_READ)
			]),
		createMember: (id, data, permissions) => createUnder(MEMBERS, id, data, permissions),
		async updateMember(id, { data, permissions }) {
			return await tables.updateRow({
				...MEMBERS,
				rowId: id,
				...(data ? { data } : {}),
				...(permissions ? { permissions } : {})
			});
		},
		async deleteMember(id) {
			await tables.deleteRow({ ...MEMBERS, rowId: id });
		},
		setMemberReads: (id, permissions) =>
			goneIsDone(tables.updateRow({ ...MEMBERS, rowId: id, permissions })),
		boardPage: (table: BoardTable, column, values, after) =>
			list(BOARD[table], [
				Query.equal(column, values),
				Query.orderAsc('$id'),
				Query.limit(BOARD_PAGE),
				...(after === null ? [] : [Query.cursorAfter(after)])
			]),
		setBoardReads: (table, id, permissions) =>
			goneIsDone(tables.updateRow({ ...BOARD[table], rowId: id, permissions })),
		setPhotoReads: (id, permissions) =>
			goneIsDone(files.updateFile({ ...PHOTOS, fileId: id, permissions }))
	};
}
