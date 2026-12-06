import { ExecutionMethod, Functions, ID, Query, type Models } from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { memberRowId } from '../../appwrite/functions/stations/src/handler.ts';
import { FUNCTIONS } from '../../src/lib/data/ids.ts';
import { STATION_MAX_MEMBERS } from '../../src/lib/limits.ts';
import { KEY, canRead, refused, where, world, type Person } from './m6.ts';

// The station rules from docs/data-model.md ("Stations and letters"), checked
// against Appwrite itself as throwaway people: who reads a public and a
// private station, its member rows and its board, as people are invited,
// accept and leave; who may write on a board. Needs APPWRITE_API_KEY and Fn
// notes deployed; Fn stations runs deployed or in-process (see ./m6.ts).

describe.skipIf(!KEY)('stations permissions (needs APPWRITE_API_KEY)', () => {
	const w = world('st');
	let ana: Person; // founds both stations
	let ben: Person; // invited to the private one, accepts, later leaves
	let cai: Person; // a stranger
	let pub: string;
	let priv: string;

	const note = (place: string, text: string) => ({
		action: 'note',
		noteId: ID.unique(),
		place,
		placeName: 'Harbour',
		text: `perm ${w.run} ${text}`
	});

	beforeAll(async () => {
		[ana, ben, cai] = await Promise.all([w.person('a'), w.person('b'), w.person('c')]);
		pub = await w.found(ana, 'public');
		priv = await w.found(ana, 'private');
	});

	afterAll(async () => {
		await w.cleanUp();
	});

	it('a guest cannot run Fn stations', async () => {
		const e = await refused(
			new Functions(w.guestClient).createExecution({
				functionId: FUNCTIONS.stations,
				body: JSON.stringify({ action: 'found' }),
				method: ExecutionMethod.POST,
				async: false
			})
		);
		// 404 only while the function is not on the project at all.
		expect([401, 403, ...(w.mode.stations === 'in-process' ? [404] : [])]).toContain(e.code);
		// In-process, the handler is what refuses a caller with no user id.
		if (w.mode.stations === 'in-process')
			expect(await w.stations({ ...ana, id: '' }, { action: 'leave', stationId: pub })).toEqual({
				status: 401,
				body: { error: 'not-signed-in' }
			});
	});

	it('nobody writes a station or member row directly', async () => {
		const station = await refused(
			ben.tables.createRow<Models.DefaultRow>({
				...where.stations,
				rowId: ID.unique(),
				data: {
					name: 'direct',
					place: 'star:0',
					model: 'rotor-nexus',
					hue: 1,
					visibility: 'public',
					founderId: ben.id
				}
			})
		);
		expect([401, 403]).toContain(station.code);
		const row = await refused(
			ben.tables.createRow<Models.DefaultRow>({
				...where.members,
				rowId: memberRowId(priv, ben.id),
				data: {
					stationId: priv,
					userId: ben.id,
					role: 'member',
					joinedAt: new Date().toISOString()
				}
			})
		);
		expect([401, 403]).toContain(row.code);
		const change = await refused(
			ana.tables.updateRow<Models.DefaultRow>({
				...where.stations,
				rowId: pub,
				data: { name: 'changed' }
			})
		);
		expect([401, 403, 404]).toContain(change.code);
	});

	it('a public station and its board are read by anyone, but only its people write there', async () => {
		expect(await canRead(w.guest, where.stations, pub)).toBe(true);
		const posted = await w.notes(ana, note(`st:${pub}`, 'public board'));
		expect(posted.status).toBe(200);
		const noteId = (posted.body.note as { $id: string }).$id;
		expect(await canRead(w.guest, where.notes, noteId)).toBe(true);
		expect(await canRead(cai, where.notes, noteId)).toBe(true);
		expect(await w.notes(cai, note(`st:${pub}`, 'stranger'))).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(await w.notes(cai, { action: 'reply', noteId, text: 'stranger reply' })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
	});

	it('a private station is unseen by others; an invited person reads it but cannot write until they accept', async () => {
		const earlier = await w.notes(ana, note(`st:${priv}`, 'before ben'));
		expect(earlier.status).toBe(200);
		const earlierId = (earlier.body.note as { $id: string }).$id;
		for (const who of [ben, cai]) {
			expect(await canRead(who, where.stations, priv)).toBe(false);
			expect(await canRead(who, where.notes, earlierId)).toBe(false);
		}
		const { rows } = await cai.tables.listRows({
			...where.stations,
			queries: [Query.equal('$id', [pub, priv])]
		});
		expect(rows.map((r) => r.$id)).toEqual([pub]);

		const invited = await w.stations(ana, { action: 'invite', stationId: priv, userId: ben.id });
		expect(invited.status).toBe(200);
		expect(invited.body.member).toMatchObject({ role: 'invited', joinedAt: null });
		expect(await canRead(ben, where.stations, priv)).toBe(true);
		expect(await canRead(ben, where.members, memberRowId(priv, ben.id))).toBe(true);
		expect(await canRead(ben, where.notes, earlierId)).toBe(false);
		expect(await w.notes(ben, note(`st:${priv}`, 'too soon'))).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});

		const accepted = await w.stations(ben, { action: 'accept', stationId: priv });
		expect(accepted.status).toBe(200);
		expect(await canRead(ben, where.notes, earlierId)).toBe(true);
		const mine = await w.notes(ben, note(`st:${priv}`, 'ben here'));
		expect(mine.status).toBe(200);
		const mineId = (mine.body.note as { $id: string }).$id;
		expect(await canRead(ana, where.notes, mineId)).toBe(true);
		expect(await canRead(cai, where.notes, mineId)).toBe(false);
		expect(await canRead(w.guest, where.notes, mineId)).toBe(false);
		expect(await canRead(cai, where.stations, priv)).toBe(false);
	});

	it('only the founder invites, and an invite twice is one row', async () => {
		expect(await w.stations(ben, { action: 'invite', stationId: priv, userId: cai.id })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(await w.stations(ana, { action: 'invite', stationId: priv, userId: ben.id })).toEqual({
			status: 409,
			body: { error: 'already-in' }
		});
	});

	it('nothing links to or from a private station’s board', async () => {
		const sky = await w.notes(ben, note('star:0', 'sky'));
		const skyId = (sky.body.note as { $id: string }).$id;
		expect(
			await w.notes(ben, { action: 'link', fromNoteId: skyId, toPlace: `st:${priv}` })
		).toEqual({ status: 400, body: { error: 'invalid', problems: { link: 'link-private' } } });
	});

	it('two people leaving at once both lose every read on a private station and its board', async () => {
		expect(
			(await w.stations(ana, { action: 'invite', stationId: priv, userId: cai.id })).status
		).toBe(200);
		expect((await w.stations(cai, { action: 'accept', stationId: priv })).status).toBe(200);
		const { rows } = await w.serverTables.listRows({
			...where.notes,
			queries: [Query.equal('place', `st:${priv}`)]
		});
		expect(rows.length).toBeGreaterThan(0);
		expect(await w.stations(ana, { action: 'leave', stationId: priv })).toEqual({
			status: 403,
			body: { error: 'founder-stays' }
		});
		for (const who of [ben, cai]) expect(await canRead(who, where.notes, rows[0].$id)).toBe(true);
		const both = await Promise.all([
			w.stations(ben, { action: 'leave', stationId: priv }),
			w.stations(cai, { action: 'leave', stationId: priv })
		]);
		expect(both).toEqual([
			{ status: 200, body: { stationId: priv } },
			{ status: 200, body: { stationId: priv } }
		]);
		for (const row of rows) {
			for (const who of [ben, cai]) expect(await canRead(who, where.notes, row.$id)).toBe(false);
			expect(await canRead(ana, where.notes, row.$id)).toBe(true);
		}
		for (const who of [ben, cai]) expect(await canRead(who, where.stations, priv)).toBe(false);
		// Sent again after it is done: already out, and the reads stay right.
		expect(await w.stations(ben, { action: 'leave', stationId: priv })).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
		expect(await w.notes(ben, note(`st:${priv}`, 'after leaving'))).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
	});

	it(`refuses the person past ${STATION_MAX_MEMBERS} in a station, invited ones counted`, async () => {
		// Fill the public station to the limit with rows for people who do not exist.
		const fillers = Array.from({ length: STATION_MAX_MEMBERS - 1 }, (_, i) => `perm-${w.run}-${i}`);
		for (const userId of fillers)
			await w.serverTables.createRow({
				...where.members,
				rowId: memberRowId(pub, userId),
				data: { stationId: pub, userId, role: 'invited', joinedAt: null },
				permissions: []
			});
		expect(await w.stations(ana, { action: 'invite', stationId: pub, userId: cai.id })).toEqual({
			status: 429,
			body: { error: 'too-many' }
		});
		expect(await canRead(w.serverTables, where.members, memberRowId(pub, cai.id))).toBe(false);
	});
});
