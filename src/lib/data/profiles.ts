import { ExecutionMethod, Query } from 'appwrite';
import { HANDLE_MAX_CHARS } from '#lib/limits.ts';
import { isAppwriteId } from '#lib/note.ts';
import { normaliseHandle, type ProfileInput } from '#lib/profile.ts';
import { rowsByIds } from './byIds.ts';
import { functions, tablesDB } from './client.ts';
import { toDataError } from './errors.ts';
import { readExecution } from './execution.ts';
import { DATABASE_ID, FUNCTIONS, PEOPLE_PATHS, TABLES } from './ids.ts';
import type { ProfileRow } from './types.ts';

// Profiles are read straight from the table (read any) and written only by
// Fn `people` at /profiles, which sets the row id to the caller's id and
// checks the handle (docs/data-model.md).

/** Someone's profile, or null when they have not made one yet. */
export async function getProfile(userId: string): Promise<ProfileRow | null> {
	try {
		return await tablesDB.getRow<ProfileRow>({
			databaseId: DATABASE_ID,
			tableId: TABLES.profiles,
			rowId: userId
		});
	} catch (e) {
		const error = toDataError(e);
		if (error.code === 'not-found') return null;
		throw error;
	}
}

/**
 * The profiles of these people, by user id, for the names and colours next to
 * notes. Someone with no profile yet is simply missing from the map, and so is
 * anything that is not a user id (NO_LONGER_HERE, a writer who deleted their
 * account), which is never asked for.
 */
export async function getProfiles(userIds: readonly string[]): Promise<Map<string, ProfileRow>> {
	const ids = userIds.filter((id) => isAppwriteId(id));
	if (ids.length === 0) return new Map();
	try {
		const rows = await rowsByIds<ProfileRow>(TABLES.profiles, ids);
		return new Map(rows.map((row) => [row.$id, row]));
	} catch (e) {
		throw toDataError(e);
	}
}

/** People searchProfiles gives when not told how many. */
export const SEARCH_RESULTS_MAX = 5;
/** Shortest query sent to the name search: Appwrite refuses a full-text search under 3 characters. */
export const SEARCH_NAME_MIN = 3;
/** What a handle prefix can hold: handles are a-z 0-9 _ (profile.ts). */
const HANDLE_PREFIX = new RegExp(`^[a-z0-9_]{1,${HANDLE_MAX_CHARS}}$`);

/**
 * People found by handle or name, for Find. A handle matches by its start
 * (lowercased, a leading @ dropped); a name matches by its words, ignoring
 * case (the full-text index `name_search`, from SEARCH_NAME_MIN characters).
 * Handle matches come first, then name matches, each person once, at most
 * `limit`. A blank query asks nothing and gives [].
 */
export async function searchProfiles(
	query: string,
	limit = SEARCH_RESULTS_MAX
): Promise<ProfileRow[]> {
	const words = query.trim().replace(/^@/, '').trim();
	const handle = normaliseHandle(words);
	const reads: Promise<ProfileRow[]>[] = [];
	const list = (match: string) =>
		tablesDB
			.listRows<ProfileRow>({
				databaseId: DATABASE_ID,
				tableId: TABLES.profiles,
				queries: [match, Query.limit(limit)]
			})
			.then((l) => l.rows);
	if (HANDLE_PREFIX.test(handle)) reads.push(list(Query.startsWith('handle', handle)));
	if ([...words].length >= SEARCH_NAME_MIN) reads.push(list(Query.search('name', words)));
	if (reads.length === 0) return [];
	let lists: ProfileRow[][];
	try {
		lists = await Promise.all(reads);
	} catch (e) {
		throw toDataError(e);
	}
	const found = new Map<string, ProfileRow>();
	for (const row of lists.flat()) if (!found.has(row.$id)) found.set(row.$id, row);
	return [...found.values()].slice(0, limit);
}

/**
 * Creates or changes your profile. Throws DataError 'taken' when someone else
 * has the handle, 'invalid' when the function refuses the values.
 */
export async function saveProfile(input: ProfileInput): Promise<ProfileRow> {
	let run;
	try {
		run = await functions.createExecution({
			functionId: FUNCTIONS.people,
			xpath: PEOPLE_PATHS.profiles,
			body: JSON.stringify(input),
			method: ExecutionMethod.POST,
			async: false
		});
	} catch (e) {
		throw toDataError(e);
	}
	const { profile } = readExecution(run) as { profile: ProfileRow };
	return profile;
}
