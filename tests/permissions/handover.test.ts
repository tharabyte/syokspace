import { Query } from 'node-appwrite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STATIONS_FOUNDED_MAX } from '../../src/lib/limits.ts';
import { KEY, canRead, where, world, type Person } from './m6.ts';

// Handing a station over (Fn people at /stations, action handOver, D-045),
// checked against Appwrite itself: Ana founds a private station; Ben and Eve
// join, Cai is only invited; Eve already founded STATIONS_FOUNDED_MAX of her
// own. Only Ana hands it on, only to a member, never to someone at the limit;
// once handed to Ben, he is its founder, Ana a member, and the same people
// read it. Needs APPWRITE_API_KEY and Fn people deployed (see ./m6.ts).

describe.skipIf(!KEY)('handing a station over (needs APPWRITE_API_KEY)', () => {
	const w = world('ho');
	let ana: Person; // founds the station, hands it over
	let ben: Person; // a member, takes it
	let cai: Person; // invited only
	let dov: Person; // a stranger
	let eve: Person; // a member who founded the most already
	let stationId: string;

	const ok = (answer: { status: number; body: unknown }) =>
		expect(answer.status, JSON.stringify(answer.body)).toBe(200);
	const hand = (who: Person, to: Person) =>
		w.stations(who, { action: 'handOver', stationId, userId: to.id });

	beforeAll(async () => {
		[ana, ben, cai, dov, eve] = await Promise.all(
			['a', 'b', 'c', 'd', 'e'].map((n) => w.person(n))
		);
		stationId = await w.found(ana, 'private');
		for (const who of [ben, eve]) {
			ok(await w.stations(ana, { action: 'invite', stationId, userId: who.id }));
			ok(await w.stations(who, { action: 'accept', stationId }));
		}
		ok(await w.stations(ana, { action: 'invite', stationId, userId: cai.id }));
		for (let i = 0; i < STATIONS_FOUNDED_MAX; i++) await w.found(eve, 'public');
	}, 180_000);

	afterAll(async () => {
		await w.cleanUp();
	}, 120_000);

	it('only the founder hands it on (403 for a member)', async () => {
		expect(await hand(ben, eve)).toEqual({ status: 403, body: { error: 'not-allowed' } });
	});

	it('only to a member: not an invited person or a stranger (400 not-member)', async () => {
		for (const to of [cai, dov])
			expect(await hand(ana, to)).toEqual({
				status: 400,
				body: { error: 'invalid', problems: { userId: 'not-member' } }
			});
	});

	it(`never to someone who founded ${STATIONS_FOUNDED_MAX} already (409 over-limit)`, async () => {
		expect(await hand(ana, eve)).toEqual({ status: 409, body: { error: 'over-limit' } });
		const station = await w.serverTables.getRow({ ...where.stations, rowId: stationId });
		expect(station.founderId).toBe(ana.id);
	});

	it('to Ben: he founds it, Ana is a member, and the same people read it', async () => {
		const answer = await hand(ana, ben);
		ok(answer);
		expect(answer.body.station).toMatchObject({ $id: stationId, founderId: ben.id });
		const { rows } = await w.serverTables.listRows({
			...where.members,
			queries: [Query.equal('stationId', stationId)]
		});
		expect(Object.fromEntries(rows.map((m) => [String(m.userId), String(m.role)]))).toEqual({
			[ana.id]: 'member',
			[ben.id]: 'founder',
			[eve.id]: 'member',
			[cai.id]: 'invited'
		});
		for (const who of [ana, ben, eve, cai])
			expect(await canRead(who, where.stations, stationId)).toBe(true);
		expect(await canRead(dov, where.stations, stationId)).toBe(false);
	});

	it('sent again, hands back the station as it is', async () => {
		const again = await hand(ana, ben);
		ok(again);
		expect(again.body.station).toMatchObject({ founderId: ben.id });
	});

	it('now Ben invites and cannot leave; Ana cannot invite', async () => {
		ok(await w.stations(ben, { action: 'invite', stationId, userId: dov.id }));
		expect(await w.stations(ben, { action: 'leave', stationId })).toEqual({
			status: 403,
			body: { error: 'founder-stays' }
		});
		expect(await w.stations(ana, { action: 'invite', stationId, userId: dov.id })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
	});
});
