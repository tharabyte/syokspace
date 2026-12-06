// Places are stored as keys, never as coordinates:
//   star:<hip>   a catalogue star by its Hipparcos number
//   gal:<id>     a catalogue galaxy by its id in static/data/galaxies.json
//   gen:<seed>   a generated object beyond the catalogues, by its seed
//   st:<id>      a station by its row id

/** Longest place key; the size of every `place` column in appwrite/. */
export const PLACE_KEY_MAX = 64;

export type Place =
	| { kind: 'star'; hip: number }
	| { kind: 'gal'; id: string }
	| { kind: 'gen'; seed: string }
	| { kind: 'st'; id: string };

export type PlaceKind = Place['kind'];

const HIP = /^[1-9]\d*$/;
const GAL = /^[A-Za-z0-9_-]+$/;
const SEED = /^[a-z0-9]+$/;
// An Appwrite row id: up to 36 of a-z A-Z 0-9 . - _, not starting with a symbol.
const ROW_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/;

/** Reads a place key, or returns null when it is not one. */
export function parsePlace(key: string): Place | null {
	if (key.length > PLACE_KEY_MAX) return null;
	const colon = key.indexOf(':');
	if (colon < 0) return null;
	const kind = key.slice(0, colon);
	const rest = key.slice(colon + 1);
	switch (kind) {
		case 'star':
			return HIP.test(rest) && Number.isSafeInteger(Number(rest))
				? { kind, hip: Number(rest) }
				: null;
		case 'gal':
			return GAL.test(rest) ? { kind, id: rest } : null;
		case 'gen':
			return SEED.test(rest) ? { kind, seed: rest } : null;
		case 'st':
			return ROW_ID.test(rest) ? { kind, id: rest } : null;
		default:
			return null;
	}
}

/** Writes a place as its key. Throws a RangeError for a place no key can hold. */
export function formatPlace(place: Place): string {
	let key: string;
	switch (place.kind) {
		case 'star':
			key = `star:${place.hip}`;
			break;
		case 'gal':
			key = `gal:${place.id}`;
			break;
		case 'gen':
			key = `gen:${place.seed}`;
			break;
		case 'st':
			key = `st:${place.id}`;
			break;
	}
	if (parsePlace(key) === null) throw new RangeError('not a valid place');
	return key;
}
