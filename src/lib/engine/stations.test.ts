import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { parseGalaxies, parseStars } from './data.ts';
import { describePlace, lyBetween, PlaceFinder } from './find.ts';
import { Flight } from './flight.ts';
import {
	besideStation,
	nearestStation,
	NEAR_PC,
	STATION_ARRIVE_PC,
	STATION_OFFSET_MAX,
	STATION_OFFSET_MIN,
	STATION_SIZE_PC,
	stationKey,
	stationOffset,
	type StationMark
} from './stations.ts';
import { lyFromPc } from './units.ts';
import { Universe } from './universe.ts';

/** The Sun, Vega and Altair, and Andromeda. */
function fixture() {
	const rows = [
		[0, 0, 0, 4.85, 0.65], // 0 Sun
		[7.68, 0, 0, 0.58, 0], // 1 Vega
		[0, 5.13, 0, 2.21, 0.22] // 2 Altair
	];
	const stars = parseStars(
		{ count: rows.length, sol: 0, constellations: { Lyr: 'Lyra' } },
		new Float32Array(rows.flat()).buffer,
		new Uint32Array([0, 0, 91262, 0, 97649, 0]).buffer,
		new Uint8Array(rows.length).buffer,
		[
			{ i: 0, p: 'Sol', m: -26.7 },
			{ i: 1, p: 'Vega', bf: '3Alp Lyr', con: 'Lyr', m: 0.03 },
			{ i: 2, p: 'Altair', m: 0.76 }
		],
		{}
	);
	const cat = parseGalaxies(
		{ count: 1, ungc: 1, names: { '0': 'Andromeda Galaxy' } },
		new Float32Array([300000, 400000, -570000, 46000, 3, 0.4, -24.4]).buffer
	);
	return new Universe(stars, cat);
}

const VEGA = 'star:91262';
const mark = (id: string, name: string, beside = VEGA): StationMark => ({
	id,
	name,
	beside,
	model: 'rotor-nexus',
	hue: 200
});

/** Appwrite-like row ids. */
const IDS = Array.from({ length: 200 }, (_, i) => `66f${(i * 7919 + 12345).toString(16)}a0c${i}`);

describe('where a station sits beside its star', () => {
	// Fails if the offset depends on anything but the id (call order, time, Math.random): then
	// people would see a station in different places.
	it('is the same for the same id, every time', () => {
		const a = stationOffset('66f1c0ffee', 0.01, new Vector3());
		stationOffset('someone-else', 0.01, new Vector3());
		const b = stationOffset('66f1c0ffee', 0.01, new Vector3());
		expect(b.toArray()).toEqual(a.toArray());
	});

	// Fails if a station could sit inside the star, or where the autopilot stops at the star.
	it('sits a little outside where you stop at the star', () => {
		for (const id of IDS) {
			const d = stationOffset(id, 0.004, new Vector3()).length();
			expect(d).toBeGreaterThanOrEqual(0.004 * STATION_OFFSET_MIN);
			expect(d).toBeLessThanOrEqual(0.004 * STATION_OFFSET_MAX);
		}
		expect(STATION_OFFSET_MIN).toBeGreaterThan(1);
	});

	// Fails if the offset stops following the star's stop distance (a bright star's station
	// would sit inside where you stop).
	it('scales with the stop distance', () => {
		const a = stationOffset(IDS[3], 0.002, new Vector3());
		const b = stationOffset(IDS[3], 0.02, new Vector3());
		expect(b.x).toBeCloseTo(a.x * 10, 12);
		expect(b.y).toBeCloseTo(a.y * 10, 12);
		expect(b.z).toBeCloseTo(a.z * 10, 12);
	});

	// Fails if every station takes the same direction (they would sit on top of each other).
	it('points every way, so stations at one star sit apart', () => {
		const sum = new Vector3();
		const at = IDS.map((id) => stationOffset(id, 0.0035, new Vector3()));
		for (const v of at) sum.add(v.clone().normalize());
		expect(sum.length() / IDS.length).toBeLessThan(0.15);
		// a dozen stations at the Sun: none within reach of another's stop distance
		const twelve = at.slice(0, 12);
		for (let i = 0; i < twelve.length; i++)
			for (let j = i + 1; j < twelve.length; j++)
				expect(twelve[i].distanceTo(twelve[j])).toBeGreaterThan(
					2 * Math.max(STATION_ARRIVE_PC, STATION_SIZE_PC)
				);
	});

	// Fails if the where rule names a station when you have just arrived at its star.
	it('arriving at the star is beside the star, arriving at the station is beside the station', () => {
		const star = new Vector3(1, 2, 3);
		const arrive = 0.0035;
		for (const id of IDS.slice(0, 40)) {
			const station = stationOffset(id, arrive, new Vector3()).add(star);
			for (let k = 0; k < 50; k++) {
				const dir = stationOffset(`${id}/${k}`, 1, new Vector3()).normalize();
				const you = dir.multiplyScalar(arrive).add(star);
				expect(besideStation(you.distanceTo(station), you.distanceTo(star))).toBe(false);
			}
			// the worst case: arriving at the star from the station's side
			const between = new Vector3().subVectors(station, star).setLength(arrive).add(star);
			expect(besideStation(between.distanceTo(station), between.distanceTo(star))).toBe(false);
			const toStar = new Vector3().subVectors(star, station).normalize();
			const you = toStar.multiplyScalar(STATION_ARRIVE_PC).add(station);
			expect(besideStation(you.distanceTo(station), you.distanceTo(star))).toBe(true);
		}
		expect(besideStation(NEAR_PC * 1.01, Infinity)).toBe(false);
	});
});

