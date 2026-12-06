import { describe, expect, it } from 'vitest';
import { hudFlight, hudWhere } from './hud.ts';

describe('hudWhere', () => {
	it('names the nearest place and its distance from the Sun', () => {
		expect(
			hudWhere({ near: 'Vega', nearKey: 'star:91262', lyFromSun: 25.04, region: 'Milky Way' })
		).toEqual({
			near: 'Near Vega',
			sub: '25 ly from the Sun'
		});
	});

	it('says open space when nothing is near', () => {
		expect(
			hudWhere({ near: null, nearKey: null, lyFromSun: 2_500_000, region: 'Intergalactic space' })
		).toEqual({
			near: 'Open space',
			sub: '2.5 million ly from the Sun'
		});
	});
});

describe('hudWhere at home', () => {
	// each fact once: "Near the Sun" does not also say how far it is from the Sun
	it('names the region instead of a distance from the Sun', () => {
		expect(
			hudWhere({ near: 'Sun', nearKey: 'star:0', lyFromSun: 0.004, region: 'The solar system' })
		).toEqual({
			near: 'Near the Sun',
			sub: 'The solar system'
		});
	});
});

describe('hudFlight', () => {
	const cruise = { mode: 'cruise' as const, speedLyPerSec: 0.62, target: null };

	it('words cruising speed with the throttle it was given', () => {
		expect(hudFlight(cruise, 0.4)).toEqual({
			mode: 'cruising',
			reading: '0.6 ly a second',
			throttle: 0.4
		});
	});

	it('words autopilot by the distance to go, since the banner already names the place', () => {
		const auto = {
			mode: 'autopilot' as const,
			speedLyPerSec: 3,
			target: { key: 'star:97649', name: 'Altair', lyToGo: 14.2 }
		};
		expect(hudFlight(auto, 1)).toEqual({ mode: 'autopilot', reading: '14 ly to go', throttle: 1 });
	});

	it('holds still at zero throttle', () => {
		expect(hudFlight({ mode: 'still', speedLyPerSec: 0, target: null }, 0)).toEqual({
			mode: 'still',
			reading: '0 ly a second',
			throttle: 0
		});
	});
});

describe('others flying', () => {
	it('says others are flying nearby instead of the distance from the Sun', () => {
		expect(
			hudWhere({
				near: 'Vega',
				nearKey: 'star:91262',
				lyFromSun: 25.04,
				region: 'Milky Way',
				othersNear: true
			})
		).toEqual({ near: 'Near Vega', sub: 'Others flying nearby' });
	});

	it('words following a ship, and how to let go', () => {
		expect(
			hudFlight({ mode: 'autopilot', speedLyPerSec: 2, target: null, following: { id: 'aina' } }, 0)
		).toEqual({ mode: 'following', reading: 'Steer to let go', throttle: 0 });
	});
});
