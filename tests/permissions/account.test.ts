import {
	Client as WebClient,
	Permission as WebPermission,
	Presences,
	Role as WebRole
} from 'appwrite';
import {
	AppwriteException,
	ExecutionMethod,
	Functions,
	ID,
	Permission,
	Query,
	Role,
	type Models
} from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NO_LONGER_HERE } from '../../src/lib/data/ids.ts';
import { ENDPOINT, KEY, PROJECT, RUN, canRead, refused, where, world, type Person } from './m6.ts';

// Deleting an account (Fn people at /account, D-044, docs/data-model.md
// "Deleting an account"), checked against Appwrite itself: a throwaway person
// with a note (and its photo, a reply and links on it), a reply, a watch, a
// presence, a report, a private station with two other members, a letter sent
// and not opened, one sent and opened, and one sent to them. The delete is
// refused while the station is hers (hand-over-first, D-045); she hands it to
// Rin, then deletes her account. Afterwards her note others replied to is a
// removed note with the reply kept, a removed note her reply was the last
// under is gone, each of her other rows is gone, the station is Rin's with
// reads for those left, the opened letter is its recipient's alone, and the
// account no longer exists. Needs APPWRITE_API_KEY and Fn people and Fn notes
// deployed (see ./m6.ts).

/** How far ahead the letter that gets opened before the deletion opens. */
const OPENS_IN_MS = 12_000;
/** Setting up takes many function runs and waits for a letter's day. */
const SETUP_MS = 150_000;

const sorted = (xs: readonly string[]) => [...xs].sort();
const readsOf = (...ids: string[]) => sorted(ids.map((id) => Permission.read(Role.user(id))));