describe('stations in the universe', () => {
	// Fails if a station key stops resolving, or a station is placed anywhere but beside its star.
	it('resolves st:<id> beside its star', () => {
		const u = fixture();
		u.setStations([mark('a1', 'Harbour')]);
		const vega = u.resolve(VEGA)!;
		const r = u.resolve('st:a1');
		expect(r).toMatchObject({ key: 'st:a1', kind: 'station', name: 'Harbour' });
		const expected = stationOffset('a1', u.arriveDistance(vega), new Vector3()).add(vega.pos);
		expect(r!.pos.distanceTo(expected)).toBeLessThan(1e-12);
		expect(stationKey('a1')).toBe('st:a1');
		expect(u.name('st:a1')).toBe('Harbour');
	});

	// Fails if describe, distances or the autopilot's stop distance do not know stations.
	it('describes a station, measures to it, and stops beside it', () => {
		const u = fixture();
		u.setStations([mark('a1', 'Harbour')]);
		const r = u.resolve('st:a1')!;
		expect(describePlace(u, 'st:a1')).toEqual({
			key: 'st:a1',
			name: 'Harbour',
			kind: 'station',
			constellation: null,
			lyFromSun: lyFromPc(r.pos.length())
		});
		expect(lyBetween(u, { x: 0, y: 0, z: 0 }, 'st:a1')).toBeCloseTo(lyFromPc(r.pos.length()), 9);
		expect(u.arriveDistance(r)).toBe(STATION_ARRIVE_PC);
	});

	// Fails if a station whose star the sky does not know is drawn somewhere anyway, or if a
	// station could sit beside another station.
	it('skips stations beside places the sky does not know', () => {
		const u = fixture();
		u.setStations([
			mark('a1', 'Lost', 'star:999999'),
			mark('a2', 'Nested', 'st:a3'),
			mark('a3', 'Found', 'star:0'),
			mark('a4', 'Junk', 'not a key')
		]);
		expect(u.resolve('st:a1')).toBeNull();
		expect(u.resolve('st:a2')).toBeNull();
		expect(u.resolve('st:a4')).toBeNull();
		expect(u.resolve('st:a3')?.name).toBe('Found');
		expect(u.stationList.map((s) => s.key)).toEqual(['st:a3']);
	});

	// Fails if a new list adds to the old one instead of replacing it, or [] leaves stations.
	it('replaces the last set, and [] clears', () => {
		const u = fixture();
		u.setStations([mark('a1', 'One'), mark('a2', 'Two')]);
		u.setStations([mark('a2', 'Two renamed')]);
		expect(u.resolve('st:a1')).toBeNull();
		expect(u.name('st:a2')).toBe('Two renamed');
		u.setStations([]);
		expect(u.resolve('st:a2')).toBeNull();
		expect(u.stationList).toHaveLength(0);
	});

	// Fails if a station beside a galaxy sits inside it, where the autopilot stops at it.
	it('places a station beside a galaxy outside where you stop', () => {
		const u = fixture();
		u.setStations([mark('g1', 'Far post', 'gal:0')]);
		const gal = u.resolve('gal:0')!;
		const d = u.resolve('st:g1')!.pos.distanceTo(gal.pos);
		expect(d).toBeGreaterThanOrEqual(u.arriveDistance(gal) * STATION_OFFSET_MIN * 0.999);
	});

	// Fails if the nearest station is not the one the ship is beside.
	it('finds the nearest station to a point', () => {
		const u = fixture();
		u.setStations([mark('a1', 'At Vega'), mark('s1', 'At the Sun', 'star:0')]);
		const out = { index: -1, dist: Infinity };
		const at = u.resolve('st:s1')!.pos;
		nearestStation(u.stationList, at.x + 1e-4, at.y, at.z, out);
		expect(u.stationList[out.index].key).toBe('st:s1');
		expect(out.dist).toBeCloseTo(1e-4, 9);
		nearestStation([], 0, 0, 0, out);
		expect(out.index).toBe(-1);
		expect(out.dist).toBe(Infinity);
	});

	// Fails if the autopilot sent to a station stops anywhere but beside it.
	it('the autopilot stops beside a station', () => {
		const u = fixture();
		u.setStations([mark('a1', 'Harbour')]);
		const r = u.resolve('st:a1')!;
		const vega = u.resolve(VEGA)!;
		const f = new Flight();
		f.pos.copy(vega.pos).add(new Vector3(0.05, 0.02, -0.03));
		f.scale = 0.01;
		f.flyTo(r.key, r.pos, u.arriveDistance(r));
		const events: string[] = [];
		for (let t = 0; t < 120 && f.autopilot; t += 1 / 60) {
			const e = f.step(1 / 60);
			if (e) events.push(e);
		}
		expect(events).toEqual(['arrived']);
		const d = f.pos.distanceTo(r.pos);
		expect(d).toBeGreaterThan(STATION_ARRIVE_PC * 0.9);
		expect(d).toBeLessThan(STATION_ARRIVE_PC * 1.1);
		expect(besideStation(d, f.pos.distanceTo(vega.pos))).toBe(true);
	});
});

describe('finding stations by name', () => {
	// Fails if stations are not found by name, or come before the stars.
	it('lists matching stations after the stars and galaxies', () => {
		const u = fixture();
		const finder = new PlaceFinder(u);
		u.setStations([mark('a1', 'Vega Harbour'), mark('a2', 'Old Végan rest', 'star:0')]);
		expect(finder.find('vega').map((p) => p.name)).toEqual([
			'Vega',
			'Vega Harbour',
			'Old Végan rest'
		]);
		expect(finder.find('harb')[0]).toMatchObject({ key: 'st:a1', kind: 'station' });
		expect(finder.find('vega', 2).map((p) => p.name)).toEqual(['Vega', 'Vega Harbour']);
		u.setStations([]);
		expect(finder.find('harb')).toEqual([]);
	});
});
