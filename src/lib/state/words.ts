// Account problems in words: what the profile check found, what a data call
// refused, and whether an address is worth sending a link to.
import type { DataErrorCode } from '#lib/data/errors.ts';
import { messages } from '#lib/i18n/messages.ts';
import { normaliseHandle, type ProfileProblem } from '#lib/profile.ts';

/** Something@something.something with no spaces: enough to catch a slip, Appwrite checks the rest. */
export function isEmailAddress(raw: string): boolean {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

/** What checkProfile found, said against what the person typed. */
export function profileProblemWords(
	problem: ProfileProblem,
	input: { name: string; handle: string }
): string {
	const handle = normaliseHandle(input.handle);
	switch (problem) {
		case 'name-empty':
			return messages.nameEmpty;
		case 'name-too-long':
			return messages.nameTooLong([...input.name.trim()].length);
		case 'handle-too-short':
			return messages.handleTooShort([...handle].length);
		case 'handle-too-long':
			return messages.handleTooLong([...handle].length);
		case 'handle-characters':
			return messages.handleCharacters;
		case 'handle-reserved':
			return messages.handleReserved(handle);
		case 'hue':
			return messages.pickAColour;
	}
}

/** A refused data call in words; `refused` says what to fix when the values were the problem. */
export function dataErrorWords(code: DataErrorCode, refused: string): string {
	if (code === 'offline') return messages.offline;
	if (code === 'too-many') return messages.tooManyTries;
	if (code === 'invalid') return refused;
	return messages.somethingWentWrong;
}
