import {
	AppwriteException,
	Client,
	ExecutionMethod,
	Functions,
	ID,
	Query,
	TablesDB,
	Users,
	type Models
} from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { variables } from '../../src/env.ts';
import { DATABASE_ID, FUNCTIONS, PEOPLE_PATHS, TABLES } from '../../src/lib/data/ids.ts';

// The profiles rules from docs/data-model.md, checked against Appwrite itself:
// read by anyone, written only through Fn people at /profiles, under the
// caller's own id.
// Runs against the develop project (the Free plan allows one database, so
// there is no separate test database) as throwaway users made with the server
// key, each signed in with their own session. Every user and row made here is
// removed afterwards. Needs APPWRITE_API_KEY (users and rows read and write)
// and Fn people deployed; see docs/testing.md.

const KEY = process.env.APPWRITE_API_KEY ?? '';

/** A public env var from src/env.ts: the environment's value, else its default. */
function publicVar(name: keyof typeof variables): string {
	const result = variables[name].schema['~standard'].validate(process.env[name]);
	if (result instanceof Promise || result.issues) throw new Error(`${name} is not usable`);
	return String(result.value);
}

const ENDPOINT = publicVar('PUBLIC_APPWRITE_ENDPOINT');
const PROJECT = publicVar('PUBLIC_APPWRITE_PROJECT_ID');
const PROFILES = { databaseId: DATABASE_ID, tableId: TABLES.profiles };

type Person = { id: string; tables: TablesDB; functions: Functions };
type Saved = { status: number; body: { profile?: Models.DefaultRow; error?: string } };

