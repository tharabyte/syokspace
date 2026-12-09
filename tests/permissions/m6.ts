import {
	AppwriteException,
	Client,
	ExecutionMethod,
	Functions,
	ID,
	Query,
	Storage,
	TablesDB,
	Users,
	type Models
} from 'node-appwrite';
import { expect } from 'vitest';
import { variables } from '../../src/env.ts';
import { BUCKETS, DATABASE_ID, FUNCTIONS, PEOPLE_PATHS, TABLES } from '../../src/lib/data/ids.ts';

// Shared setup for the station and letter permission tests (M6): throwaway
// people with profiles, each signed in with their own session, and a way to
// run the deployed Fn people (at /stations and /letters) and Fn notes as
// them, through Appwrite. Every user, row and file made is removed by
// `cleanUp`.

export const KEY = process.env.APPWRITE_API_KEY ?? '';

/** A public env var from src/env.ts: the environment's value, else its default. */
function publicVar(name: keyof typeof variables): string {
	const result = variables[name].schema['~standard'].validate(process.env[name]);
	if (result instanceof Promise || result.issues) throw new Error(`${name} is not usable`);
	return String(result.value);
}

export const ENDPOINT = publicVar('PUBLIC_APPWRITE_ENDPOINT');
export const PROJECT = publicVar('PUBLIC_APPWRITE_PROJECT_ID');

export const where = {
	profiles: { databaseId: DATABASE_ID, tableId: TABLES.profiles },
	stations: { databaseId: DATABASE_ID, tableId: TABLES.stations },
	members: { databaseId: DATABASE_ID, tableId: TABLES.stationMembers },
	notes: { databaseId: DATABASE_ID, tableId: TABLES.notes },
	replies: { databaseId: DATABASE_ID, tableId: TABLES.replies },
	links: { databaseId: DATABASE_ID, tableId: TABLES.links },
	letters: { databaseId: DATABASE_ID, tableId: TABLES.letters },
	bodies: { databaseId: DATABASE_ID, tableId: TABLES.letterBodies },
	watches: { databaseId: DATABASE_ID, tableId: TABLES.watches },
	reports: { databaseId: DATABASE_ID, tableId: TABLES.reports },
	posts: { databaseId: DATABASE_ID, tableId: TABLES.posts },
	photos: { bucketId: BUCKETS.photos }
} as const;

export type Person = {
	id: string;
	/** The session secret, for a client of another SDK acting as them (presences). */
	session: string;
	/** Their signed-in client, for any other service (Account). */
	client: Client;
	tables: TablesDB;
	functions: Functions;
	storage: Storage;
};

export type Ran = { status: number; body: Record<string, unknown> & { error?: string } };

/** A deployed function to run, and for Fn people the area's path. */
export type Target = { functionId: string; xpath?: string };

export const RUN = {
	account: { functionId: FUNCTIONS.people, xpath: PEOPLE_PATHS.account },
	stations: { functionId: FUNCTIONS.people, xpath: PEOPLE_PATHS.stations },
	letters: { functionId: FUNCTIONS.people, xpath: PEOPLE_PATHS.letters },
	notes: { functionId: FUNCTIONS.notes }
} as const satisfies Record<string, Target>;

/** Resolves with the AppwriteException the call was refused with. */
export async function refused(call: Promise<unknown>): Promise<AppwriteException> {
	try {
		await call;
	} catch (e) {
		if (e instanceof AppwriteException) return e;
		throw e;
	}
	throw new Error('expected Appwrite to refuse this, and it allowed it');
}

/** Whether this person can read the row: Appwrite answers 404 for a row they may not read. */
export async function canRead(
	who: Person | TablesDB,
	at: { databaseId: string; tableId: string },
	rowId: string
): Promise<boolean> {
	const tables = who instanceof TablesDB ? who : who.tables;
	try {
		await tables.getRow({ ...at, rowId });
		return true;
	} catch (e) {
		if (e instanceof AppwriteException && [401, 403, 404].includes(e.code)) return false;
		throw e;
	}
}

