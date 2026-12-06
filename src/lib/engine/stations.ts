// Stations: a small community's home beside a star or galaxy. The app gives the engine the
// stations a person may see; each sits beside its place at an offset that depends only on its
// id, so everyone sees it in the same spot. No rendering here (see stationView.ts).
import type { Vector3 } from 'three';
import type { PlaceKey } from './places.ts';
import { rng } from './rng.ts';

export type StationModelName =
	| 'ancient-colony-ship'
	| 'gangut-space-hub'
	| 'giant-round-spacestation'
	| 'rotor-nexus'
	| 'station-a12';

export interface StationMark {
	/** the row id; its place key is `st:${id}` */
	id: string;
	/** up to 40 characters */
	name: string;
	/** the star or galaxy it sits beside (a sky key) */
	beside: PlaceKey;
	model: StationModelName;
	/** 0..359 */
	hue: number;
}

/** Beside a place (a star, or a station): within this, pc (about 0.8 ly). */
export const NEAR_PC = 0.25;
/** Where the autopilot stops beside a station, pc. */
export const STATION_ARRIVE_PC = 0.0004;
/** A station's drawn size, its longest side, pc: about a sixth of the view from where you stop. */
export const STATION_SIZE_PC = 0.00012;
/** The model is drawn within this, pc; further away it would be under two pixels. */
export const STATION_DRAW_PC = 0.08;
/**
 * A station sits between these multiples of its place's stop distance from it. At least twice,
 * so arriving at the star from any side leaves you nearer the star than the station.
 */
export const STATION_OFFSET_MIN = 2;
export const STATION_OFFSET_MAX = 3;

const PREFIX = 'st:';

/** A station's place key. */
export function stationKey(id: string): PlaceKey {
	return `${PREFIX}${id}`;
}

export function isStationKey(key: PlaceKey): boolean {
	return key.startsWith(PREFIX);
}

/** FNV-1a over the id's UTF-16 code units: a seed that depends on nothing else. */
export function idSeed(id: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}

/**
 * Where a station sits relative to its place, written into `out`: a direction spread evenly over
 * the sphere and a distance between STATION_OFFSET_MIN and _MAX times `arrive` (the place's stop
 * distance), both from the id alone.
 */
export function stationOffset(id: string, arrive: number, out: Vector3): Vector3 {
	const r = rng(idSeed(id));
	const z = 2 * r.next() - 1;
	const phi = 2 * Math.PI * r.next();
	const s = Math.sqrt(1 - z * z);
	const d = arrive * (STATION_OFFSET_MIN + (STATION_OFFSET_MAX - STATION_OFFSET_MIN) * r.next());
	return out.set(s * Math.cos(phi) * d, z * d, s * Math.sin(phi) * d);
}

/** A slow turn's starting angle for a station, radians, from its id. */
export function stationSpin(id: string): number {
	return (idSeed(id) / 4294967296) * 2 * Math.PI;
}

/** Whether `where` names the station: within reach of it, and nearer it than any star. */
export function besideStation(stationDist: number, starDist: number): boolean {
	return stationDist < NEAR_PC && stationDist < starDist;
}

/** A station the sky knows: its mark, placed. */
export interface StationPlace {
	key: PlaceKey;
	id: string;
	name: string;
	model: StationModelName;
	hue: number;
	/** pc from the Sun */
	pos: Vector3;
	/** the place it sits beside */
	beside: PlaceKey;
	besidePos: Vector3;
	/** the turn's starting angle, radians */
	spin: number;
}

/** The nearest of `list` to a point, written into `out` (index -1 when the list is empty). */
export function nearestStation(
	list: readonly StationPlace[],
	x: number,
	y: number,
	z: number,
	out: { index: number; dist: number }
): { index: number; dist: number } {
	out.index = -1;
	out.dist = Infinity;
	for (let i = 0; i < list.length; i++) {
		const p = list[i].pos;
		const d = Math.hypot(p.x - x, p.y - y, p.z - z);
		if (d < out.dist) {
			out.dist = d;
			out.index = i;
		}
	}
	return out;
}
