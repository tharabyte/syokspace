import { Query, type Models } from 'appwrite';
import { tablesDB } from './client.ts';
import { DATABASE_ID, type TableId } from './ids.ts';

// Reads many rows of one table by id: one query per chunk of ids, each asking
// for as many rows as ids (a list returns 25 unless told otherwise).

/** Ids in one `$id` equal query, kept well inside what Appwrite takes in one query. */
export const IDS_PER_QUERY = 50;

/** The rows with these ids that exist and you may read, in no set order. Throws what Appwrite throws. */
export async function rowsByIds<Row extends Models.Row>(
	tableId: TableId,
	ids: readonly string[]
): Promise<Row[]> {
	const unique = [...new Set(ids)];
	const chunks: string[][] = [];
	for (let i = 0; i < unique.length; i += IDS_PER_QUERY)
		chunks.push(unique.slice(i, i + IDS_PER_QUERY));
	const lists = await Promise.all(
		chunks.map((chunk) =>
			tablesDB.listRows<Row>({
				databaseId: DATABASE_ID,
				tableId,
				queries: [Query.equal('$id', chunk), Query.limit(chunk.length)]
			})
		)
	);
	return lists.flatMap((list) => list.rows);
}