export function world(label: string) {
	const server = new Client().setEndpoint(ENDPOINT).setProject(PROJECT).setKey(KEY);
	const users = new Users(server);
	const serverTables = new TablesDB(server);
	const serverStorage = new Storage(server);
	const guestClient = new Client().setEndpoint(ENDPOINT).setProject(PROJECT);
	const run = Math.random().toString(36).slice(2, 8);
	const made: string[] = [];
	const files: string[] = [];
	const stations: string[] = [];

	/** A new user with a profile and a session of their own, acting through a client like the app's. */
	async function person(name: string): Promise<Person> {
		const user = await users.create({
			userId: ID.unique(),
			email: `perm-${label}-${run}-${name}@example.com`,
			name: `perm ${name}`
		});
		made.push(user.$id);
		await serverTables.createRow({
			...where.profiles,
			rowId: user.$id,
			data: { handle: `p${label}${run}${name}`.slice(0, 20), name, hue: 220, ship: 'kestrel' },
			permissions: []
		});
		const session = await users.createSession({ userId: user.$id });
		const client = new Client()
			.setEndpoint(ENDPOINT)
			.setProject(PROJECT)
			.setSession(session.secret);
		return {
			id: user.$id,
			session: session.secret,
			client,
			tables: new TablesDB(client),
			functions: new Functions(client),
			storage: new Storage(client)
		};
	}

	/** Runs a deployed function as this person, through Appwrite, waiting for its answer. */
	async function call(target: Target, who: Person, body: object): Promise<Ran> {
		const execution = await who.functions.createExecution({
			...target,
			body: JSON.stringify(body),
			method: ExecutionMethod.POST,
			async: false
		});
		expect(execution.status, execution.errors).toBe('completed');
		return {
			status: execution.responseStatusCode,
			body: JSON.parse(execution.responseBody) as Ran['body']
		};
	}

	/** Founds a station as this person and remembers it for cleaning up. */
	async function found(who: Person, visibility: 'public' | 'private'): Promise<string> {
		const stationId = ID.unique();
		stations.push(stationId);
		const answer = await call(RUN.stations, who, {
			action: 'found',
			stationId,
			name: `perm ${run} ${visibility}`,
			place: 'star:91262',
			model: 'rotor-nexus',
			visibility
		});
		expect(answer.status, JSON.stringify(answer.body)).toBe(200);
		return stationId;
	}

	/** A photo uploaded as this person, with no permissions given: Appwrite's defaults apply. */
	async function upload(who: Person): Promise<Models.File> {
		const { InputFile } = await import('node-appwrite/file');
		const file = await who.storage.createFile({
			...where.photos,
			fileId: ID.unique(),
			file: InputFile.fromBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 'photo.jpg')
		});
		files.push(file.$id);
		return file;
	}

	async function removeWhere(at: { databaseId: string; tableId: string }, queries: string[]) {
		const { rows } = await serverTables
			.listRows({ ...at, queries: [...queries, Query.limit(500)] })
			.catch(() => ({ rows: [] as Models.DefaultRow[] }));
		for (const row of rows)
			await serverTables.deleteRow({ ...at, rowId: row.$id }).catch(() => undefined);
	}

	async function cleanUp() {
		for (const id of made) {
			await removeWhere(where.reports, [Query.equal('reporterId', id)]);
			await removeWhere(where.posts, [Query.equal('writerId', id)]);
			for (const at of [where.links, where.replies, where.notes])
				await removeWhere(at, [Query.equal('authorId', id)]);
			const { rows } = await serverTables
				.listRows({ ...where.letters, queries: [Query.equal('fromId', id), Query.limit(500)] })
				.catch(() => ({ rows: [] as Models.DefaultRow[] }));
			for (const letter of rows) {
				await serverTables.deleteRow({ ...where.bodies, rowId: letter.$id }).catch(() => undefined);
				await serverTables
					.deleteRow({ ...where.letters, rowId: letter.$id })
					.catch(() => undefined);
			}
		}
		for (const stationId of stations) {
			await removeWhere(where.members, [Query.equal('stationId', stationId)]);
			await serverTables.deleteRow({ ...where.stations, rowId: stationId }).catch(() => undefined);
		}
		for (const fileId of files)
			await serverStorage.deleteFile({ ...where.photos, fileId }).catch(() => undefined);
		for (const id of made) {
			await serverTables.deleteRow({ ...where.profiles, rowId: id }).catch(() => undefined);
			await users.delete({ userId: id }).catch(() => undefined);
		}
	}

	return {
		run,
		server,
		serverTables,
		serverStorage,
		guestClient,
		guest: new TablesDB(guestClient),
		person,
		call,
		found,
		upload,
		cleanUp,
		users,
		account: (who: Person, body: object) => call(RUN.account, who, body),
		stations: (who: Person, body: object) => call(RUN.stations, who, body),
		letters: (who: Person, body: object) => call(RUN.letters, who, body),
		notes: (who: Person, body: object) => call(RUN.notes, who, body)
	};
}
