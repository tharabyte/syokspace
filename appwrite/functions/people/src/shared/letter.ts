// What a letter may say and when it may open. The app checks them as people
// write; Fn `people` (/letters) checks them again before it writes and before
// it opens one. This file, ./note.ts and ./limits.ts are copied byte for byte
// into appwrite/functions/people/src/shared/ (npm run functions:sync), so they
// import nothing but each other and use only syntax Node strips on its own.
import { LETTER_MAX_CHARS, LETTER_OPENS_MAX_DAYS } from './limits.ts';
import { cleanText } from './note.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** An ISO time: a date, a T and a clock, with a zone or not. */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export type LetterTextProblem = 'text-empty' | 'text-too-long';
export type OpensAtProblem = 'opens-invalid' | 'opens-past' | 'opens-too-far';

export type LetterInput = { text: string; opensAt: string };

export type LetterCheck =
	| { ok: true; value: LetterInput }
	| { ok: false; problems: { text?: LetterTextProblem; opensAt?: OpensAtProblem } };

/** Checks a letter's words and cleans them as notes are cleaned. */
export function checkLetterText(
	text: unknown
): { ok: true; value: string } | { ok: false; problem: LetterTextProblem } {
	const clean = typeof text === 'string' ? cleanText(text) : '';
	if (clean.length === 0) return { ok: false, problem: 'text-empty' };
	if ([...clean].length > LETTER_MAX_CHARS) return { ok: false, problem: 'text-too-long' };
	return { ok: true, value: clean };
}

/** The latest a letter written now may open. */
export function latestOpensAt(now: Date): Date {
	return new Date(now.getTime() + LETTER_OPENS_MAX_DAYS * DAY_MS);
}

/** Checks when a letter opens: after now, at most LETTER_OPENS_MAX_DAYS on. */
export function checkOpensAt(
	value: unknown,
	now: Date
): { ok: true; value: string } | { ok: false; problem: OpensAtProblem } {
	if (typeof value !== 'string' || !ISO_TIME.test(value))
		return { ok: false, problem: 'opens-invalid' };
	const ms = Date.parse(value);
	if (Number.isNaN(ms)) return { ok: false, problem: 'opens-invalid' };
	if (ms <= now.getTime()) return { ok: false, problem: 'opens-past' };
	if (ms > latestOpensAt(now).getTime()) return { ok: false, problem: 'opens-too-far' };
	return { ok: true, value: new Date(ms).toISOString() };
}

/** Checks a new letter from anyone (the form, or a request body) and cleans it. */
export function checkLetter(input: { text?: unknown; opensAt?: unknown }, now: Date): LetterCheck {
	const text = checkLetterText(input.text);
	const opensAt = checkOpensAt(input.opensAt, now);
	if (text.ok && opensAt.ok)
		return { ok: true, value: { text: text.value, opensAt: opensAt.value } };
	const problems: { text?: LetterTextProblem; opensAt?: OpensAtProblem } = {};
	if (!text.ok) problems.text = text.problem;
	if (!opensAt.ok) problems.opensAt = opensAt.problem;
	return { ok: false, problems };
}

/** Whether a letter's day has come, so its recipient may open it. */
export function canOpen(letter: { opensAt: string }, now: Date): boolean {
	return Date.parse(letter.opensAt) <= now.getTime();
}
