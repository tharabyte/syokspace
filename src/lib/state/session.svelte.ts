// Who is flying: a guest, someone signed in who has not named themselves yet,
// or someone with a profile. The data functions come in as deps so tests pass
// stand-ins; the real ones load on first use, in the browser.
import type { Me } from '#lib/data/account.ts';
import { DataError, type DataErrorCode } from '#lib/data/errors.ts';
import type { ProfileRow } from '#lib/data/types.ts';
import type { ProfileInput } from '#lib/profile.ts';
import { deviceStorage, type DeviceStorage } from './device.ts';

export type SessionStatus = 'checking' | 'guest' | 'naming' | 'ready';

export type SessionDeps = {
	currentUser: () => Promise<Me | null>;
	getProfile: (userId: string) => Promise<ProfileRow | null>;
	saveProfile: (input: ProfileInput) => Promise<ProfileRow>;
	signOut: () => Promise<void>;
	/** Deletes your account and all that goes with it (Fn people at /account). */
	deleteAccount: () => Promise<void>;
	sendSignInLink: (email: string, origin: string) => Promise<void>;
	/** Navigates away; it only returns (or rejects) when it could not. */
	startGoogleSignIn: (origin: string) => void | Promise<void>;
};

const account = () => import('#lib/data/account.ts');
const profiles = () => import('#lib/data/profiles.ts');

const realDeps: SessionDeps = {
	currentUser: async () => (await account()).currentUser(),
	getProfile: async (userId) => (await profiles()).getProfile(userId),
	saveProfile: async (input) => (await profiles()).saveProfile(input),
	signOut: async () => (await account()).signOut(),
	deleteAccount: async () => (await account()).deleteAccount(),
	sendSignInLink: async (email, origin) => (await account()).sendSignInLink(email, origin),
	startGoogleSignIn: async (origin) => (await account()).startGoogleSignIn(origin)
};

/** Marks a delete under way for one user on this device, so one cut short can be finished. */
const deletingKey = (userId: string) => `syokspace:deleting:${userId}`;

/** The code a screen words; anything that is not a DataError is unknown. */
const codeOf = (e: unknown): DataErrorCode => (e instanceof DataError ? e.code : 'unknown');

export class Session {
	status = $state<SessionStatus>('checking');
	me = $state<Me | null>(null);
	profile = $state<ProfileRow | null>(null);
	/** Why the last check could not tell who you are (offline, say); null when it could. */
	problem = $state<DataErrorCode | null>(null);
	/** You deleted your account here and it stopped after your profile went: finish it, not who is flying. */
	unfinishedDelete = $state(false);
	/** Delete my account was refused: these stations you keep have others in them (D-045). */
	handOverFirst = $state.raw<readonly string[]>([]);

	#deps: SessionDeps;
	#store: DeviceStorage;

	constructor(deps: SessionDeps = realDeps, storage: DeviceStorage = deviceStorage) {
		this.#deps = deps;
		this.#store = storage;
	}

	/** Asks Appwrite who this is: a guest, someone to name, or someone ready. */
	async check(): Promise<void> {
		this.status = 'checking';
		try {
			const me = await this.#deps.currentUser();
			const profile = me ? await this.#deps.getProfile(me.id) : null;
			this.me = me;
			this.profile = profile;
			this.problem = null;
			this.status = !me ? 'guest' : profile ? 'ready' : 'naming';
			this.unfinishedDelete =
				this.status === 'naming' && !!me && this.#store.get(deletingKey(me.id)) === 'on';
		} catch (e) {
			this.me = null;
			this.profile = null;
			this.problem = codeOf(e);
			this.status = 'guest';
		}
	}

	/** Saves who is flying. Null when saved; otherwise the code ('taken', 'offline', ...). */
	async saveProfile(input: ProfileInput): Promise<DataErrorCode | null> {
		try {
			this.profile = await this.#deps.saveProfile(input);
			this.status = 'ready';
			return null;
		} catch (e) {
			return codeOf(e);
		}
	}

	/** Ends this device's session. Null when done; you stay signed in when it fails. */
	async signOut(): Promise<DataErrorCode | null> {
		try {
			await this.#deps.signOut();
		} catch (e) {
			return codeOf(e);
		}
		this.me = null;
		this.profile = null;
		this.status = 'guest';
		return null;
	}

	/**
	 * Deletes your account for good. Null when it is gone: you fly on as a
	 * guest. Otherwise the code, and you stay signed in ('offline' or
	 * 'unknown': it may have gone, and trying again finishes it).
	 */
	async deleteAccount(): Promise<DataErrorCode | null> {
		const id = this.me?.id;
		// remembered first: a run cut after the profile went is finished on the next visit
		if (id) this.#store.set(deletingKey(id), 'on');
		try {
			await this.#deps.deleteAccount();
		} catch (e) {
			const code = codeOf(e);
			// the run ended this session: a guest here, the mark kept to finish next time
			if (code === 'signed-out') this.#forget();
			if (code === 'hand-over-first') {
				// refused before anything went: nothing to finish
				this.handOverFirst = e instanceof DataError ? (e.stationIds ?? []) : [];
				if (id) this.#store.set(deletingKey(id), '');
			}
			return code;
		}
		if (id) this.#store.set(deletingKey(id), '');
		this.me = null;
		this.profile = null;
		this.unfinishedDelete = false;
		this.status = 'guest';
		return null;
	}

	#forget(): void {
		this.me = null;
		this.profile = null;
		this.unfinishedDelete = false;
		this.status = 'guest';
	}

	/** Emails a sign-in link that comes back to `origin`. Null when sent. */
	async sendLink(email: string, origin: string): Promise<DataErrorCode | null> {
		try {
			await this.#deps.sendSignInLink(email, origin);
			return null;
		} catch (e) {
			return codeOf(e);
		}
	}

	/** Leaves for Google, which comes back to `origin`. A code only when it could not leave. */
	async continueWithGoogle(origin: string): Promise<DataErrorCode | null> {
		try {
			await this.#deps.startGoogleSignIn(origin);
			return null;
		} catch (e) {
			return codeOf(e);
		}
	}
}
