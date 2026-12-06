// Places are stored as keys, never as coordinates. The sky's keys (stars, galaxies,
// generated places) belong to the engine, which parses them; this module adds stations
// (`st:<row id>`) and the length limit of every `place` column in appwrite/.
import {
	formatPlace as formatSkyPlace,
	parsePlace as parseSkyPlace,
	type Place as SkyPlace
} from '#lib/engine/places.ts';
import { PLACE_KEY_MAX } from '#lib/limits.ts';

/** Longest place key; the size of every `place` column in appwrite/ (src/lib/limits.ts). */
export { PLACE_KEY_MAX };

export type Place = SkyPlace | { kind: 'station'; id: string };

// An Appwrite row id: up to 36 of a-z A-Z 0-9 . - _, not starting with a symbol.
const ROW_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/;
const STATION = 'st:';

/** Reads a place key, or returns null when it is not one. */
export function parsePlace(key: string): Place | null {
	if (key.length > PLACE_KEY_MAX) return null;
	if (key.startsWith(STATION)) {
		const id = key.slice(STATION.length);
		return ROW_ID.test(id) ? { kind: 'station', id } : null;
	}
	return parseSkyPlace(key);
}

export function isPlaceKey(key: string): boolean {
	return parsePlace(key) !== null;
}

/** Writes a place as its key. Throws a RangeError for a place no key can hold. */
export function formatPlace(place: Place): string {
	const key = place.kind === 'station' ? `${STATION}${place.id}` : formatSkyPlace(place);
	if (parsePlace(key) === null) throw new RangeError('not a valid place');
	return key;
}
