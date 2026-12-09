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
import { InputFile } from 'node-appwrite/file';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { variables } from '../../src/env.ts';
import { BUCKETS, DATABASE_ID, FUNCTIONS, TABLES } from '../../src/lib/data/ids.ts';
import { NOTES_PER_DAY } from '../../src/lib/limits.ts';

// The notes rules from docs/data-model.md, checked against Appwrite itself:
// notes, replies and links are read by anyone and written only through Fn
// notes; a photo is attached only by its uploader, once. Runs against the
// develop project as throwaway users made with the server key, each signed in
// with their own session. Every user, row and file made here is removed
// afterwards. Needs APPWRITE_API_KEY (users, rows and files read and write) and
// Fn notes deployed; see docs/testing.md.

const KEY = process.env.APPWRITE_API_KEY ?? '';

/** A public env var from src/env.ts: the environment's value, else its default. */
function publicVar(name: keyof typeof variables): string {
	const result = variables[name].schema['~standard'].validate(process.env[name]);
	if (result instanceof Promise || result.issues) throw new Error(`${name} is not usable`);
	return String(result.value);
}

const ENDPOINT = publicVar('PUBLIC_APPWRITE_ENDPOINT');
const PROJECT = publicVar('PUBLIC_APPWRITE_PROJECT_ID');
const NOTES = { databaseId: DATABASE_ID, tableId: TABLES.notes };
const REPLIES = { databaseId: DATABASE_ID, tableId: TABLES.replies };
const LINKS = { databaseId: DATABASE_ID, tableId: TABLES.links };
const PHOTOS = { bucketId: BUCKETS.photos };
const POSTS = { databaseId: DATABASE_ID, tableId: TABLES.posts };

type Person = { id: string; tables: TablesDB; functions: Functions; storage: Storage };
type Ran = {
	status: number;
	body: {
		note?: Models.DefaultRow;
		reply?: Models.DefaultRow;
		link?: Models.DefaultRow;
		error?: string;
		nextAt?: string;
	};
};