// Without a key the suite is skipped; vitest.permissions.config.ts says how to run it.
describe.skipIf(!KEY)('profiles permissions (needs APPWRITE_API_KEY)', () => {
	const server = new Client().setEndpoint(ENDPOINT).setProject(PROJECT).setKey(KEY);
	const users = new Users(server);
	const serverTables = new TablesDB(server);
	const guestClient = new Client().setEndpoint(ENDPOINT).setProject(PROJECT);
	const guest = new TablesDB(guestClient);

	const run = Math.random().toString(36).slice(2, 10);
	const made: string[] = [];
	let ana: Person;
	let ben: Person;
	let cai: Person;

	/** A new user with a session of their own, acting through a client like the app's. */
	async function person(name: string): Promise<Person> {
		const user = await users.create({
			userId: ID.unique(),
			email: `perm-${run}-${name}@example.com`,
			name: `perm ${name}`
		});
		made.push(user.$id);
		const session = await users.createSession({ userId: user.$id });
		const client = new Client()
			.setEndpoint(ENDPOINT)
			.setProject(PROJECT)
			.setSession(session.secret);
		return { id: user.$id, tables: new TablesDB(client), functions: new Functions(client) };
	}

	async function save(who: Person, body: object): Promise<Saved> {
		const execution = await who.functions.createExecution({
			functionId: FUNCTIONS.people,
			xpath: PEOPLE_PATHS.profiles,
			body: JSON.stringify(body),
			method: ExecutionMethod.POST,
			async: false
		});
		expect(execution.status, execution.errors).toBe('completed');
		return {
			status: execution.responseStatusCode,
			body: JSON.parse(execution.responseBody) as Saved['body']
		};
	}

	/** The row as the server sees it, or null. */
	async function rowOf(id: string): Promise<Models.DefaultRow | null> {
		try {
			return await serverTables.getRow({ ...PROFILES, rowId: id });
		} catch (e) {
			if (e instanceof AppwriteException && e.code === 404) return null;
			throw e;
		}
	}

	/** Resolves with the AppwriteException the call was refused with. */
	async function refused(call: Promise<unknown>): Promise<AppwriteException> {
		try {
			await call;
		} catch (e) {
			if (e instanceof AppwriteException) return e;
			throw e;
		}
		throw new Error('expected Appwrite to refuse this, and it allowed it');
	}

	const handle = (suffix: string) => `pt${run}${suffix}`;

	beforeAll(async () => {
		[ana, ben, cai] = await Promise.all([person('ana'), person('ben'), person('cai')]);
	});

	afterAll(async () => {
		for (const id of made) {
			await serverTables.deleteRow({ ...PROFILES, rowId: id }).catch(() => undefined);
			await users.delete({ userId: id }).catch(() => undefined);
		}
	});

	it('Fn people at /profiles makes your profile under your own user id', async () => {
		const saved = await save(ana, { name: 'Ana', handle: handle('a'), hue: 220 });
		expect(saved.status).toBe(200);
		expect(saved.body.profile?.$id).toBe(ana.id);
		expect(await rowOf(ana.id)).toMatchObject({
			$id: ana.id,
			handle: handle('a'),
			ship: 'kestrel'
		});
	});

	it('a guest can read a profile', async () => {
		const row = await guest.getRow({ ...PROFILES, rowId: ana.id });
		expect(row.$id).toBe(ana.id);
	});

	// Find (searchProfiles) as a guest: handle by its start, name by a word in any case. Fails
	// if the full-text index name_search is missing on the project (Appwrite refuses search).
	it('a guest finds a profile by the start of its handle and by a word of its name', async () => {
		const word = `Seek${run}`;
		const saved = await save(ana, { name: `Ana ${word}`, handle: handle('a'), hue: 220 });
		expect(saved.status).toBe(200);
		const ids = async (match: string) =>
			(await guest.listRows({ ...PROFILES, queries: [match, Query.limit(5)] })).rows.map(
				(r) => r.$id
			);
		expect(await ids(Query.startsWith('handle', handle('')))).toContain(ana.id);
		expect(await ids(Query.search('name', word.toLowerCase()))).toEqual([ana.id]);
	});

	it('a signed-in person cannot create a profiles row directly', async () => {
		const e = await refused(
			ben.tables.createRow<Models.DefaultRow>({
				...PROFILES,
				rowId: ben.id,
				data: { name: 'Ben', handle: handle('b'), hue: 40, ship: 'kestrel', showPath: false }
			})
		);
		expect([401, 403]).toContain(e.code);
		expect(await rowOf(ben.id)).toBeNull();
	});

	it('nobody can update or delete a profile row directly, their own or another', async () => {
		const before = await rowOf(ana.id);
		for (const [who, verb] of [
			[ana, 'own'],
			[ben, 'other']
		] as const) {
			const update = await refused(
				who.tables.updateRow<Models.DefaultRow>({
					...PROFILES,
					rowId: ana.id,
					data: { name: `x ${verb}` }
				})
			);
			expect([401, 403, 404], `update ${verb}`).toContain(update.code);
			const remove = await refused(who.tables.deleteRow({ ...PROFILES, rowId: ana.id }));
			expect([401, 403, 404], `delete ${verb}`).toContain(remove.code);
		}
		expect(await rowOf(ana.id)).toEqual(before);
	});

	it('a second person taking the same handle gets 409 handle-taken', async () => {
		const saved = await save(ben, { name: 'Ben', handle: handle('a'), hue: 40 });
		expect(saved).toEqual({ status: 409, body: { error: 'handle-taken' } });
		expect(await rowOf(ben.id)).toBeNull();
	});

	it('a body claiming another user id still writes only the caller row', async () => {
		const saved = await save(cai, {
			name: 'Cai',
			handle: handle('c'),
			hue: 150,
			$id: ben.id,
			id: ben.id,
			userId: ben.id
		});
		expect(saved.status).toBe(200);
		expect(saved.body.profile?.$id).toBe(cai.id);
		expect(await rowOf(cai.id)).toMatchObject({ $id: cai.id, handle: handle('c') });
		expect(await rowOf(ben.id)).toBeNull();
	});

	it('a guest cannot run Fn people at /profiles', async () => {
		const e = await refused(
			new Functions(guestClient).createExecution({
				functionId: FUNCTIONS.people,
				xpath: PEOPLE_PATHS.profiles,
				body: JSON.stringify({ name: 'Guest', handle: handle('g'), hue: 40 }),
				method: ExecutionMethod.POST,
				async: false
			})
		);
		expect([401, 403]).toContain(e.code);
	});

	it('Fn people answers 404 not-found at a path it has no area for', async () => {
		const before = await rowOf(ben.id);
		const execution = await ben.functions.createExecution({
			functionId: FUNCTIONS.people,
			xpath: '/nowhere',
			body: JSON.stringify({ name: 'Ben', handle: handle('b'), hue: 40 }),
			method: ExecutionMethod.POST,
			async: false
		});
		expect(execution.status, execution.errors).toBe('completed');
		expect(execution.responseStatusCode).toBe(404);
		expect(JSON.parse(execution.responseBody)).toEqual({ error: 'not-found' });
		expect(await rowOf(ben.id)).toEqual(before);
	});

	// Editing your profile later (M6.5): the same call changes name, handle and colour.
	it('changing your name, handle and colour later updates your row and keeps the rest', async () => {
		const before = await rowOf(ana.id);
		const saved = await save(ana, { name: 'Ana Lee', handle: handle('a2'), hue: 270 });
		expect(saved.status).toBe(200);
		expect(saved.body.profile).toMatchObject({
			$id: ana.id,
			name: 'Ana Lee',
			handle: handle('a2')
		});
		expect(await rowOf(ana.id)).toMatchObject({
			$id: ana.id,
			name: 'Ana Lee',
			handle: handle('a2'),
			hue: 270,
			ship: before?.ship as unknown,
			showPath: before?.showPath as unknown,
			$createdAt: before?.$createdAt
		});
	});

	it('the handle you left is free for someone else; the one you took is not', async () => {
		const cais = await rowOf(cai.id);
		const taken = await save(cai, { name: 'Cai', handle: handle('a2'), hue: 150 });
		expect(taken).toEqual({ status: 409, body: { error: 'handle-taken' } });
		expect(await rowOf(cai.id)).toEqual(cais);
		const freed = await save(cai, { name: 'Cai', handle: handle('a'), hue: 150 });
		expect(freed.status).toBe(200);
		expect(await rowOf(cai.id)).toMatchObject({ handle: handle('a') });
		expect(await rowOf(ana.id)).toMatchObject({ handle: handle('a2') });
	});

	it('a guest finds you by your new handle, and no longer by the old one', async () => {
		const ids = async (start: string) =>
			(
				await guest.listRows({
					...PROFILES,
					queries: [Query.startsWith('handle', start), Query.limit(5)]
				})
			).rows.map((r) => r.$id);
		expect(await ids(handle('a2'))).toEqual([ana.id]);
		expect(await ids(handle('a'))).not.toContain(ben.id);
		expect(await ids(handle('a'))).toContain(cai.id);
	});

	it('a caller cannot set the user id header the function trusts', async () => {
		// Appwrite refuses any x-appwrite header from a caller, so the function
		// never sees a user id the caller chose.
		const before = await rowOf(cai.id);
		const e = await refused(
			ben.functions.createExecution({
				functionId: FUNCTIONS.people,
				xpath: PEOPLE_PATHS.profiles,
				body: JSON.stringify({ name: 'Ben', handle: handle('b'), hue: 40 }),
				method: ExecutionMethod.POST,
				async: false,
				headers: { 'x-appwrite-user-id': cai.id }
			})
		);
		expect(e.code).toBe(400);
		expect(await rowOf(ben.id)).toBeNull();
		expect(await rowOf(cai.id)).toEqual(before);
	});
});
