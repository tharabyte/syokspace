import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Flight } from './flight.ts';
import {
	FOLLOW_KEY,
	Follow,
	NEARBY_PC,
	SHIP_STALE_MS,
	SHIP_TAGS_SHOWN,
	Ships,
	type ShipMark
} from './ships.ts';

const mark = (
	id: string,
	p: [number, number, number],
	v: [number, number, number] = [0, 0, 0],
	at = 0
): ShipMark => ({
	id,
	name: id,
	hue: 200,
	p,
	v,
	at
});

describe('Ships', () => {
	it('carries each ship on from where it was last heard, at its speed', () => {
		const ships = new Ships();
		ships.set([mark('aina', [1, 0, 0], [0.5, 0, 0], 1000)]);
		const out = new Vector3();
		expect(ships.position('aina', 3000, out)?.toArray()).toEqual([2, 0, 0]);
	});

	it('does not carry a ship on past the time it goes stale, and then forgets it', () => {
		const ships = new Ships();
		ships.set([mark('aina', [0, 0, 0], [1, 0, 0], 0)]);
		const out = new Vector3();
		expect(ships.position('aina', SHIP_STALE_MS - 1, out)).not.toBeNull();
		expect(ships.position('aina', SHIP_STALE_MS + 1, out)).toBeNull();
	});

	it('knows nothing of a ship it was not given', () => {
		const ships = new Ships();
		ships.set([mark('aina', [0, 0, 0])]);
		ships.set([mark('bo', [0, 0, 0])]);
		expect(ships.position('aina', 0, new Vector3())).toBeNull();
		expect(ships.has('bo')).toBe(true);
	});

	it('picks the closest ships for tags, at most SHIP_TAGS_SHOWN, the one you follow always', () => {
		const ships = new Ships();
		const many = Array.from({ length: SHIP_TAGS_SHOWN + 5 }, (_, i) =>
			mark(`s${i}`, [i + 1, 0, 0])
		);
		ships.set([...many, mark('far', [1e6, 0, 0])]);
		const picked = ships.closest(new Vector3(), 0, 'far');
		expect(picked).toHaveLength(SHIP_TAGS_SHOWN);
		expect(picked[0].id).toBe('far');
		expect(picked.slice(1).map((s) => s.id)).toEqual(
			many.slice(0, SHIP_TAGS_SHOWN - 1).map((s) => s.id)
		);
	});

	it('says whether anyone is flying nearby', () => {
		const ships = new Ships();
		ships.set([mark('far', [NEARBY_PC * 2, 0, 0])]);
		expect(ships.anyWithin(new Vector3(), NEARBY_PC, 0)).toBe(false);
		ships.set([mark('near', [NEARBY_PC / 2, 0, 0])]);
		expect(ships.anyWithin(new Vector3(), NEARBY_PC, 0)).toBe(true);
	});
});

/** Flies `seconds` at 30 frames a second while the ship moves on at `v`. */
function run(follow: Follow, f: Flight, ship: Vector3, v: Vector3, seconds: number) {
	const dt = 1 / 30;
	for (let t = 0; t < seconds; t += dt) {
		ship.addScaledVector(v, dt);
		follow.before(f, ship, v);
		f.step(dt);
		follow.after(f, ship, v, dt);
	}
}

describe('Follow', () => {
	it('flies to the ship, then stays beside it as it moves', () => {
		const f = new Flight();
		f.scale = 1;
		const v = new Vector3(0, 0, -0.02);
		const ship = new Vector3(0, 0, -0.5);
		const follow = new Follow();
		follow.start('aina');
		run(follow, f, ship, v, 40);
		expect(follow.locked).toBe(true);
		expect(f.pos.distanceTo(ship)).toBeLessThan(1e-6);
		expect(f.speed).toBeCloseTo(v.length(), 6);
	});

	it('uses its own autopilot key while chasing, so no place is arrived at', () => {
		const f = new Flight();
		f.scale = 1;
		const follow = new Follow();
		follow.start('aina');
		follow.before(f, new Vector3(0, 0, -5), new Vector3());
		expect(f.autopilot?.key).toBe(FOLLOW_KEY);
	});

	it('lets go when told to, leaving the controls with you', () => {
		const f = new Flight();
		const follow = new Follow();
		follow.start('aina');
		follow.before(f, new Vector3(0, 0, -5), new Vector3());
		follow.stop(f);
		expect(follow.id).toBeNull();
		expect(f.autopilot).toBeNull();
	});
});
