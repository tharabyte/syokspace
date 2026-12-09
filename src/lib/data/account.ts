import { ExecutionMethod, ID, OAuthProvider } from 'appwrite';
import { account, functions } from './client.ts';
import { DataError, toDataError } from './errors.ts';
import { readExecution } from './execution.ts';
import { FUNCTIONS, PEOPLE_PATHS } from './ids.ts';
import { getProfile } from './profiles.ts';

// Signing in and out. Both ways in (Google and an email link) come back to
// AUTH_PATH with a userId and a secret, which finishSignIn turns into a
// session. The token flow needs no third-party cookie, so it works in
// browsers that block them.

/** Where Google and the email link send people back to. */
export const AUTH_PATH = '/auth';

/** The signed-in person, as Appwrite knows them. Their profile is separate. */
export type Me = { id: string; name: string; email: string };

/** The signed-in person, or null for a guest. */
export async function currentUser(): Promise<Me | null> {
	try {
		const user = await account.get();
		return { id: user.$id, name: user.name, email: user.email };
	} catch (e) {
		const error = toDataError(e);
		if (error.code === 'not-signed-in') return null;
		throw error;
	}
}

/** Leaves the page for Google; it comes back to AUTH_PATH. */
export function startGoogleSignIn(origin: string): void {
	try {
		account.createOAuth2Token({
			provider: OAuthProvider.Google,
			success: `${origin}${AUTH_PATH}`,
			failure: `${origin}${AUTH_PATH}?failed=google`
		});
	} catch (e) {
		throw toDataError(e);
	}
}

/** Emails a sign-in link that opens AUTH_PATH. Works for new and returning people. */
export async function sendSignInLink(email: string, origin: string): Promise<void> {
	try {
		await account.createMagicURLToken({ userId: ID.unique(), email, url: `${origin}${AUTH_PATH}` });
	} catch (e) {
		throw toDataError(e);
	}
}

/** Turns the userId and secret from the link or from Google into a session. */
export async function finishSignIn(userId: string, secret: string): Promise<void> {
	if (!userId || !secret) throw new DataError('invalid');
	try {
		await account.createSession({ userId, secret });
	} catch (e) {
		throw toDataError(e);
	}
}

/** Ends this device's session. Already signed out counts as done. */
export async function signOut(): Promise<void> {
	try {
		await account.deleteSession({ sessionId: 'current' });
	} catch (e) {
		const error = toDataError(e);
		if (error.code !== 'not-signed-in') throw error;
	}
}

/** Runs of Fn people /account one delete sends at most, each up to its time budget. */
export const DELETE_ROUNDS = 5;

/** Who this page last saw deleting, for a retry once their session has gone. */
let deleting: string | null = null;

/** Your user id, while your session lasts; else the one this page saw start deleting. */
async function whoIsDeleting(): Promise<string | null> {
	try {
		deleting = (await account.get()).$id;
	} catch (e) {
		const error = toDataError(e);
		if (error.code !== 'not-signed-in' && error.code !== 'not-allowed') throw error;
	}
	return deleting;
}

/**
 * A run refused for want of a session (401, 403): your account went (a deleted
 * user's session is refused) or your session ended. Your profile, readable by
 * anyone, tells which: gone means done; still there means signed out.
 */
async function afterRefusal(error: DataError, me: string | null): Promise<void> {
	if (error.code !== 'not-signed-in' && error.code !== 'not-allowed') throw error;
	if (me && (await getProfile(me)) === null) return;
	throw new DataError('signed-out', { cause: error });
}

/**
 * Deletes your account and what goes with it, for good (Fn people at
 * /account, D-044): your notes (one someone else replied to stays as a
 * removed note, D-045), your replies, links, reports, watches and presence,
 * letters to you and your letters not yet opened, your place in stations (a
 * station only you are in closes), your profile, then the account itself, so
 * this session ends with it. Letters you wrote that were already opened stay
 * with their recipient, their writer NO_LONGER_HERE.
 *
 * Throws DataError 'hand-over-first', with `stationIds`, before anything is
 * deleted while you built a station another member is in: hand each over
 * (handOver in stations.ts) and call this again.
 *
 * One run works up to about 20 s and answers more when work is left; this
 * sends it again at once, up to DELETE_ROUNDS runs. Resolves once the account
 * is gone. Throws DataError 'signed-out' when your session ended first (sign
 * in again to finish), or 'unknown' / 'offline' (outcomeUnknown) when it
 * stopped part way: calling this again finishes it.
 */
export async function deleteAccount(): Promise<void> {
	const me = await whoIsDeleting();
	for (let round = 0; round < DELETE_ROUNDS; round++) {
		let answer: { deleted?: unknown; more?: unknown };
		try {
			const run = await functions.createExecution({
				functionId: FUNCTIONS.people,
				xpath: PEOPLE_PATHS.account,
				body: JSON.stringify({ action: 'delete' }),
				method: ExecutionMethod.POST,
				async: false
			});
			answer = readExecution(run) as typeof answer;
		} catch (e) {
			return afterRefusal(toDataError(e), me);
		}
		if (answer.deleted === true) return;
		if (answer.more !== true) throw new DataError('unknown', { cause: answer });
	}
	throw new DataError('unknown', { cause: `still more after ${DELETE_ROUNDS} rounds` });
}
