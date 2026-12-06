import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Flight } from './flight.ts';

const DT = 1 / 60;

function run(f: Flight, seconds: number, each?: (t: number) => void) {
	const events: string[] = [];
	for (let t = 0; t < seconds; t += DT) {
		const e = f.step(DT);
		if (e) events.push(e);
		each?.(t);
	}
	return events;
}

describe('cruising', () => {
	// Fails if full throttle stops building speed smoothly up to what the surroundings allow.
	it('ramps speed up to the cruise speed the surroundings allow', () => {
		const f = new Flight();
		f.scale = 2;
		f.throttle = 1;
		let last = 0;
		let rising = true;
		run(f, 6, () => {
			if (f.speed < last - 1e-12) rising = false;
			last = f.speed;
		});
		expect(rising).toBe(true);
		expect(f.speed).toBeCloseTo(f.cruiseSpeed(), 6);
		expect(f.cruiseSpeed()).toBeCloseTo(0.9 * 2, 9);
		expect(f.mode).toBe('cruise');
		// it moved forward (-Z) by roughly the speed times the time
		expect(f.pos.z).toBeLessThan(-5);
	});

	// Fails if half throttle is not gentler than full (throttle is squared for fine control).
	it('goes slower at half throttle', () => {
		const f = new Flight();
		f.scale = 1;
		f.throttle = 0.5;
		run(f, 8);
		expect(f.speed).toBeCloseTo(0.25 * 0.9, 6);
	});

	// Fails if speed stays high when the ship comes near a star (it would fly straight past).
	it('slows at once when the surroundings say so', () => {
		const f = new Flight();
		f.scale = 1;
		f.throttle = 1;
		run(f, 6);
		f.scale = 0.001;
		run(f, 1);
		expect(f.speed).toBeLessThanOrEqual(0.001 * 0.9 * 1.0001);
	});

	// Fails if stop() leaves the ship drifting forever.
	it('comes to a stop', () => {
		const f = new Flight();
		f.scale = 1;
		f.throttle = 1;
		run(f, 5);
		f.stop();
		expect(f.throttle).toBe(0);
		run(f, 12);
		expect(f.speed).toBe(0);
		expect(f.mode).toBe('still');
	});

	// Fails if steering input no longer turns the ship.
	it('turns with the stick', () => {
		const f = new Flight();
		f.input.yaw = 1;
		run(f, 1);
		const fwd = f.forward(new Vector3());
		expect(fwd.x).toBeGreaterThan(0.3);
	});
});

describe('autopilot', () => {
	// Fails if the autopilot overshoots, never arrives, or announces the arrival twice.
	it.each([
		['straight ahead', new Vector3(0, 0, -50)],
		['behind', new Vector3(0, 0, 30)],
		['far off to the side', new Vector3(4e5, -2e5, 1e5)]
	])('flies to a place %s and arrives once', (_name, target) => {
		const f = new Flight();
		f.scale = 0.01;
		const arrive = 0.5;
		f.flyTo('star:1', target, arrive);
		expect(f.mode).toBe('autopilot');
		let closest = Infinity;
		const events = run(f, 90, () => {
			closest = Math.min(closest, f.pos.distanceTo(target));
		});
		expect(events).toEqual(['arrived']);
		expect(f.autopilot).toBeNull();
		const d = f.pos.distanceTo(target);
		expect(d).toBeGreaterThan(arrive * 0.9);
		expect(d).toBeLessThan(arrive * 1.1);
		expect(closest).toBeGreaterThan(arrive * 0.9);
		expect(f.mode).toBe('still');
	});

	// Fails if touching the controls does not hand the ship back to the pilot.
	it('lets go when the pilot takes control', () => {
		const f = new Flight();
		f.flyTo('star:1', new Vector3(0, 0, -100), 1);
		run(f, 1);
		f.takeControl();
		expect(f.autopilot).toBeNull();
		expect(run(f, 5)).toEqual([]);
	});

	// Fails if the distance left stops shrinking on the way (the target readout would be wrong).
	it('reports the distance left', () => {
		const f = new Flight();
		f.flyTo('star:1', new Vector3(0, 0, -100), 1);
		const start = f.distanceToGo();
		run(f, 3);
		expect(start).toBeCloseTo(99, 6);
		expect(f.distanceToGo()).toBeLessThan(start);
	});
});
