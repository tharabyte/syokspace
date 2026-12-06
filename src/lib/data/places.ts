// Places are stored as keys, never as coordinates. The sky's keys (stars, galaxies,
// generated places) belong to the engine, which parses them; station keys
// (`st:<row id>`) belong to #lib/station.ts, which Fn notes and Fn stations share.
// This module joins the two and adds the length limit of every `place` column.
import {
	formatPlace as formatSkyPlace,
	parsePlace as parseSkyPlace,
	type Place as SkyPlace
} from '#lib/engine/places.ts';
import { PLACE_KEY_MAX } from '#lib/limits.ts';
import { stationIdOf, stationPlace } from '#lib/station.ts';

/** Longest place key; the size of every `place` column in appwrite/ (src/lib/limits.ts). */
export { PLACE_KEY_MAX };

export type Place = SkyPlace | { kind: 'station'; id: string };

/** Reads a place key, or returns null when it is not one. */
export function parsePlace(key: string): Place | null {
	if (key.length > PLACE_KEY_MAX) return null;
	const stationId = stationIdOf(key);
	if (stationId !== null) return { kind: 'station', id: stationId };
	return parseSkyPlace(key);
}

export function isPlaceKey(key: string): boolean {
	return parsePlace(key) !== null;
}

/** Writes a place as its key. Throws a RangeError for a place no key can hold. */
export function formatPlace(place: Place): string {
	const key = place.kind === 'station' ? stationPlace(place.id) : formatSkyPlace(place);
	if (parsePlace(key) === null) throw new RangeError('not a valid place');
	return key;
}
