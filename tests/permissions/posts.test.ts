import { ID, Query, type Models } from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LETTERS_PER_DAY, NOTES_PER_DAY } from '../../src/lib/limits.ts';
import { KEY, refused, where, world, type Person } from './m6.ts';

// Notes a day and letters a day survive deletion (D-046, docs/data-model.md
// "Counting a day"), checked against Appwrite itself: each note and letter
// leaves a record in `posts` that no client reads or writes, so a note deleted
// or a letter taken back still counts for the day it was posted. Needs
// APPWRITE_API_KEY and Fn notes and Fn people deployed (see ./m6.ts).

describe.skipIf(!KEY)('records of notes and letters posted (needs APPWRITE_API_KEY)', () => {
	const w = world('po');
	let ana: Person; // posts notes, founds the station, receives letters
	let ben: Person; // a member, writes letters
	let stationId: string;
	const first = ID.unique();

	const ok = (answer: { status: number; body: unknown }) =>
		expect(answer.status, JSON.stringify(answer.body)).toBe(200);
	const note = (noteId: string) => ({
		action: 'note',
		noteId,
		place: 'star:91262',
		placeName: 'Vega',
		text: `perm ${w.run} a note`
	});
	const letter = (letterId: string) => ({
		action: 'send',
		letterId,
		stationId,
		toId: ana.id,
		text: `perm ${w.run} Dear Ana.`,
		opensAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
	});

	beforeAll(async () => {
		[ana, ben] = await Promise.all([w.person('a'), w.person('b')]);
		stationId = await w.found(ana, 'private');
		ok(await w.stations(ana, { action: 'invite', stationId, userId: ben.id }));
		ok(await w.stations(ben, { action: 'accept', stationId }));
		ok(await w.notes(ana, note(first)));
	});

	afterAll(async () => {
		await w.cleanUp();
	});

	it('nobody reads or writes a record directly, not even its writer', async () => {
		const record = await w.serverTables.getRow<Models.DefaultRow>({ ...where.posts, rowId: first });
		expect(record).toMatchObject({ writerId: ana.id, kind: 'note', $permissions: [] });
		expect((await refused(ana.tables.getRow({ ...where.posts, rowId: first }))).code).toBe(404);
		expect((await ana.tables.listRows({ ...where.posts })).rows).toEqual([]);
		expect((await w.guest.listRows({ ...where.posts })).rows).toEqual([]);
		const made = refused(
			ana.tables.createRow<Models.DefaultRow>({
				...where.posts,
				rowId: ID.unique(),
				data: { writerId: ana.id, kind: 'note' }
			})
		);
		expect([401, 403]).toContain((await made).code);
		const gone = refused(ana.tables.deleteRow({ ...where.posts, rowId: first }));
		expect([401, 403, 404]).toContain((await gone).code);
	});

	it('the same draft sent again counts once', async () => {
		ok(await w.notes(ana, note(first)));
		const { rows } = await w.serverTables.listRows({
			...where.posts,
			queries: [Query.equal('writerId', ana.id)]
		});
		expect(rows.map((r) => r.$id)).toEqual([first]);
	});

	it(`a deleted note still counts: ${NOTES_PER_DAY} posted, one deleted, the next is refused`, async () => {
		for (let i = 1; i < NOTES_PER_DAY; i++) ok(await w.notes(ana, note(ID.unique())));
		ok(await w.notes(ana, { action: 'delete', noteId: first }));
		const next = await w.notes(ana, note(ID.unique()));
		expect(next.status).toBe(429);
		expect(next.body.error).toBe('too-many');
	});

	it(`a letter taken back still counts: ${LETTERS_PER_DAY} sent, one taken back, the next is refused`, async () => {
		const sent = Array.from({ length: LETTERS_PER_DAY }, () => ID.unique());
		for (const letterId of sent) ok(await w.letters(ben, letter(letterId)));
		ok(await w.letters(ben, { action: 'takeBack', letterId: sent[0] }));
		const next = await w.letters(ben, letter(ID.unique()));
		expect(next.status).toBe(429);
		expect(next.body.error).toBe('too-many');
	});
});
