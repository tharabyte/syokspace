// What a note and a reply may say. The app checks them as people type; Fn
// `notes` checks them again before it writes. This file and ./limits.ts are
// copied byte for byte into appwrite/functions/notes/src/shared/ (npm run
// functions:sync), so they import nothing but each other and use only syntax
// Node strips on its own.
import { NOTE_MAX_CHARS, PLACE_NAME_MAX_CHARS } from './limits.ts';

/** Control and formatting characters, which show nothing or reorder text; line breaks and the emoji joiner stay. */
const INVISIBLE = /(?![\n‍])[\p{Cc}\p{Cf}]/gu;
/** Three or more line breaks, with only spaces between them. */
const BLANK_RUN = /\n(?:[^\S\n]*\n){2,}/g;
/** An Appwrite id: up to 36 of a-z A-Z 0-9 . - _, not starting with a symbol. */
const APPWRITE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/;

export type NoteInput = { text: string; placeName: string };
export type ReplyInput = { text: string };

export type TextProblem = 'text-empty' | 'text-too-long';
export type NoteProblem = TextProblem | 'place-name';

export type NoteCheck =
	| { ok: true; value: NoteInput }
	| { ok: false; problems: Partial<Record<keyof NoteInput, NoteProblem>> };

export type ReplyCheck =
	{ ok: true; value: ReplyInput } | { ok: false; problems: { text: TextProblem } };

/** Text as stored: no invisible characters, no space around it, at most one blank line in a row. */
export function cleanText(text: string): string {
	return text.replace(INVISIBLE, '').trim().replace(BLANK_RUN, '\n\n');
}

/** A place name as stored: one line, spaces collapsed. */
function cleanPlaceName(name: string): string {
	return name.replace(/\s+/g, ' ').replace(INVISIBLE, '').trim();
}

/** Whether a value is an Appwrite id (a row or a file). */
export function isAppwriteId(value: unknown): value is string {
	return typeof value === 'string' && APPWRITE_ID.test(value);
}

function textProblem(text: string): TextProblem | undefined {
	if (text.length === 0) return 'text-empty';
	if ([...text].length > NOTE_MAX_CHARS) return 'text-too-long';
	return undefined;
}

/** Checks a note from anyone (the form, or a request body) and cleans it. */
export function checkNote(input: { text?: unknown; placeName?: unknown }): NoteCheck {
	const text = typeof input.text === 'string' ? cleanText(input.text) : '';
	const placeName = typeof input.placeName === 'string' ? cleanPlaceName(input.placeName) : '';
	const problems: Partial<Record<keyof NoteInput, NoteProblem>> = {};

	const textIssue = textProblem(text);
	if (textIssue) problems.text = textIssue;
	if (placeName.length === 0 || [...placeName].length > PLACE_NAME_MAX_CHARS)
		problems.placeName = 'place-name';

	if (Object.keys(problems).length > 0) return { ok: false, problems };
	return { ok: true, value: { text, placeName } };
}

/** Checks a reply from anyone and cleans it. */
export function checkReply(input: { text?: unknown }): ReplyCheck {
	const text = typeof input.text === 'string' ? cleanText(input.text) : '';
	const issue = textProblem(text);
	if (issue) return { ok: false, problems: { text: issue } };
	return { ok: true, value: { text } };
}

/**
 * The writer a removed note (D-045) or a kept letter (D-044) names once its
 * writer is gone from it: not an Appwrite id (it starts with `_`), so nobody
 * signing up later under a deleted person's id can claim it. It has no
 * profile, so the app names it "Someone no longer here".
 */
export const NO_LONGER_HERE = '_gone';

/**
 * What a note others replied to becomes when its writer deletes it, or their
 * account (D-045), written in one go: no words, no photo, no writer. Its
 * place, place name, reads and the replies under it stay.
 */
export const REMOVED_NOTE = {
	text: '',
	photoId: null,
	authorId: NO_LONGER_HERE,
	removed: true
} as const;

/** Whether a note is a removed note; one written before the column existed reads null. */
export function isRemoved(note: object): boolean {
	return 'removed' in note && note.removed === true;
}
