// The tables, photos and account Fn people /account removes, behind the small
// store handler.ts asks for: TablesDB and Storage with the run's key, Users
// with the key (users.write) for the account itself, and the caller's own
// session (the run's user JWT) for watches and the presence, which carry no
// user id column: they are read and deleted as the caller, so only their own
// can go (Appwrite refuses a delete on anyone else's). A missing row, file,
// presence or user is null on read and done on delete; anything else is
// thrown as it came.
import { AppwriteException, Query } from 'node-appwrite';
import type { Presences, Storage, TablesDB, Users } from 'node-appwrite';
import type { AccountStore, AccountTable, StoredRow } from './handler.ts';

// The same ids as src/lib/data/ids.ts (a test holds them equal).
const DATABASE = 'syokspace';
export const WATCHES = { databaseId: DATABASE, tableId: 'watches' } as const;
export const PHOTOS = { bucketId: 'photos' } as const;

/** Rows read at once. */
export const PAGE = 100;

/** Where a table lives; the table ids are the names handler.ts uses. */
export const tableOf = (table: AccountTable) => ({ databaseId: DATABASE, tableId: table });

export type AccountTables = Pick<TablesDB, 'listRows' | 'getRow' | 'updateRow' | 'deleteRow'>;
export type AccountFiles = Pick<Storage, 'deleteFile' | 'updateFile'>;
export type AccountUsers = Pick<Users, 'delete'>;
export type CallerTables = Pick<TablesDB, 'listRows' | 'deleteRow'>;
export type AccountPresences = Pick<Presences, 'delete'>;

const isMissing = (e: unknown) => e instanceof AppwriteException && e.code === 404;

async function goneIsDone(write: Promise<unknown>): Promise<void> {
	try {
		await write;
	} catch (e) {
		if (!isMissing(e)) throw e;
	}
}

export function accountStore(clients: {
	tables: AccountTables;
	files: AccountFiles;
	users: AccountUsers;
	/** Acting as the caller, with the run's user JWT. */
	caller: { tables: CallerTables; presences: AccountPresences };
}): AccountStore {
	const { tables, files, users, caller } = clients;
	const list = async (where: { databaseId: string; tableId: string }, queries: string[]) =>
		(await tables.listRows({ ...where, queries, total: false })).rows as StoredRow[];
	return {
		async rowsWhere(table, column, values) {
			if (values.length === 0) return [];
			const out: StoredRow[] = [];
			let after: string | null = null;
			for (;;) {
				const queries = [
					Query.equal(column, values),
					Query.orderAsc('$id'),
					Query.limit(PAGE),
					...(after === null ? [] : [Query.cursorAfter(after)])
				];
				const page = await list(tableOf(table), queries);
				out.push(...page);
				if (page.length < PAGE) return out;
				after = page[page.length - 1].$id;
			}
		},
		async getRow(table, id) {
			try {
				return await tables.getRow({ ...tableOf(table), rowId: id });
			} catch (e) {
				if (isMissing(e)) return null;
				throw e;
			}
		},
		deleteRow: (table, id) => goneIsDone(tables.deleteRow({ ...tableOf(table), rowId: id })),
		updateRow: (table, id, { data, permissions }) =>
			goneIsDone(
				tables.updateRow({
					...tableOf(table),
					rowId: id,
					...(data ? { data } : {}),
					...(permissions ? { permissions } : {})
				})
			),
		deletePhoto: (id) => goneIsDone(files.deleteFile({ ...PHOTOS, fileId: id })),
		setPhotoReads: (id, permissions) =>
			goneIsDone(files.updateFile({ ...PHOTOS, fileId: id, permissions })),
		async callerWatches(after) {
			const { rows } = await caller.tables.listRows({
				...WATCHES,
				queries: [
					Query.orderAsc('$id'),
					Query.limit(PAGE),
					...(after === null ? [] : [Query.cursorAfter(after)])
				],
				total: false
			});
			return rows;
		},
		deleteWatch: (id) => goneIsDone(caller.tables.deleteRow({ ...WATCHES, rowId: id })),
		deletePresence: (userId) => goneIsDone(caller.presences.delete({ presenceId: userId })),
		deleteUser: (userId) => goneIsDone(users.delete({ userId }))
	};
}
