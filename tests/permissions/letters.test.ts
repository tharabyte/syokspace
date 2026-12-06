import { ExecutionMethod, Functions, ID, Storage, type Models } from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FUNCTIONS } from '../../src/lib/data/ids.ts';
import { KEY, canRead, refused, where, world, type Person } from './m6.ts';

// The letter rules from docs/data-model.md ("Stations and letters"), checked
// against Appwrite itself as throwaway people: an envelope is read by its
// writer and recipient only; its words and photo by the writer until the
// recipient opens it on its day; the writer may change or take it back only
// before. Needs APPWRITE_API_KEY; Fn stations and Fn letters run deployed or
// in-process (see ./m6.ts).

/** How far ahead the letter that is opened in these tests opens. */
const OPENS_IN_MS = 15_000;

describe.skipIf(!KEY)('letters permissions (needs APPWRITE_API_KEY)', () => {
	const w = world('lt');
	let ana: Person; // founds the station, receives
	let ben: Person; // a member, writes
	let cai: Person; // a stranger
	let stationId: string;
	let soon: { letterId: string; photoId: string; opensAt: string };

	const letter = (extra: object = {}) => ({
		action: 'send',
		letterId: ID.unique(),
		stationId,
		toId: ana.id,
		text: `perm ${w.run} Dear Ana.`,
		opensAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
		...extra
	});

	beforeAll(async () => {
		[ana, ben, cai] = await Promise.all([w.person('a'), w.person('b'), w.person('c')]);
		stationId = await w.found(ana, 'private');
		expect((await w.stations(ana, { action: 'invite', stationId, userId: ben.id })).status).toBe(
			200
		);
		expect((await w.stations(ben, { action: 'accept', stationId })).status).toBe(200);
		const photo = await w.upload(ben);
		soon = {
			letterId: ID.unique(),
			photoId: photo.$id,
			opensAt: new Date(Date.now() + OPENS_IN_MS).toISOString()
		};
		const sent = await w.letters(ben, letter(soon));
		expect(sent.status, JSON.stringify(sent.body)).toBe(200);
	});

	afterAll(async () => {
		await w.cleanUp();
	});

	it('a guest cannot run Fn letters', async () => {
		const e = await refused(
			new Functions(w.guestClient).createExecution({
				functionId: FUNCTIONS.letters,
				body: JSON.stringify(letter()),
				method: ExecutionMethod.POST,
				async: false
			})
		);
		// 404 only while the function is not on the project at all.
		expect([401, 403, ...(w.mode.letters === 'in-process' ? [404] : [])]).toContain(e.code);
	});

	it('a stranger cannot send a letter in a station they are not in', async () => {
		expect(await w.letters(cai, letter())).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
	});

	it('nobody writes an envelope or a body directly', async () => {
		const e = await refused(
			ben.tables.createRow<Models.DefaultRow>({
				...where.letters,
				rowId: ID.unique(),
				data: { stationId, fromId: ben.id, toId: ana.id, opensAt: new Date().toISOString() }
			})
		);
		expect([401, 403]).toContain(e.code);
	});

	it('the envelope is the writer’s and the recipient’s alone; the words the writer’s until opened', async () => {
		expect(await canRead(ana, where.letters, soon.letterId)).toBe(true);
		expect(await canRead(ben, where.letters, soon.letterId)).toBe(true);
		expect(await canRead(cai, where.letters, soon.letterId)).toBe(false);
		expect(await canRead(w.guest, where.letters, soon.letterId)).toBe(false);
		expect(await canRead(ben, where.bodies, soon.letterId)).toBe(true);
		for (const who of [ana, cai])
			expect(await canRead(who, where.bodies, soon.letterId)).toBe(false);
		const photo = await refused(ana.storage.getFile({ ...where.photos, fileId: soon.photoId }));
		expect([401, 404]).toContain(photo.code);
	});

	it('the writer can change it before it opens; the recipient cannot open it before its day', async () => {
		const changed = await w.letters(ben, {
			action: 'change',
			letterId: soon.letterId,
			text: `perm ${w.run} Dear Ana, changed.`
		});
		expect(changed.status).toBe(200);
		expect(
			await w.letters(ana, { action: 'change', letterId: soon.letterId, text: 'mine' })
		).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(await w.letters(ana, { action: 'open', letterId: soon.letterId })).toEqual({
			status: 403,
			body: { error: 'not-yet', nextAt: soon.opensAt }
		});
		expect(await w.letters(ben, { action: 'open', letterId: soon.letterId })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
	});

	it('from its day on, the recipient opens it and then reads its words and photo', async () => {
		// Waits for the day to come: asking again until the function lets it open.
		await vi.waitFor(
			async () => {
				const opened = await w.letters(ana, { action: 'open', letterId: soon.letterId });
				expect(opened.status).toBe(200);
			},
			{ timeout: OPENS_IN_MS + 30_000, interval: 2_000 }
		);
		const words = await ana.tables.getRow({ ...where.bodies, rowId: soon.letterId });
		expect(words.text).toBe(`perm ${w.run} Dear Ana, changed.`);
		const file = await ana.storage.getFile({ ...where.photos, fileId: soon.photoId });
		expect(file.$id).toBe(soon.photoId);
		expect(await canRead(cai, where.bodies, soon.letterId)).toBe(false);
		const stranger = await refused(
			new Storage(w.guestClient).getFile({ ...where.photos, fileId: soon.photoId })
		);
		expect([401, 404]).toContain(stranger.code);
	});

	it('once opened, the writer can no longer change it or take it back', async () => {
		for (const body of [
			{ action: 'change', letterId: soon.letterId, text: 'too late' },
			{ action: 'takeBack', letterId: soon.letterId }
		])
			expect(await w.letters(ben, body)).toEqual({ status: 409, body: { error: 'opened' } });
	});

	it('the writer takes back an unopened letter, and it is gone for both', async () => {
		const later = letter();
		expect((await w.letters(ben, later)).status).toBe(200);
		expect(await w.letters(ben, { action: 'takeBack', letterId: later.letterId })).toEqual({
			status: 200,
			body: { letterId: later.letterId }
		});
		for (const who of [ana, ben]) {
			expect(await canRead(who, where.letters, later.letterId)).toBe(false);
			expect(await canRead(who, where.bodies, later.letterId)).toBe(false);
		}
	});

	it('letters stay readable by both after the writer leaves the station', async () => {
		expect((await w.stations(ben, { action: 'leave', stationId })).status).toBe(200);
		expect(await canRead(ben, where.stations, stationId)).toBe(false);
		for (const who of [ana, ben]) {
			expect(await canRead(who, where.letters, soon.letterId)).toBe(true);
			expect(await canRead(who, where.bodies, soon.letterId)).toBe(true);
		}
		expect(await w.letters(ben, letter())).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(await w.letters(ana, letter({ toId: ben.id }))).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { toId: 'not-member' } }
		});
	});
});
