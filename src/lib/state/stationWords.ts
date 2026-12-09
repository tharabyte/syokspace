// Stations and letters in words: a day as people read it, and what a refused
// stations or letters call means (docs/data-model.md, "Stations and letters").
import { DataError } from '#lib/data/errors.ts';
import { messages } from '#lib/i18n/messages.ts';
import { dataErrorWords } from './words.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A day in this device's time zone: "1 Jan 2027"; "today" when it is today by `now`. */
export function day(iso: string, now?: number): string {
	const d = new Date(iso);
	if (now !== undefined && new Date(now).toDateString() === d.toDateString()) return messages.today;
	return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** A clock time in this device's way of writing it: 9:00 AM, 09:00. */
function localTime(iso: string): string {
	return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * A refused stations call in words. `refused` is said when the values were
 * the problem; with `founding`, too many means you founded all you can,
 * otherwise that the station is full.
 */
export function stationErrorWords(
	error: unknown,
	refused: string,
	options: { founding?: boolean } = {}
): string {
	if (!(error instanceof DataError)) return messages.somethingWentWrong;
	switch (error.code) {
		case 'already-in':
			return messages.alreadyIn;
		case 'founder-stays':
			return messages.founderStays;
		case 'not-allowed':
			return messages.stationNotAllowed;
		case 'not-found':
			return messages.stationNotFound;
		case 'too-many':
			return options.founding ? messages.foundAll : messages.stationFull;
		case 'invalid':
			if (error.problems?.name === 'name-empty') return messages.stationNameEmpty;
			if (error.problems?.name === 'name-too-long') return messages.stationNameTooLongAny;
			if (error.problems?.userId === 'not-member') return messages.notAMemberAnyMore;
	}
	return dataErrorWords(error.code, refused);
}

const LETTER_PROBLEMS: Record<string, string> = {
	'text-empty': messages.letterTextEmpty,
	'text-too-long': messages.letterTooLongAny,
	'opens-invalid': messages.opensInvalid,
	'opens-past': messages.opensPast,
	'opens-too-far': messages.opensTooFar,
	'to-self': messages.toSelf,
	'not-member': messages.notInStationAnyMore
};

/**
 * A refused letters call in words; `refused` is said when the values were the
 * problem. `sending`: a refusal means whom it is for left the station.
 */
export function letterErrorWords(
	error: unknown,
	refused: string,
	{ sending = false }: { sending?: boolean } = {}
): string {
	if (!(error instanceof DataError)) return messages.somethingWentWrong;
	if (sending && error.code === 'not-allowed') return messages.notInStationAnyMore;
	switch (error.code) {
		case 'opened':
			return messages.letterOpened;
		case 'not-yet':
			return error.nextAt ? messages.notYet(day(error.nextAt)) : messages.letterNotOpened;
		case 'not-allowed':
			return messages.letterNotAllowed;
		case 'not-found':
			return messages.letterNotFound;
		case 'too-many':
			if (error.nextAt) return messages.lettersADay(localTime(error.nextAt));
			break;
		case 'invalid':
			for (const problem of Object.values(error.problems ?? {}))
				if (LETTER_PROBLEMS[problem]) return LETTER_PROBLEMS[problem];
	}
	return dataErrorWords(error.code, refused);
}
