import { ExecutionMethod } from 'appwrite';
import type { ProfileInput } from '#lib/profile.ts';
import { functions, tablesDB } from './client.ts';
import { toDataError } from './errors.ts';
import { readExecution } from './execution.ts';
import { DATABASE_ID, FUNCTIONS, TABLES } from './ids.ts';
import type { ProfileRow } from './types.ts';

// Profiles are read straight from the table (read any) and written only by
// Fn `profiles`, which sets the row id to the caller's id and checks the
// handle (docs/data-model.md).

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
 * Creates or changes your profile. Throws DataError 'taken' when someone else
 * has the handle, 'invalid' when the function refuses the values.
 */
export async function saveProfile(input: ProfileInput): Promise<ProfileRow> {
	let run;
	try {
		run = await functions.createExecution({
			functionId: FUNCTIONS.profiles,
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
