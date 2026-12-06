import {
	AppwriteException,
	Client,
	ID,
	Permission,
	Query,
	Role,
	TablesDB,
	Users,
	type Models
} from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { variables } from '../../src/env.ts';
import { DATABASE_ID, TABLES } from '../../src/lib/data/ids.ts';

// The watches rules from docs/data-model.md, checked against Appwrite itself:
// people write their own watches straight from the browser, and a watch is
// read and removed by its owner alone. Runs against the develop project as
// throwaway users made with the server key; every user and row made here is
// removed afterwards. See docs/testing.md.

const KEY = process.env.APPWRITE_API_KEY ?? '';

function publicVar(name: keyof typeof variables): string {
	const result = variables[name].schema['~standard'].validate(process.env[name]);
	if (result instanceof Promise || result.issues) throw new Error(`${name} is not usable`);
	return String(result.value);
}

const ENDPOINT = publicVar('PUBLIC_APPWRITE_ENDPOINT');
const PROJECT = publicVar('PUBLIC_APPWRITE_PROJECT_ID');
const WATCHES = { databaseId: DATABASE_ID, tableId: TABLES.watches };
const PLACE = 'star:91262';

type Person = { id: string; tables: TablesDB };

describe.skipIf(!KEY)('watches permissions (needs APPWRITE_API_KEY)', () => {
	const server = new Client().setEndpoint(ENDPOINT).setProject(PROJECT).setKey(KEY);
	const users = new Users(server);
	const serverTables = new TablesDB(server);
	const guest = new TablesDB(new Client().setEndpoint(ENDPOINT).setProject(PROJECT));

	const run = Math.random().toString(36).slice(2, 10);
	const madeUsers: string[] = [];
	const madeRows: string[] = [];
	let ana: Person;
	let ben: Person;

	async function person(name: string): Promise<Person> {
		const user = await users.create({
			userId: ID.unique(),
			email: `perm-${run}-${name}@example.com`,
			name: `perm ${name}`
		});
		madeUsers.push(user.$id);
		const session = await users.createSession({ userId: user.$id });
		const client = new Client()
			.setEndpoint(ENDPOINT)
			.setProject(PROJECT)
			.setSession(session.secret);
		return { id: user.$id, tables: new TablesDB(client) };
	}

	/** A watch as the app writes it: read and delete for its owner alone. */
	async function watch(who: Person): Promise<Models.DefaultRow> {
		const row = await who.tables.createRow<Models.DefaultRow>({
			...WATCHES,
			rowId: ID.unique(),
			data: { place: PLACE },
			permissions: [Permission.read(Role.user(who.id)), Permission.delete(Role.user(who.id))]
		});
		madeRows.push(row.$id);
		return row;
	}

	async function rowOf(id: string): Promise<Models.DefaultRow | null> {
		try {
			return await serverTables.getRow({ ...WATCHES, rowId: id });
		} catch (e) {
			if (e instanceof AppwriteException && e.code === 404) return null;
			throw e;
		}
	}

	async function refused(call: Promise<unknown>): Promise<AppwriteException> {
		try {
			await call;
		} catch (e) {
			if (e instanceof AppwriteException) return e;
			throw e;
		}
		throw new Error('expected Appwrite to refuse this, and it allowed it');
	}

	beforeAll(async () => {
		ana = await person('ana');
		ben = await person('ben');
	});

	afterAll(async () => {
		for (const id of madeRows)
			await serverTables.deleteRow({ ...WATCHES, rowId: id }).catch(() => undefined);
		for (const id of madeUsers) await users.delete({ userId: id }).catch(() => undefined);
	});

	it('a guest cannot watch a place', async () => {
		const e = await refused(
			guest.createRow<Models.DefaultRow>({ ...WATCHES, rowId: ID.unique(), data: { place: PLACE } })
		);
		expect([401, 403]).toContain(e.code);
	});

	it('a signed-in person watches a place and reads it back', async () => {
		const row = await watch(ana);
		const list = await ana.tables.listRows({ ...WATCHES, queries: [Query.limit(100)] });
		expect(list.rows.map((r) => r.$id)).toContain(row.$id);
	});

	it('nobody else can read, change or remove your watch', async () => {
		const row = await watch(ana);
		const list = await ben.tables.listRows({ ...WATCHES, queries: [Query.limit(100)] });
		expect(list.rows.map((r) => r.$id)).not.toContain(row.$id);
		const listed = await guest.listRows({ ...WATCHES, queries: [Query.limit(100)] });
		expect(listed.rows.map((r) => r.$id)).not.toContain(row.$id);
		const get = await refused(ben.tables.getRow({ ...WATCHES, rowId: row.$id }));
		expect([401, 403, 404]).toContain(get.code);
		const change = await refused(
			ben.tables.updateRow<Models.DefaultRow>({
				...WATCHES,
				rowId: row.$id,
				data: { place: 'star:0' }
			})
		);
		expect([401, 403, 404]).toContain(change.code);
		const remove = await refused(ben.tables.deleteRow({ ...WATCHES, rowId: row.$id }));
		expect([401, 403, 404]).toContain(remove.code);
		expect(await rowOf(row.$id)).toMatchObject({ place: PLACE });
	});

	it('you cannot hand someone else read of a watch', async () => {
		const e = await refused(
			ana.tables.createRow<Models.DefaultRow>({
				...WATCHES,
				rowId: ID.unique(),
				data: { place: PLACE },
				permissions: [Permission.read(Role.user(ben.id))]
			})
		);
		expect([400, 401, 403]).toContain(e.code);
	});

	it('you can stop watching', async () => {
		const row = await watch(ana);
		await ana.tables.deleteRow({ ...WATCHES, rowId: row.$id });
		expect(await rowOf(row.$id)).toBeNull();
	});
});
