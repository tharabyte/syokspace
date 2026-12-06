// Notes in words: how long ago, what kind of place, and what a refused call means.
import { DataError } from '#lib/data/errors.ts';
import type { PlaceKind } from '#lib/engine/api.ts';
import type { PhotoProblem } from '#lib/data/photos.ts';
import { formatDistance } from '#lib/engine/units.ts';
import { messages } from '#lib/i18n/messages.ts';
import { dataErrorWords } from './words.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Time since `iso`, short, as a note shows it: just now, 5m, 2h, 1d, 1w, 3mo, 2y. */
export function ago(iso: string, now: number): string {
	const ms = now - Date.parse(iso);
	if (!(ms >= MINUTE)) return messages.justNow;
	if (ms < HOUR) return messages.timeAgo(Math.floor(ms / MINUTE), 'm');
	if (ms < DAY) return messages.timeAgo(Math.floor(ms / HOUR), 'h');
	const days = Math.floor(ms / DAY);
	if (days < 7) return messages.timeAgo(days, 'd');
	if (days < 30) return messages.timeAgo(Math.floor(days / 7), 'w');
	if (days < 365) return messages.timeAgo(Math.floor(days / 30), 'mo');
	return messages.timeAgo(Math.floor(days / 365), 'y');
}

/**
 * The line over a place's name: "Star in Lyra", "Star", "Galaxy", and for a
 * station, given the name of the place it sits beside, "Station beside Vega".
 */
export function placeEyebrow(
	place: { kind: PlaceKind; constellation: string | null },
	beside?: string | null
): string {
	if (place.kind === 'station') return beside ? messages.stationBeside(beside) : messages.station;
	if (place.kind === 'galaxy' || place.kind === 'generated-galaxy') return messages.galaxy;
	return place.constellation ? messages.starIn(place.constellation) : messages.star;
}

/** Under a place's name: "25 ly from the Sun · 12 notes"; no distance for the Sun, no count of none. */
export function placeLine(lyFromSun: number | null, notes: number): string {
	const parts: string[] = [];
	if (lyFromSun !== null && lyFromSun > 0)
		parts.push(messages.fromTheSun(formatDistance(lyFromSun)));
	if (notes > 0) parts.push(messages.notesCount(notes));
	return messages.facts(parts);
}

export function photoProblemWords(problem: PhotoProblem): string {
	return problem.problem === 'too-big'
		? messages.photoTooBig(problem.bytes)
		: messages.photoNotAPicture;
}

/** A clock time in this device's way of writing it: 9:00 AM, 09:00. */
function localTime(iso: string): string {
	return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * A refused notes call in words. `refused` is said when the values were the
 * problem; with `links`, too many means the note has all the links it can make.
 */
export function noteErrorWords(
	error: unknown,
	refused: string,
	options: { links?: boolean } = {}
): string {
	if (!(error instanceof DataError)) return messages.somethingWentWrong;
	if (error.code === 'too-many' && error.nextAt) return messages.notesADay(localTime(error.nextAt));
	if (error.code === 'too-many' && options.links) return messages.tooManyLinks;
	if (error.code === 'linked') return messages.alreadyLinked;
	if (error.code === 'photo-unreadable') return messages.photoUnreadable;
	if (error.code === 'invalid' && error.problems?.link === 'link-private')
		return messages.linkPrivate;
	return dataErrorWords(error.code, refused);
}
