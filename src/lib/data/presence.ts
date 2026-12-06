import {
	Channel,
	Permission,
	Query,
	Role,
	type Models,
	type RealtimeResponseEvent
} from 'appwrite';
import { presences, realtime } from './client.ts';
import { toDataError, type DataError } from './errors.ts';

// Other travellers: each signed-in person flying keeps one Appwrite presence
// under their own user id (Appwrite takes the user from the session), read by
// anyone signed in. It holds where their ship is and how it moves, nothing
// else: names and colours come from profiles, which only Fn profiles writes.
// Sent over the live connection, it goes when the connection closes. Guests
// have no presence read in Appwrite, so they neither see nor show ships.

/** The status of a presence that is a ship in the sky. */
export const FLYING = 'flying';
/** Ships read at once. */
export const FLYING_READ = 100;

export type Vec3 = [number, number, number];

/** Where your ship is (parsecs from the Sun) and how it moves (parsecs a second). */
export type ShipState = { p: Vec3; v: Vec3 };

/** Someone flying, as last heard. */
export type Flyer = ShipState & {
	userId: string;
	/** When this was true (ms since 1970), to carry them on from. */
	at: number;
};

/** Says where you are now, for others signed in to see. */
export async function fly(userId: string, state: ShipState): Promise<void> {
	try {
		await realtime.upsertPresence({
			presenceId: userId,
			status: FLYING,
			metadata: { p: state.p, v: state.v },
			permissions: [Permission.read(Role.users())]
		});
	} catch (e) {
		throw toDataError(e);
	}
}

function vec(value: unknown): Vec3 | null {
	if (!Array.isArray(value) || value.length !== 3) return null;
	if (!value.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
	return [value[0], value[1], value[2]] as Vec3;
}

/** A presence as a ship, or null when it is not one (anyone could write its metadata wrong). */
export function readFlyer(presence: {
	userId: string;
	status?: string | null;
	metadata?: unknown;
	$updatedAt: string;
}): Flyer | null {
	if (presence.status !== FLYING) return null;
	const meta = presence.metadata as { p?: unknown; v?: unknown } | null | undefined;
	const p = vec(meta?.p);
	const v = vec(meta?.v);
	const at = Date.parse(presence.$updatedAt);
	if (!p || !v || !Number.isFinite(at)) return null;
	return { userId: presence.userId, p, v, at };
}

/** Who is flying now. */
export async function listFlying(): Promise<Flyer[]> {
	try {
		const list = await presences.list({
			queries: [Query.equal('status', [FLYING]), Query.limit(FLYING_READ)]
		});
		return list.presences.map(readFlyer).filter((f): f is Flyer => f !== null);
	} catch (e) {
		throw toDataError(e);
	}
}

/**
 * Calls `onFlyer` each time someone's ship moves or starts, and `onGone` with
 * their user id when it lands (or stops reading as a ship), until the returned
 * function is called. `onError` hears when the live updates could not start.
 */
export function watchFlying(
	onFlyer: (flyer: Flyer) => void,
	onGone: (userId: string) => void,
	onError?: (error: DataError) => void
): () => void {
	let stopped = false;
	const subscription = realtime.subscribe(
		[Channel.presences()],
		(event: RealtimeResponseEvent<Models.Presence>) => {
			if (stopped) return;
			const gone = event.events.some((name) => name.endsWith('.delete'));
			const flyer = gone ? null : readFlyer(event.payload);
			if (flyer) onFlyer(flyer);
			else onGone(event.payload.userId);
		}
	);
	subscription.catch((e: unknown) => {
		if (!stopped) onError?.(toDataError(e));
	});
	return () => {
		stopped = true;
		subscription.then((s) => s.unsubscribe()).catch(() => undefined);
	};
}

/** Takes your ship out of the sky now (signing out); already gone is fine. */
export async function land(userId: string): Promise<void> {
	try {
		await presences.delete({ presenceId: userId });
	} catch (e) {
		const error = toDataError(e);
		if (error.code !== 'not-found') throw error;
	}
}
