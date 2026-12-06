// Who is flying: the rules for a name, a handle and a colour. The app checks
// them as people type; Fn `people` (/profiles) checks them again before it
// writes. This file and ./limits.ts are copied byte for byte into
// appwrite/functions/people/src/shared/ (npm run functions:sync), so they
// import nothing but each other and use only syntax Node strips on its own.
import { HANDLE_MAX_CHARS, HANDLE_MIN_CHARS, NAME_MAX_CHARS } from './limits.ts';

/** The colours of the hue picker, in degrees: a ship's light and its path. Their names are in messages. */
export const HUES = [40, 10, 330, 270, 220, 190, 150, 90] as const;

export type Hue = (typeof HUES)[number];

/** Control and formatting characters, which show nothing or reorder text; the emoji joiner stays. */
const INVISIBLE = /(?!\u200d)[\p{Cc}\p{Cf}]/gu;

/** Handles nobody gets, so no one can pass for syokspace or its people. */
const RESERVED_HANDLES = new Set([
	'admin',
	'administrator',
	'guest',
	'help',
	'mod',
	'moderator',
	'root',
	'support',
	'syokspace',
	'system',
	'tharabyte',
	'you'
]);

export type ProfileInput = { name: string; handle: string; hue: number };

export type ProfileProblem =
	| 'name-empty'
	| 'name-too-long'
	| 'handle-too-short'
	| 'handle-too-long'
	| 'handle-characters'
	| 'handle-reserved'
	| 'hue';

export type ProfileCheck =
	| { ok: true; value: ProfileInput }
	| { ok: false; problems: Partial<Record<keyof ProfileInput, ProfileProblem>> };

/** A handle as stored: no @, no spaces around it, lowercase. */
export function normaliseHandle(raw: string): string {
	return raw.trim().replace(/^@/, '').toLowerCase();
}

/** A first handle from a name: "Rin Tan" gives "rin_tan". Empty when nothing usable is left. */
export function suggestHandle(name: string): string {
	return name
		.normalize('NFD')
		.toLowerCase()
		.trim()
		.replace(/\s+/g, '_')
		.replace(/[^a-z0-9_]/g, '')
		.replace(/_+/g, '_')
		.replace(/^_/, '')
		.slice(0, HANDLE_MAX_CHARS)
		.replace(/_$/, '');
}

function handleProblem(handle: string): ProfileProblem | undefined {
	if (!/^[a-z0-9_]*$/.test(handle)) return 'handle-characters';
	if (handle.length < HANDLE_MIN_CHARS) return 'handle-too-short';
	if (handle.length > HANDLE_MAX_CHARS) return 'handle-too-long';
	if (RESERVED_HANDLES.has(handle)) return 'handle-reserved';
	return undefined;
}

/** Checks a profile from anyone (the form, or a request body) and cleans it. */
export function checkProfile(input: {
	name?: unknown;
	handle?: unknown;
	hue?: unknown;
}): ProfileCheck {
	const name = typeof input.name === 'string' ? input.name.replace(INVISIBLE, '').trim() : '';
	const handle = typeof input.handle === 'string' ? normaliseHandle(input.handle) : '';
	const hue = input.hue;
	const problems: Partial<Record<keyof ProfileInput, ProfileProblem>> = {};

	if (name.length === 0) problems.name = 'name-empty';
	else if ([...name].length > NAME_MAX_CHARS) problems.name = 'name-too-long';

	const handleIssue = handleProblem(handle);
	if (handleIssue) problems.handle = handleIssue;

	if (typeof hue !== 'number' || !(HUES as readonly number[]).includes(hue)) problems.hue = 'hue';

	if (Object.keys(problems).length > 0) return { ok: false, problems };
	return { ok: true, value: { name, handle, hue: hue as number } };
}
