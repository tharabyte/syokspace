import {
	AppwriteException,
	Client,
	ID,
	Permission,
	Presences,
	Query,
	Realtime,
	Role
} from 'appwrite';
import { Client as ServerClient, Users } from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { variables } from '../../src/env.ts';

// Other travellers (docs/data-model.md, Presence): a signed-in person writes
// one presence under their own user id, read by anyone signed in. Checked against Appwrite itself on the develop project, as
// throwaway users made with the server key; all are removed afterwards. People
// act through the web SDK, as the app does: it takes the user from the session.

const KEY = process.env.APPWRITE_API_KEY ?? '';

function publicVar(name: keyof typeof variables): string {
	const result = variables[name].schema['~standard'].validate(process.env[name]);
	if (result instanceof Promise || result.issues) throw new Error(`${name} is not usable`);
	return String(result.value);
}

const ENDPOINT = publicVar('PUBLIC_APPWRITE_ENDPOINT');
const PROJECT = publicVar('PUBLIC_APPWRITE_PROJECT_ID');
const STATUS = 'flying';

type Person = { id: string; presences: Presences; realtime: Realtime };

describe.skipIf(!KEY)('presence permissions (needs APPWRITE_API_KEY)', () => {
	const server = new ServerClient().setEndpoint(ENDPOINT).setProject(PROJECT).setKey(KEY);
	const users = new Users(server);
	const guest = new Presences(new Client().setEndpoint(ENDPOINT).setProject(PROJECT));

	const run = Math.random().toString(36).slice(2, 10);
	const made: string[] = [];
	let ana: Person;
	let ben: Person;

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
		return { id: user.$id, presences: new Presences(client), realtime: new Realtime(client) };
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

	/** As the app writes it: under your own id, read for anyone signed in. */
	const fly = (who: Person, metadata: object) =>
		who.presences.upsert({
			presenceId: who.id,
			status: STATUS,
			metadata,
			permissions: [Permission.read(Role.users())]
		});

	beforeAll(async () => {
		ana = await person('ana');
		ben = await person('ben');
	});

	afterAll(async () => {
		for (const id of made) await users.delete({ userId: id }).catch(() => undefined);
	});

	// Appwrite gives the guests role no presences.read scope: guests see no other ships.
	it('a guest can neither read nor write presences', async () => {
		const read = await refused(guest.list({ queries: [Query.limit(1)] }));
		expect([401, 403]).toContain(read.code);
		const e = await refused(guest.upsert({ presenceId: ID.unique(), status: STATUS }));
		expect([401, 403]).toContain(e.code);
	});

	it('a signed-in person flies under their own user id, and others signed in see them', async () => {
		const at = { p: [1.25, -0.5, 7.75], v: [0, 0, -0.01], ship: 'kestrel' };
		const mine = await fly(ana, at);
		expect(mine.userId).toBe(ana.id);
		const list = await ben.presences.list({
			queries: [Query.equal('status', [STATUS]), Query.limit(100)]
		});
		const seen = list.presences.find((p) => p.$id === ana.id);
		expect(seen?.userId).toBe(ana.id);
		expect(seen?.metadata).toMatchObject(at);
	});

	it('nobody else can change or remove your presence', async () => {
		await fly(ana, { p: [0, 0, 0] });
		const change = await refused(
			ben.presences.update({ presenceId: ana.id, metadata: { p: [9, 9, 9] } })
		);
		expect([401, 403, 404]).toContain(change.code);
		const remove = await refused(ben.presences.delete({ presenceId: ana.id }));
		expect([401, 403, 404]).toContain(remove.code);
		const still = await ben.presences.get({ presenceId: ana.id });
		expect(still.metadata).toMatchObject({ p: [0, 0, 0] });
	});

	it('nobody can fly under someone else’s presence', async () => {
		await fly(ana, { p: [0, 0, 0] });
		const e = await refused(
			ben.presences.upsert({
				presenceId: ana.id,
				status: STATUS,
				metadata: { p: [5, 5, 5] },
				permissions: [Permission.read(Role.users())]
			})
		);
		expect([401, 403, 404, 409]).toContain(e.code);
		const still = await ben.presences.get({ presenceId: ana.id });
		expect(still.userId).toBe(ana.id);
	});

	it('you can land: your presence goes', async () => {
		await fly(ana, { p: [0, 0, 0] });
		await ana.presences.delete({ presenceId: ana.id });
		const e = await refused(ben.presences.get({ presenceId: ana.id }));
		expect(e.code).toBe(404);
	});

	// The app tells its ship over the live connection, as presence/fly() does.
	it('a presence sent over the live connection is seen by others signed in', async () => {
		// the web SDK's live connection keeps its heartbeat on window
		(globalThis as { window?: unknown }).window ??= globalThis;
		const live = await ana.realtime.subscribe(['presences'], () => undefined);
		// Appwrite can take a presence sent at once on connecting before the connection's
		// sign-in has landed, and drop it as a guest's. The app first tells its ship a tick
		// (2 s) after connecting and tells it again every tick, so this waits as the app does.
		await new Promise((r) => setTimeout(r, 2000));
		try {
			await ana.realtime.upsertPresence({
				presenceId: ana.id,
				status: STATUS,
				metadata: { p: [3, 2, 1], v: [0, 0, 0] },
				permissions: [Permission.read(Role.users())]
			});
			let seen: unknown = null;
			for (let i = 0; i < 20 && !seen; i++) {
				seen = await ben.presences.get({ presenceId: ana.id }).catch(() => null);
				if (!seen) await new Promise((r) => setTimeout(r, 250));
			}
			expect(seen).toMatchObject({ userId: ana.id, metadata: { p: [3, 2, 1] } });
		} finally {
			await live.unsubscribe();
		}
	}, 20_000);

	it('someone signed in hears another ship move, live', async () => {
		(globalThis as { window?: unknown }).window ??= globalThis;
		const heard: { events: string[]; payload: { userId?: string } }[] = [];
		const live = await ben.realtime.subscribe(['presences'], (e) =>
			heard.push(e as { events: string[]; payload: { userId?: string } })
		);
		await new Promise((r) => setTimeout(r, 2000));
		try {
			await fly(ana, { p: [7, 7, 7], v: [0, 0, 0] });
			for (let i = 0; i < 20 && !heard.some((e) => e.payload.userId === ana.id); i++)
				await new Promise((r) => setTimeout(r, 250));
			const mine = heard.find((e) => e.payload.userId === ana.id);
			expect(mine?.events.some((name) => name.startsWith('presences.'))).toBe(true);
		} finally {
			await live.unsubscribe();
		}
	}, 20_000);
});
