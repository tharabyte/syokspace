import { ID, OAuthProvider } from 'appwrite';
import { account } from './client.ts';
import { DataError, toDataError } from './errors.ts';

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