// Without a key the suite is skipped; vitest.permissions.config.ts says how to run it.
describe.skipIf(!KEY)('notes permissions (needs APPWRITE_API_KEY)', () => {
	const server = new Client().setEndpoint(ENDPOINT).setProject(PROJECT).setKey(KEY);
	const users = new Users(server);
	const serverTables = new TablesDB(server);
	const serverStorage = new Storage(server);
	const guestClient = new Client().setEndpoint(ENDPOINT).setProject(PROJECT);
	const guest = new TablesDB(guestClient);

	const run = Math.random().toString(36).slice(2, 10);
	const made: string[] = [];
	const files: string[] = [];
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
		return {
			id: user.$id,
			tables: new TablesDB(client),
			functions: new Functions(client),
			storage: new Storage(client)
		};
	}

	async function notes(who: Person, body: object): Promise<Ran> {
		const execution = await who.functions.createExecution({
			functionId: FUNCTIONS.notes,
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

	/** A note body as the app sends it: a fresh id per draft unless one is given. */
	const note = (text: string, extra: object = {}) => ({
		action: 'note',
		noteId: ID.unique(),
		place: 'star:91262',
		placeName: 'Vega',
		text: `perm ${run} ${text}`,
		...extra
	});

	/** A photo uploaded as this person, with no permissions given: Appwrite's defaults apply. */
	async function upload(who: Person): Promise<Models.File> {
		const file = await who.storage.createFile({
			...PHOTOS,
			fileId: ID.unique(),
			file: InputFile.fromBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 'photo.jpg')
		});
		files.push(file.$id);
		return file;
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

	let first: Models.DefaultRow;

	beforeAll(async () => {
		[ana, ben, cai] = await Promise.all([person('ana'), person('ben'), person('cai')]);
		const posted = await notes(ana, note('first'));
		expect(posted.status).toBe(200);
		first = posted.body.note!;
	});

	afterAll(async () => {
		for (const id of made) {
			for (const [where, by] of [
				[LINKS, 'authorId'],
				[REPLIES, 'authorId'],
				[NOTES, 'authorId'],
				[POSTS, 'writerId']
			] as const) {
				const { rows } = await serverTables
					.listRows({ ...where, queries: [Query.equal(by, id), Query.limit(100)] })
					.catch(() => ({ rows: [] as Models.DefaultRow[] }));
				for (const row of rows)
					await serverTables.deleteRow({ ...where, rowId: row.$id }).catch(() => undefined);
			}
			await users.delete({ userId: id }).catch(() => undefined);
		}
		for (const fileId of files)
			await serverStorage.deleteFile({ ...PHOTOS, fileId }).catch(() => undefined);
	});

	it('a note posted through Fn notes is the caller’s and readable by anyone', async () => {
		expect(first.authorId).toBe(ana.id);
		expect(first.$permissions).toEqual(['read("any")']);
		const row = await guest.getRow({ ...NOTES, rowId: first.$id });
		expect(row.$id).toBe(first.$id);
	});

	it('nobody creates a note, reply or link directly', async () => {
		// one at a time: a refusal nobody awaits yet is an unhandled rejection
		const tries = [
			() =>
				ben.tables.createRow<Models.DefaultRow>({
					...NOTES,
					rowId: ID.unique(),
					data: { authorId: ben.id, place: 'star:0', placeName: 'Sun', text: 'direct' }
				}),
			() =>
				ben.tables.createRow<Models.DefaultRow>({
					...REPLIES,
					rowId: ID.unique(),
					data: { noteId: first.$id, authorId: ben.id, text: 'direct' }
				}),
			() =>
				ben.tables.createRow<Models.DefaultRow>({
					...LINKS,
					rowId: ID.unique(),
					data: { fromNoteId: first.$id, toPlace: 'star:0', authorId: ben.id }
				})
		];
		for (const attempt of tries) expect([401, 403]).toContain((await refused(attempt())).code);
	});

	it('a reply through Fn notes is readable by anyone, and nobody changes it directly', async () => {
		const replied = await notes(ben, { action: 'reply', noteId: first.$id, text: 'Same here.' });
		expect(replied.status).toBe(200);
		const reply = replied.body.reply!;
		expect(reply.authorId).toBe(ben.id);
		expect((await guest.getRow({ ...REPLIES, rowId: reply.$id })).$id).toBe(reply.$id);
		const update = await refused(
			ben.tables.updateRow<Models.DefaultRow>({
				...REPLIES,
				rowId: reply.$id,
				data: { text: 'changed' }
			})
		);
		expect([401, 403, 404]).toContain(update.code);
		const remove = await refused(ben.tables.deleteRow({ ...REPLIES, rowId: reply.$id }));
		expect([401, 403, 404]).toContain(remove.code);
	});

	it('nobody updates or deletes a note directly, their own or another', async () => {
		const before = await serverTables.getRow({ ...NOTES, rowId: first.$id });
		for (const who of [ana, ben]) {
			const update = await refused(
				who.tables.updateRow<Models.DefaultRow>({
					...NOTES,
					rowId: first.$id,
					data: { text: 'changed' }
				})
			);
			expect([401, 403, 404]).toContain(update.code);
			const remove = await refused(who.tables.deleteRow({ ...NOTES, rowId: first.$id }));
			expect([401, 403, 404]).toContain(remove.code);
		}
		expect(await serverTables.getRow({ ...NOTES, rowId: first.$id })).toEqual(before);
	});

	it('a photo that is not yours is refused, and stays unreadable to others', async () => {
		const bens = await upload(ben);
		expect(bens.$permissions).toContain(`delete("user:${ben.id}")`);
		const posted = await notes(ana, note('with ben photo', { photoId: bens.$id }));
		expect(posted).toEqual({ status: 403, body: { error: 'not-allowed' } });
		const read = await refused(new Storage(guestClient).getFile({ ...PHOTOS, fileId: bens.$id }));
		expect([401, 404]).toContain(read.code);
	});

	it('your own photo attaches once: then anyone may read it, and a second attach is refused', async () => {
		const mine = await upload(ana);
		const posted = await notes(ana, note('with photo', { photoId: mine.$id }));
		expect(posted.status).toBe(200);
		expect(posted.body.note?.photoId).toBe(mine.$id);
		const file = await new Storage(guestClient).getFile({ ...PHOTOS, fileId: mine.$id });
		expect(file.$permissions).toEqual(['read("any")']);
		const again = await notes(ana, note('same photo', { photoId: mine.$id }));
		expect(again).toEqual({ status: 403, body: { error: 'not-allowed' } });
	});

	it('a link between your notes twice, either way round, is refused', async () => {
		const second = await notes(ana, note('second'));
		expect(second.status).toBe(200);
		const to = second.body.note!.$id;
		const linked = await notes(ana, { action: 'link', fromNoteId: first.$id, toNoteId: to });
		expect(linked.status).toBe(200);
		expect(linked.body.link?.$permissions).toEqual(['read("any")']);
		expect(await notes(ana, { action: 'link', fromNoteId: first.$id, toNoteId: to })).toEqual({
			status: 409,
			body: { error: 'linked' }
		});
		expect(await notes(ana, { action: 'link', fromNoteId: to, toNoteId: first.$id })).toEqual({
			status: 409,
			body: { error: 'linked' }
		});
	});

	it('the same note sent twice under one id is written once, and handed back the second time', async () => {
		const body = note('sent twice');
		const once = await notes(ben, body);
		const twice = await notes(ben, body);
		expect(once.status).toBe(200);
		expect(once.body.note?.$id).toBe(body.noteId);
		expect(twice.status).toBe(200);
		expect(twice.body.note?.$id).toBe(body.noteId);
		const { rows } = await serverTables.listRows({
			...NOTES,
			queries: [Query.equal('authorId', ben.id), Query.limit(100)]
		});
		expect(rows.filter((r) => r.text === body.text).map((r) => r.$id)).toEqual([body.noteId]);
	});

	it('a note under the id of someone else’s note is refused, and theirs is unchanged', async () => {
		const before = await serverTables.getRow({ ...NOTES, rowId: first.$id });
		const answer = await notes(ben, note('taking ana’s id', { noteId: first.$id }));
		expect(answer).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(await serverTables.getRow({ ...NOTES, rowId: first.$id })).toEqual(before);
	});

	it('the same link asked for twice at once makes one row', async () => {
		const [a, b] = await Promise.all([notes(ben, note('pair a')), notes(ben, note('pair b'))]);
		const from = a.body.note!.$id;
		const to = b.body.note!.$id;
		const both = await Promise.all([
			notes(ben, { action: 'link', fromNoteId: from, toNoteId: to }),
			notes(ben, { action: 'link', fromNoteId: from, toNoteId: to })
		]);
		expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
		const { rows } = await serverTables.listRows({
			...LINKS,
			queries: [Query.equal('fromNoteId', [from, to])]
		});
		expect(rows).toHaveLength(1);
		expect(await notes(ben, { action: 'link', fromNoteId: to, toNoteId: from })).toEqual({
			status: 409,
			body: { error: 'linked' }
		});
	});

	it('nobody links from a note that is not theirs', async () => {
		const answer = await notes(ben, { action: 'link', fromNoteId: first.$id, toPlace: 'star:0' });
		expect(answer).toEqual({ status: 403, body: { error: 'not-allowed' } });
	});

	it(`the note after ${NOTES_PER_DAY} in a day is refused, saying when the next is allowed`, async () => {
		for (let i = 0; i < NOTES_PER_DAY; i++)
			expect((await notes(cai, note(`day ${i}`))).status).toBe(200);
		const sixth = await notes(cai, note('one too many'));
		expect(sixth.status).toBe(429);
		expect(sixth.body.error).toBe('too-many');
		expect(Date.parse(sixth.body.nextAt ?? '')).toBeGreaterThan(Date.now());
	});

	it('a guest cannot run Fn notes at all', async () => {
		const e = await refused(
			new Functions(guestClient).createExecution({
				functionId: FUNCTIONS.notes,
				body: JSON.stringify(note('guest')),
				method: ExecutionMethod.POST,
				async: false
			})
		);
		expect([401, 403]).toContain(e.code);
	});
});
