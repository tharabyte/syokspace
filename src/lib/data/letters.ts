import { ExecutionMethod, ID, Query } from 'appwrite';
import { functions, tablesDB } from './client.ts';
import { toDataError, type DataError } from './errors.ts';
import { readExecution } from './execution.ts';
import { DATABASE_ID, FUNCTIONS, PEOPLE_PATHS, TABLES } from './ids.ts';
import { watchRows, type RowChange } from './live.ts';
import type { LetterBodyRow, LetterRow } from './types.ts';

// Letters are read straight from their tables (an envelope by its writer and
// recipient, its words by the writer, and by the recipient once opened) and
// written only by Fn `people` at /letters, which checks the rules and takes
// the writer from the session (docs/data-model.md, "Stations and letters").
// Every failure is a DataError: 'invalid' (with `problems`: text 'text-empty'
// or 'text-too-long', opensAt 'opens-invalid', 'opens-past' or
// 'opens-too-far', toId 'user', 'to-self' or 'not-member' (the recipient is
// not, or no longer, in the station), letterId, stationId, photoId),
// 'not-signed-in', 'not-allowed' (you are not in the station, not your letter
// or photo), 'not-found' (a letter or a photo),
// 'not-yet' (with nextAt, when it opens), 'opened' (no change or take back
// after opening), 'too-many' (with nextAt, letters a day), 'offline' or
// 'unknown'. `outcomeUnknown` says whether a write may have happened anyway:
// send the same request again (the same letterId for a draft) and it finishes.

/** Letters read at once, to you or from you, newest first. */
export const LETTERS_READ = 100;

const LETTERS = { databaseId: DATABASE_ID, tableId: TABLES.letters };
const BODIES = { databaseId: DATABASE_ID, tableId: TABLES.letterBodies };

export type NewLetter = {
	/** Made once per draft (newLetterId) and sent again with every retry of it. */
	letterId: string;
	/** The station you and the recipient are both in. */
	stationId: string;
	toId: string;
	text: string;
	/** When it opens: an ISO time after now, at most LETTER_OPENS_MAX_DAYS on. */
	opensAt: string;
	/** A photo you uploaded (uploadPhoto) and have not put on anything else. */
	photoId?: string;
};

/** An envelope or a body made, changed or deleted. */
export type LetterChange = RowChange<'letter', LetterRow> | RowChange<'body', LetterBodyRow>;

async function read<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (e) {
		throw toDataError(e);
	}
}

async function runLetters(body: object): Promise<unknown> {
	const run = await read(() =>
		functions.createExecution({
			functionId: FUNCTIONS.people,
			xpath: PEOPLE_PATHS.letters,
			body: JSON.stringify(body),
			method: ExecutionMethod.POST,
			async: false
		})
	);
	return readExecution(run);
}

/** A new letter id, for one draft: make it once and send it with every try of that draft. */
export function newLetterId(): string {
	return ID.unique();
}

async function lettersWhere(column: 'toId' | 'fromId', userId: string): Promise<LetterRow[]> {
	const list = await read(() =>
		tablesDB.listRows<LetterRow>({
			...LETTERS,
			queries: [
				Query.equal(column, userId),
				Query.orderDesc('$createdAt'),
				Query.limit(LETTERS_READ)
			]
		})
	);
	return list.rows;
}

/** The letters to you, newest first: opened or not, their envelopes. */
export function lettersFor(userId: string): Promise<LetterRow[]> {
	return lettersWhere('toId', userId);
}

/** The letters you wrote, newest first. */
export function lettersFrom(userId: string): Promise<LetterRow[]> {
	return lettersWhere('fromId', userId);
}

/** A letter's words, or null while they are not yours to read (before it opens) or gone. */
export async function letterBody(letterId: string): Promise<LetterBodyRow | null> {
	try {
		return await tablesDB.getRow<LetterBodyRow>({ ...BODIES, rowId: letterId });
	} catch (e) {
		const error = toDataError(e);
		if (error.code === 'not-found' || error.code === 'not-allowed') return null;
		throw error;
	}
}

/**
 * Sends a letter under its draft's id. Sent again with the same letterId it
 * hands back the letter already there. Throws 'too-many' (with nextAt) past
 * letters a day, 'invalid' with problems.toId 'not-member' for a recipient
 * not (or no longer) in the station.
 */
export async function sendLetter(
	input: NewLetter
): Promise<{ letter: LetterRow; body: LetterBodyRow }> {
	return (await runLetters({ action: 'send', ...input })) as {
		letter: LetterRow;
		body: LetterBodyRow;
	};
}

/** Changes your letter's words until it opens. Throws 'opened' after. */
export async function changeLetter(input: {
	letterId: string;
	text: string;
}): Promise<LetterBodyRow> {
	const { body } = (await runLetters({ action: 'change', ...input })) as { body: LetterBodyRow };
	return body;
}

/** Takes your letter back until it opens: envelope, words and photo are gone. Throws 'opened' after. */
export async function takeBackLetter(letterId: string): Promise<void> {
	await runLetters({ action: 'takeBack', letterId });
}

/**
 * Opens a letter to you once its day has come, and hands back its words.
 * Opening again hands back the same. Throws 'not-yet' (with nextAt) before.
 */
export async function openLetter(
	letterId: string
): Promise<{ letter: LetterRow; body: LetterBodyRow }> {
	return (await runLetters({ action: 'open', letterId })) as {
		letter: LetterRow;
		body: LetterBodyRow;
	};
}

/**
 * Calls `onChange` for each envelope or body you may read that is made,
 * changed or deleted from now on, until the returned function is called.
 * `onError` hears when live updates could not start.
 */
export function watchLetters(
	onChange: (change: LetterChange) => void,
	onError?: (error: DataError) => void
): () => void {
	return watchRows(
		[
			[TABLES.letters, 'letter'],
			[TABLES.letterBodies, 'body']
		],
		(change) => onChange(change as LetterChange),
		onError
	);
}
