import { Account, AppwriteException, ID, Query, type Models } from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NO_LONGER_HERE } from '../../src/lib/data/ids.ts';
import { KEY, canRead, refused, where, world, type Person } from './m6.ts';

// Removed notes (D-045, docs/data-model.md "Deleting a note"), checked against
// Appwrite itself: Ana's note with a photo, her link from it and her link to
// it from another note of hers, Ben's reply and Cai's link to it. Ana deletes
// it: it stays as a removed note anyone reads with no words, no photo and no
// writer; Ben's reply stays readable; her links go, Cai's stays; no new reply
// or link is taken. When Ben deletes his reply, the last, the note goes with
// Cai's link. A note nobody else replied to goes at once. Needs APPWRITE_API_KEY
// and Fn notes deployed (see ./m6.ts).

describe.skipIf(!KEY)('removed notes (needs APPWRITE_API_KEY)', () => {
	const w = world('rm');
	let ana: Person; // writes the note, then deletes it
	let ben: Person; // replies to it
	let cai: Person; // links to it
	const made = {
		note: ID.unique(),
		other: ID.unique(),
		caiNote: ID.unique(),
		lonely: ID.unique(),
		photo: '',
		anaLinkFrom: '',
		anaLinkTo: '',
		caiLink: '',
		reply: ''
	};

	const ok = (answer: { status: number; body: unknown }) =>
		expect(answer.status, JSON.stringify(answer.body)).toBe(200);
	const note = (noteId: string, text: string, extra: object = {}) => ({
		action: 'note',
		noteId,
		place: 'star:91262',
		placeName: 'Vega',
		text: `perm ${w.run} ${text}`,
		...extra
	});
	const rowOf = async (at: { databaseId: string; tableId: string }, rowId: string) => {
		try {
			return await w.serverTables.getRow({ ...at, rowId });
		} catch (e) {
			if (e instanceof AppwriteException && e.code === 404) return null;
			throw e;
		}
	};
	const linkId = (answer: { body: Record<string, unknown> }) =>
		(answer.body.link as Models.DefaultRow).$id;

	beforeAll(async () => {
		[ana, ben, cai] = await Promise.all([w.person('a'), w.person('b'), w.person('c')]);
		const photo = await w.upload(ana);
		made.photo = photo.$id;
		const posted = await w.notes(
			ana,
			note(made.note, 'words to go', { photoId: photo.$id, link: { toPlace: 'star:0' } })
		);
		ok(posted);
		made.anaLinkFrom = linkId(posted);
		ok(await w.notes(ana, note(made.other, 'another of mine')));
		const anaTo = await w.notes(ana, {
			action: 'link',
			fromNoteId: made.other,
			toNoteId: made.note
		});
		ok(anaTo);
		made.anaLinkTo = linkId(anaTo);
		const reply = await w.notes(ben, { action: 'reply', noteId: made.note, text: 'Lovely.' });
		ok(reply);
		made.reply = (reply.body.reply as Models.DefaultRow).$id;
		ok(await w.notes(cai, note(made.caiNote, 'mine links there')));
		const caiTo = await w.notes(cai, {
			action: 'link',
			fromNoteId: made.caiNote,
			toNoteId: made.note
		});
		ok(caiTo);
		made.caiLink = linkId(caiTo);
		ok(await w.notes(ana, note(made.lonely, 'nobody answers this')));
	}, 120_000);

	afterAll(async () => {
		// a removed note names no writer, so cleanUp cannot find it by author
		await w.serverTables.deleteRow({ ...where.notes, rowId: made.note }).catch(() => undefined);
		await w.cleanUp();
	}, 120_000);

	it('nobody but its writer deletes a note (403)', async () => {
		expect(await w.notes(ben, { action: 'delete', noteId: made.note })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect((await rowOf(where.notes, made.note))?.text).toBe(`perm ${w.run} words to go`);
	});

	it('Ana deletes her note Ben replied to: it stays as a removed note', async () => {
		expect(await w.notes(ana, { action: 'delete', noteId: made.note })).toEqual({
			status: 200,
			body: { noteId: made.note, removed: true }
		});
	});

	it('anyone, a guest too, reads it with no words, no photo and no writer', async () => {
		const row = await w.guest.getRow({ ...where.notes, rowId: made.note });
		expect(row).toMatchObject({
			text: '',
			photoId: null,
			authorId: NO_LONGER_HERE,
			removed: true,
			place: 'star:91262',
			placeName: 'Vega'
		});
		expect(JSON.stringify(row)).not.toContain(ana.id);
	});

	it('its photo is deleted, for everyone', async () => {
		const e = await refused(w.serverStorage.getFile({ ...where.photos, fileId: made.photo }));
		expect(e.code).toBe(404);
	});

	it('Ben’s reply under it stays, readable by anyone', async () => {
		expect(await canRead(w.guest, where.replies, made.reply)).toBe(true);
		expect(await canRead(cai, where.replies, made.reply)).toBe(true);
	});

	it('the links Ana made go; Cai’s link to it stays', async () => {
		expect(await rowOf(where.links, made.anaLinkFrom)).toBeNull();
		expect(await rowOf(where.links, made.anaLinkTo)).toBeNull();
		expect(await rowOf(where.links, made.caiLink)).not.toBeNull();
	});

	it('takes no new reply or link (409 removed)', async () => {
		expect(await w.notes(cai, { action: 'reply', noteId: made.note, text: 'Hello?' })).toEqual({
			status: 409,
			body: { error: 'removed' }
		});
		expect(
			await w.notes(ben, note(ID.unique(), 'linking to it', { link: { toNoteId: made.note } }))
		).toEqual({ status: 409, body: { error: 'removed' } });
	});

	it('nobody changes or deletes it directly', async () => {
		const change = await refused(
			ben.tables.updateRow<Models.DefaultRow>({
				...where.notes,
				rowId: made.note,
				data: { text: 'mine now' }
			})
		);
		expect([401, 403, 404]).toContain(change.code);
		const remove = await refused(ben.tables.deleteRow({ ...where.notes, rowId: made.note }));
		expect([401, 403, 404]).toContain(remove.code);
	});

	it('sent again, the delete answers removed and changes nothing', async () => {
		expect(await w.notes(ana, { action: 'delete', noteId: made.note })).toEqual({
			status: 200,
			body: { noteId: made.note, removed: true }
		});
		expect(await rowOf(where.replies, made.reply)).not.toBeNull();
	});

	it('a note nobody else replied to goes at once', async () => {
		expect(await w.notes(ana, { action: 'delete', noteId: made.lonely })).toEqual({
			status: 200,
			body: { noteId: made.lonely, removed: false }
		});
		expect(await rowOf(where.notes, made.lonely)).toBeNull();
	});

	// listMyReplies (You > Your notes): the reader's own replies, newest first,
	// each with its note; the writer comes from the session.
	it('Ben’s own replies, as listMyReplies reads them: only his, with the note removed', async () => {
		ok(await w.notes(cai, { action: 'reply', noteId: made.caiNote, text: 'Not Ben’s.' }));
		const me = await new Account(ben.client).get();
		expect(me.$id).toBe(ben.id);
		const { rows } = await ben.tables.listRows<Models.DefaultRow>({
			...where.replies,
			queries: [Query.equal('authorId', me.$id), Query.orderDesc('$createdAt'), Query.limit(20)]
		});
		expect(rows.map((r) => r.$id)).toEqual([made.reply]);
		const notes = await ben.tables.listRows<Models.DefaultRow>({
			...where.notes,
			queries: [Query.equal('$id', [rows[0].noteId as string]), Query.limit(1)]
		});
		expect(notes.rows[0]).toMatchObject({ $id: made.note, place: 'star:91262', removed: true });
		// a guest has no session to name, so has no replies of their own
		expect((await refused(new Account(w.guestClient).get())).code).toBe(401);
	});

	it('when Ben deletes the last reply, the removed note goes with Cai’s link to it', async () => {
		expect(await w.notes(cai, { action: 'deleteReply', replyId: made.reply })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(await w.notes(ben, { action: 'deleteReply', replyId: made.reply })).toEqual({
			status: 200,
			body: { replyId: made.reply, noteGone: true }
		});
		expect(await rowOf(where.replies, made.reply)).toBeNull();
		expect(await rowOf(where.notes, made.note)).toBeNull();
		expect(await rowOf(where.links, made.caiLink)).toBeNull();
	});
});