describe.skipIf(!KEY)('deleting an account (needs APPWRITE_API_KEY)', () => {
	const w = world('ac');
	let ana: Person; // deletes her account
	let rin: Person; // joins Ana's station first; Ana hands it to her
	let cai: Person; // joins after Rin
	let stationId: string;
	const made = {
		note: ID.unique(),
		rinNote: ID.unique(),
		rinGone: ID.unique(),
		rinLinkToAna: '',
		anaLastReply: '',
		stationNote: ID.unique(),
		photo: '',
		letterPhoto: '',
		unopened: ID.unique(),
		opened: ID.unique(),
		toAna: ID.unique(),
		reply: '',
		rinReply: '',
		link: '',
		watch: '',
		report: '',
		planted: '',
		closing: '',
		closingLink: '',
		closingWatch: ''
	};

	const presencesOf = (who: Person) =>
		new Presences(
			new WebClient().setEndpoint(ENDPOINT).setProject(PROJECT).setSession(who.session)
		);

	const ok = (answer: { status: number; body: unknown }) =>
		expect(answer.status, JSON.stringify(answer.body)).toBe(200);

	const letter = (letterId: string, from: Person, to: Person, opensAt: string, extra = {}) => ({
		action: 'send',
		letterId,
		stationId,
		toId: to.id,
		text: `perm ${w.run} a letter`,
		opensAt,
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

	beforeAll(async () => {
		[ana, rin, cai] = await Promise.all([w.person('a'), w.person('r'), w.person('c')]);

		// a private station of Ana's: Rin joins, then Cai
		stationId = await w.found(ana, 'private');
		for (const who of [rin, cai]) {
			ok(await w.stations(ana, { action: 'invite', stationId, userId: who.id }));
			ok(await w.stations(who, { action: 'accept', stationId }));
		}

		// Ana's note with a photo and a link to a place; Rin replies to it
		const photo = await w.upload(ana);
		made.photo = photo.$id;
		const posted = await w.notes(ana, {
			action: 'note',
			noteId: made.note,
			place: 'star:91262',
			placeName: 'Vega',
			text: `perm ${w.run} Ana's note`,
			photoId: photo.$id,
			link: { toPlace: 'star:0' }
		});
		ok(posted);
		made.link = String((posted.body.link as Models.DefaultRow | undefined)?.$id ?? '');
		const rinReply = await w.notes(rin, { action: 'reply', noteId: made.note, text: 'Lovely.' });
		ok(rinReply);
		made.rinReply = (rinReply.body.reply as Models.DefaultRow).$id;

		// Rin's note, which Ana replies to, and which links to Ana's note; a note of Rin's on Ana's station's board
		ok(
			await w.notes(rin, {
				action: 'note',
				noteId: made.rinNote,
				place: 'star:91262',
				placeName: 'Vega',
				text: `perm ${w.run} Rin's note`
			})
		);
		const reply = await w.notes(ana, { action: 'reply', noteId: made.rinNote, text: 'Hello.' });
		ok(reply);
		made.reply = (reply.body.reply as Models.DefaultRow).$id;
		const toAna = await w.notes(rin, {
			action: 'link',
			fromNoteId: made.rinNote,
			toNoteId: made.note
		});
		ok(toAna);
		made.rinLinkToAna = (toAna.body.link as Models.DefaultRow).$id;

		// a note of Rin's that Ana replies to and Rin then deletes: a removed note, Ana's reply its last
		ok(
			await w.notes(rin, {
				action: 'note',
				noteId: made.rinGone,
				place: 'star:91262',
				placeName: 'Vega',
				text: `perm ${w.run} soon removed`
			})
		);
		const last = await w.notes(ana, { action: 'reply', noteId: made.rinGone, text: 'Bye.' });
		ok(last);
		made.anaLastReply = (last.body.reply as Models.DefaultRow).$id;
		ok(await w.notes(rin, { action: 'delete', noteId: made.rinGone }));
		ok(
			await w.notes(rin, {
				action: 'note',
				noteId: made.stationNote,
				place: `st:${stationId}`,
				placeName: 'Harbour',
				text: `perm ${w.run} on the board`
			})
		);

		// a watch and a presence of Ana's, written as she writes them
		const watch = await ana.tables.createRow({
			...where.watches,
			rowId: ID.unique(),
			data: { place: 'star:91262' },
			permissions: [Permission.read(Role.user(ana.id)), Permission.delete(Role.user(ana.id))]
		});
		made.watch = watch.$id;
		// a watch Rin made readable by anyone: Ana can read it, but it is not hers to delete
		const planted = await rin.tables.createRow({
			...where.watches,
			rowId: ID.unique(),
			data: { place: 'star:91262' },
			permissions: [Permission.read(Role.any()), Permission.delete(Role.user(rin.id))]
		});
		made.planted = planted.$id;

		// a public station only Ana is in, with a link from Rin's note to its place and Rin's watch on it
		// (a link to a station's place needs one of its people: Rin joins, links, then leaves)
		made.closing = await w.found(ana, 'public');
		ok(await w.stations(ana, { action: 'invite', stationId: made.closing, userId: rin.id }));
		ok(await w.stations(rin, { action: 'accept', stationId: made.closing }));
		const linked = await w.notes(rin, {
			action: 'link',
			fromNoteId: made.rinNote,
			toPlace: `st:${made.closing}`
		});
		ok(linked);
		made.closingLink = (linked.body.link as Models.DefaultRow).$id;
		ok(await w.stations(rin, { action: 'leave', stationId: made.closing }));
		const onClosing = await rin.tables.createRow({
			...where.watches,
			rowId: ID.unique(),
			data: { place: `st:${made.closing}` },
			permissions: [Permission.read(Role.user(rin.id)), Permission.delete(Role.user(rin.id))]
		});
		made.closingWatch = onClosing.$id;
		await presencesOf(ana).upsert({
			presenceId: ana.id,
			status: 'flying',
			metadata: { p: [0, 0, 0], v: [0, 0, 0] },
			permissions: [WebPermission.read(WebRole.users())]
		});

		// a report Ana made (Fn notes will write these; the key stands in for it)
		const report = await w.serverTables.createRow({
			...where.reports,
			rowId: ID.unique(),
			data: { targetType: 'note', targetId: made.rinNote, reporterId: ana.id, reason: 'perm' },
			permissions: []
		});
		made.report = report.$id;

		// letters: Ana to Rin, not opened (with a photo); Ana to Rin, opened; Rin to Ana
		const letterPhoto = await w.upload(ana);
		made.letterPhoto = letterPhoto.$id;
		const later = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
		ok(await w.letters(ana, letter(made.unopened, ana, rin, later, { photoId: letterPhoto.$id })));
		ok(await w.letters(rin, letter(made.toAna, rin, ana, later)));
		ok(
			await w.letters(
				ana,
				letter(made.opened, ana, rin, new Date(Date.now() + OPENS_IN_MS).toISOString())
			)
		);
		await vi.waitFor(
			async () => ok(await w.letters(rin, { action: 'open', letterId: made.opened })),
			{ timeout: OPENS_IN_MS + 30_000, interval: 2_000 }
		);
	}, SETUP_MS);

	afterAll(async () => {
		// removed notes name no writer, so cleanUp cannot find them by author
		for (const rowId of [made.note, made.rinGone])
			await w.serverTables.deleteRow({ ...where.notes, rowId }).catch(() => undefined);
		if (made.planted)
			await w.serverTables
				.deleteRow({ ...where.watches, rowId: made.planted })
				.catch(() => undefined);
		await w.cleanUp();
	}, SETUP_MS);

	it('a guest cannot run Fn people at /account', async () => {
		const e = await refused(
			new Functions(w.guestClient).createExecution({
				...RUN.account,
				body: JSON.stringify({ action: 'delete' }),
				method: ExecutionMethod.POST,
				async: false
			})
		);
		expect([401, 403]).toContain(e.code);
	});

	it('refuses a body without the delete action, deleting nothing', async () => {
		expect(await w.account(ana, { action: 'remove' })).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { action: 'action' } }
		});
		expect(await rowOf(where.profiles, ana.id)).not.toBeNull();
	});

	it('everything is in place before the deletion', async () => {
		expect(await rowOf(where.notes, made.note)).not.toBeNull();
		expect(await canRead(rin, where.bodies, made.opened)).toBe(true);
		expect((await presencesOf(rin).get({ presenceId: ana.id })).$id).toBe(ana.id);
		expect(made.link).not.toBe('');
	});

	it('refuses while she built a station others are in (409 hand-over-first), deleting nothing', async () => {
		expect(await w.account(ana, { action: 'delete' })).toEqual({
			status: 409,
			body: { error: 'hand-over-first', stationIds: [stationId] }
		});
		expect(await rowOf(where.profiles, ana.id)).not.toBeNull();
		expect(await rowOf(where.notes, made.note)).toMatchObject({ authorId: ana.id });
		expect(await rowOf(where.watches, made.watch)).not.toBeNull();
		expect((await w.users.get({ userId: ana.id })).$id).toBe(ana.id);
	});

	it('Ana hands her station to Rin, then deletes her account: 200 deleted', async () => {
		ok(await w.stations(ana, { action: 'handOver', stationId, userId: rin.id }));
		expect(await w.account(ana, { action: 'delete' })).toEqual({
			status: 200,
			body: { deleted: true }
		});
	});

	it('her note Rin replied to stays as a removed note: no words, no photo, no writer; the reply and Rin’s link stay', async () => {
		const note = await w.guest.getRow({ ...where.notes, rowId: made.note });
		expect(note).toMatchObject({
			text: '',
			photoId: null,
			authorId: NO_LONGER_HERE,
			removed: true
		});
		expect(await canRead(w.guest, where.replies, made.rinReply)).toBe(true);
		expect(await rowOf(where.links, made.rinLinkToAna)).not.toBeNull();
	});

	it('a removed note her reply was the last under is gone with it', async () => {
		expect(await rowOf(where.replies, made.anaLastReply)).toBeNull();
		expect(await rowOf(where.notes, made.rinGone)).toBeNull();
	});

	it('her replies, links, report, watch, records and photo are gone', async () => {
		expect(await rowOf(where.replies, made.reply)).toBeNull();
		expect(await rowOf(where.links, made.link)).toBeNull();
		expect(await rowOf(where.reports, made.report)).toBeNull();
		expect(await rowOf(where.watches, made.watch)).toBeNull();
		const notes = await w.serverTables.listRows({
			...where.notes,
			queries: [Query.equal('authorId', ana.id)]
		});
		expect(notes.rows).toEqual([]);
		// her records of notes and letters posted (D-046): she posted both
		const posts = await w.serverTables.listRows({
			...where.posts,
			queries: [Query.equal('writerId', ana.id)]
		});
		expect(posts.rows).toEqual([]);
		const e = await refused(w.serverStorage.getFile({ ...where.photos, fileId: made.photo }));
		expect(e.code).toBe(404);
		// Rin's own note stays
		expect(await rowOf(where.notes, made.rinNote)).not.toBeNull();
	});

	it('her presence is gone', async () => {
		// The web SDK throws its own AppwriteException, so read the code off whatever it threw.
		const code = await presencesOf(rin)
			.get({ presenceId: ana.id })
			.then(
				() => 200,
				(e: unknown) => (e as { code?: number }).code
			);
		expect(code).toBe(404);
	});

	it('letters to her and her unopened letter are gone, with its photo', async () => {
		for (const id of [made.unopened, made.toAna]) {
			expect(await rowOf(where.letters, id)).toBeNull();
			expect(await rowOf(where.bodies, id)).toBeNull();
		}
		const e = await refused(w.serverStorage.getFile({ ...where.photos, fileId: made.letterPhoto }));
		expect(e.code).toBe(404);
	});

	it('her opened letter stays with Rin, readable by Rin alone', async () => {
		const envelope = await rowOf(where.letters, made.opened);
		const body = await rowOf(where.bodies, made.opened);
		// her id could come back as someone else's: the letter names nobody who can sign in
		expect(envelope).toMatchObject({ fromId: NO_LONGER_HERE, toId: rin.id });
		expect(sorted(envelope!.$permissions)).toEqual(readsOf(rin.id));
		expect(sorted(body!.$permissions)).toEqual(readsOf(rin.id));
		expect(await canRead(rin, where.letters, made.opened)).toBe(true);
		expect(await canRead(rin, where.bodies, made.opened)).toBe(true);
		expect(await canRead(cai, where.bodies, made.opened)).toBe(false);
	});

	it('the station she handed to Rin stays Rin’s, with reads for Rin and Cai only', async () => {
		const station = await rowOf(where.stations, stationId);
		expect(station?.founderId).toBe(rin.id);
		expect(sorted(station!.$permissions)).toEqual(readsOf(rin.id, cai.id));
		const { rows } = await w.serverTables.listRows({
			...where.members,
			queries: [Query.equal('stationId', stationId)]
		});
		expect(rows.map((m) => [String(m.userId), String(m.role)]).sort()).toEqual(
			[
				[rin.id, 'founder'],
				[cai.id, 'member']
			].sort()
		);
		for (const m of rows) expect(sorted(m.$permissions)).toEqual(readsOf(rin.id, cai.id));
		const board = await rowOf(where.notes, made.stationNote);
		expect(sorted(board!.$permissions)).toEqual(readsOf(rin.id, cai.id));
		// the new founder can do what a founder does
		const dov = await w.person('d');
		ok(await w.stations(rin, { action: 'invite', stationId, userId: dov.id }));
	});

	it('her profile and her account are gone', async () => {
		expect(await rowOf(where.profiles, ana.id)).toBeNull();
		const e = await refused(w.users.get({ userId: ana.id }));
		expect(e.code).toBe(404);
	});

	it('a watch she could read but did not make stays', async () => {
		expect(await rowOf(where.watches, made.planted)).not.toBeNull();
	});

	it('her station nobody else was in is closed, with the link to its place and Rin’s watch on it', async () => {
		expect(await rowOf(where.stations, made.closing)).toBeNull();
		expect(await rowOf(where.links, made.closingLink)).toBeNull();
		expect(await rowOf(where.watches, made.closingWatch)).toBeNull();
		expect(await rowOf(where.notes, made.rinNote)).not.toBeNull();
	});

	// What deleteAccount() in src/lib/data/account.ts reads as "gone" once the profile is gone.
	it('her old session is refused as Appwrite refuses a deleted user: 401 user_unauthorized', async () => {
		const e = await refused(w.account(ana, { action: 'delete' }));
		expect({ code: e.code, type: e.type }).toEqual({ code: 401, type: 'user_unauthorized' });
	});
});
