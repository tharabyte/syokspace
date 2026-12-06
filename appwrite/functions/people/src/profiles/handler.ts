// Fn people /profiles, as pure logic: what to answer and what to write for one call.
// main.ts wires it to the runtime and to TablesDB; tests pass a fake store.
// The caller is only ever the user id the runtime sets (x-appwrite-user-id),
// never anything in the body.
import { checkProfile, type ProfileInput } from '../shared/profile.ts';

/** The ship everyone starts with. */
export const FIRST_SHIP = 'kestrel';

export type ProfileRequest = {
	method: string;
	/** From the x-appwrite-user-id header; empty for a guest. */
	userId: string;
	bodyText: string;
};

export type Answer = { status: number; body: Record<string, unknown> };

/** A first profile: the checked fields plus the defaults nobody picks yet. */
export type NewProfile = ProfileInput & { ship: string; showPath: boolean };

/** A profiles row as the store hands it back. */
export type StoredProfile = { $id: string } & Record<string, unknown>;

/** Thrown by a store when the unique index on handle (or the row id) refuses a write. */
export class ConflictError extends Error {
	constructor(options?: { cause?: unknown }) {
		super('conflict', options);
		this.name = 'ConflictError';
	}
}

export type ProfileStore = {
	/** The row with this id, or null. */
	get(id: string): Promise<StoredProfile | null>;
	create(id: string, data: NewProfile, permissions: string[]): Promise<StoredProfile>;
	/** Changes only the fields given; the rest of the row stays. */
	update(id: string, data: ProfileInput): Promise<StoredProfile>;
};

export type Deps = { store: ProfileStore; logError: (message: string) => void };

/**
 * Row permissions for a new profile: none. The table grants read("any"), and
 * with nothing on the row nobody can update or delete it except this function.
 */
const ROW_PERMISSIONS: string[] = [];

function parseBody(text: string): object {
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === 'object' && value !== null ? value : {};
	} catch {
		return {};
	}
}

async function save(store: ProfileStore, id: string, input: ProfileInput): Promise<StoredProfile> {
	const update = { name: input.name, handle: input.handle, hue: input.hue };
	if (await store.get(id)) return store.update(id, update);
	try {
		return await store.create(
			id,
			{ ...update, ship: FIRST_SHIP, showPath: false },
			ROW_PERMISSIONS
		);
	} catch (e) {
		// A second tap may have made the row since the read: then change it instead.
		if (e instanceof ConflictError && (await store.get(id))) return store.update(id, update);
		throw e;
	}
}

export async function handleProfiles(
	req: ProfileRequest,
	{ store, logError }: Deps
): Promise<Answer> {
	if (req.method !== 'POST') return { status: 405, body: { error: 'method' } };
	if (!req.userId) return { status: 401, body: { error: 'not-signed-in' } };

	const checked = checkProfile(parseBody(req.bodyText));
	if (!checked.ok) return { status: 400, body: { error: 'invalid', problems: checked.problems } };

	try {
		const profile = await save(store, req.userId, checked.value);
		return { status: 200, body: { profile } };
	} catch (e) {
		if (e instanceof ConflictError) return { status: 409, body: { error: 'handle-taken' } };
		logError(`profiles: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
		return { status: 500, body: { error: 'unknown' } };
	}
}
