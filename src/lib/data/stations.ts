import { ExecutionMethod, ID, Query } from 'appwrite';
import type { StationModel, StationVisibility } from '../station.ts';
import { functions, tablesDB } from './client.ts';
import { DataError, toDataError } from './errors.ts';
import { readExecution } from './execution.ts';
import { DATABASE_ID, FUNCTIONS, PEOPLE_PATHS, TABLES } from './ids.ts';
import { watchRows, type RowChange } from './live.ts';
import type { StationMemberRow, StationRow } from './types.ts';

// Stations and their people are read straight from their tables (each row
// carries who may read it) and written only by Fn `people` at /stations, which
// checks the rules, takes the caller from the session and keeps every read
// current as people come and go (docs/data-model.md, "Stations and letters").
// Every failure is a DataError: 'invalid' (with `problems`: name 'name-empty'
// or 'name-too-long', model 'model', visibility 'visibility', place 'place',
// stationId 'station', userId 'user' or 'not-member'), 'not-signed-in',
// 'not-allowed' (not the founder, no profile, not invited), 'not-found'
// (leave and decline take it as done), 'already-in' (in the station or
// invited already), 'founder-stays' (the founder cannot leave: they hand it
// over first), 'over-limit' (handed to someone who founded 3 already),
// 'too-many' (3 stations founded, or 30 people in one), 'offline' or 'unknown'.
// `outcomeUnknown` says whether a write may have happened anyway: send the
// same request again (the same stationId for a draft) and it finishes the job.

/** Stations read at once for the sky: every one you may read, newest first. */
export const STATIONS_READ = 500;
/** Rows of one station read at once: more than STATION_MAX_MEMBERS, so all of them. */
export const MEMBERS_READ = 100;
/** Your own rows (stations you are in or invited to) read at once. */
export const MEMBERSHIPS_READ = 100;

const STATIONS = { databaseId: DATABASE_ID, tableId: TABLES.stations };
const MEMBERS = { databaseId: DATABASE_ID, tableId: TABLES.stationMembers };

export type NewStation = {
	/** Made once per draft (newStationId) and sent again with every retry of it. */
	stationId: string;
	name: string;
	/** A sky place key: a star or a galaxy, never a station. */
	place: string;
	model: StationModel;
	visibility: StationVisibility;
};

/** A station or a member row made, changed or deleted. */
export type StationChange =
	RowChange<'station', StationRow> | RowChange<'member', StationMemberRow>;

async function read<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (e) {
		throw toDataError(e);
	}
}

async function runStations(body: object): Promise<unknown> {
	const run = await read(() =>
		functions.createExecution({
			functionId: FUNCTIONS.people,
			xpath: PEOPLE_PATHS.stations,
			body: JSON.stringify(body),
			method: ExecutionMethod.POST,
			async: false
		})
	);
	return readExecution(run);
}

/** A new station id, for one draft: make it once and send it with every try of that draft. */
export function newStationId(): string {
	return ID.unique();
}

/** Every station you may read (public ones, and private ones you are in or invited to), newest first. */
export async function listVisibleStations(): Promise<StationRow[]> {
	const list = await read(() =>
		tablesDB.listRows<StationRow>({
			...STATIONS,
			queries: [Query.orderDesc('$createdAt'), Query.limit(STATIONS_READ)]
		})
	);
	return list.rows;
}

/** One station, or null when it is not there or not yours to read. */
export async function getStation(id: string): Promise<StationRow | null> {
	try {
		return await tablesDB.getRow<StationRow>({ ...STATIONS, rowId: id });
	} catch (e) {
		const error = toDataError(e);
		if (error.code === 'not-found') return null;
		throw error;
	}
}

/** A station's people, invited ones too, oldest first: the rows you may read. */
export async function listMembers(stationId: string): Promise<StationMemberRow[]> {
	const list = await read(() =>
		tablesDB.listRows<StationMemberRow>({
			...MEMBERS,
			queries: [
				Query.equal('stationId', stationId),
				Query.orderAsc('$createdAt'),
				Query.limit(MEMBERS_READ)
			]
		})
	);
	return list.rows;
}

/** Your own rows, newest first: the stations you founded, are in, or are invited to. */
export async function myMemberships(userId: string): Promise<StationMemberRow[]> {
	const list = await read(() =>
		tablesDB.listRows<StationMemberRow>({
			...MEMBERS,
			queries: [
				Query.equal('userId', userId),
				Query.orderDesc('$createdAt'),
				Query.limit(MEMBERSHIPS_READ)
			]
		})
	);
	return list.rows;
}

/**
 * Founds a station under its draft's id, at a sky place, in your profile's
 * hue. Sent again with the same stationId it hands back the station already
 * there. Throws 'too-many' past 3 founded, 'not-allowed' without a profile.
 */
export async function foundStation(
	input: NewStation
): Promise<{ station: StationRow; member: StationMemberRow }> {
	return (await runStations({ action: 'found', ...input })) as {
		station: StationRow;
		member: StationMemberRow;
	};
}

/**
 * Invites someone to your station (founders only). Throws 'already-in',
 * 'too-many' past 30 people, 'not-found' for a person with no profile.
 */
export async function inviteToStation(input: {
	stationId: string;
	userId: string;
}): Promise<StationMemberRow> {
	const { member } = (await runStations({ action: 'invite', ...input })) as {
		member: StationMemberRow;
	};
	return member;
}

/** Accepts your invitation: you become a member and can write on its board. */
export async function acceptInvite(stationId: string): Promise<StationMemberRow> {
	const { member } = (await runStations({ action: 'accept', stationId })) as {
		member: StationMemberRow;
	};
	return member;
}

/**
 * Runs an action that takes you out of a station. 'not-found' means you are
 * already out (or the station is gone): a retry after a run cut short, which
 * Fn people at /stations finishes before it answers. So it counts as done.
 */
async function takeMeOut(action: 'decline' | 'leave', stationId: string): Promise<void> {
	try {
		await runStations({ action, stationId });
	} catch (e) {
		if (!(e instanceof DataError && e.code === 'not-found')) throw e;
	}
}

/** Declines your invitation: your row is gone, and a private station with it. */
export function declineInvite(stationId: string): Promise<void> {
	return takeMeOut('decline', stationId);
}

/** Leaves a station you are a member of. Throws 'founder-stays' for its founder. */
export function leaveStation(stationId: string): Promise<void> {
	return takeMeOut('leave', stationId);
}

/**
 * Hands your station to one of its members (D-045): they become its founder
 * and you a member. Hands back the station, its founderId theirs. Throws
 * 'not-allowed' when it is not yours, 'invalid' with problems.userId
 * 'not-member' when they are not a member (invited people are not),
 * 'over-limit' when they founded STATIONS_FOUNDED_MAX already. Sent again
 * after an unknown outcome it finishes the job, or hands back the station.
 */
export async function handOver(stationId: string, toUserId: string): Promise<StationRow> {
	const { station } = (await runStations({ action: 'handOver', stationId, userId: toUserId })) as {
		station: StationRow;
	};
	return station;
}

/**
 * Calls `onChange` for each station or member row you may read that is made,
 * changed or deleted from now on, until the returned function is called.
 * A row whose read was just taken from you sends nothing: read the lists
 * again after you leave. `onError` hears when live updates could not start.
 */
export function watchStations(
	onChange: (change: StationChange) => void,
	onError?: (error: DataError) => void
): () => void {
	return watchRows(
		[
			[TABLES.stations, 'station'],
			[TABLES.stationMembers, 'member']
		],
		(change) => onChange(change as StationChange),
		onError
	);
}
