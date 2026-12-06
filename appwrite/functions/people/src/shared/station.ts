// What a station may be: its name, its model, who sees it, and its place key.
// The app checks them as people type; Fn `people` (/stations) and Fn `notes`
// check them again before they write. This file, ./note.ts and ./limits.ts are
// copied byte for byte into those functions' src/shared/ (npm run
// functions:sync), so they import nothing but each other and use only syntax
// Node strips on its own.
import { STATION_NAME_MAX_CHARS } from './limits.ts';
import { cleanText, isAppwriteId } from './note.ts';

/** The bundled station models (static/models/stations/<model>.glb and .webp). */
export const STATION_MODELS = [
	'ancient-colony-ship',
	'gangut-space-hub',
	'giant-round-spacestation',
	'rotor-nexus',
	'station-a12'
] as const;

export type StationModel = (typeof STATION_MODELS)[number];

/** Public: anyone reads it and its board. Private: only its people do. */
export const STATION_VISIBILITIES = ['public', 'private'] as const;

export type StationVisibility = (typeof STATION_VISIBILITIES)[number];

/** A person's place in a station: invited people read it but write nothing there. */
export type StationRole = 'founder' | 'member' | 'invited';

export type StationInput = { name: string; model: StationModel; visibility: StationVisibility };

export type StationProblem = 'name-empty' | 'name-too-long' | 'model' | 'visibility';

export type StationCheck =
	| { ok: true; value: StationInput }
	| { ok: false; problems: Partial<Record<keyof StationInput, StationProblem>> };

const STATION_PREFIX = 'st:';

/** The place key of a station's board. */
export function stationPlace(stationId: string): string {
	return `${STATION_PREFIX}${stationId}`;
}

/** The station id in a place key, or null when the key is not a station's. */
export function stationIdOf(key: string): string | null {
	if (!key.startsWith(STATION_PREFIX)) return null;
	const id = key.slice(STATION_PREFIX.length);
	return isAppwriteId(id) ? id : null;
}

export function isStationModel(value: unknown): value is StationModel {
	return typeof value === 'string' && (STATION_MODELS as readonly string[]).includes(value);
}

function isVisibility(value: unknown): value is StationVisibility {
	return typeof value === 'string' && (STATION_VISIBILITIES as readonly string[]).includes(value);
}

/** Whether someone in this role may write on the station's board and send letters there. */
export function canWriteAt(role: string | null): boolean {
	return role === 'founder' || role === 'member';
}

/** Checks a new station from anyone (the form, or a request body) and cleans its name. */
export function checkStation(input: {
	name?: unknown;
	model?: unknown;
	visibility?: unknown;
}): StationCheck {
	// One line: every run of spaces or line breaks becomes one space.
	const name = typeof input.name === 'string' ? cleanText(input.name.replace(/\s+/g, ' ')) : '';
	const problems: Partial<Record<keyof StationInput, StationProblem>> = {};
	if (name.length === 0) problems.name = 'name-empty';
	else if ([...name].length > STATION_NAME_MAX_CHARS) problems.name = 'name-too-long';
	if (!isStationModel(input.model)) problems.model = 'model';
	if (!isVisibility(input.visibility)) problems.visibility = 'visibility';
	if (
		Object.keys(problems).length > 0 ||
		!isStationModel(input.model) ||
		!isVisibility(input.visibility)
	)
		return { ok: false, problems };
	return { ok: true, value: { name, model: input.model, visibility: input.visibility } };
}
