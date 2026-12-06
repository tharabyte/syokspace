import { describe, expect, it } from 'vitest';
import { formatPlace, isPlaceKey, parsePlace, PLACE_KEY_MAX } from './places.ts';

// The sky's keys are the engine's (src/lib/engine/places.ts); this module adds stations
// and the length limit of the `place` columns. One parser, so stored keys and the sky agree.
describe('place keys as stored', () => {
	it.each([
		['star:0', { kind: 'star', hip: 0 }],
		['star:91262', { kind: 'star', hip: 91262 }],
		['star:gl406', { kind: 'starDesignation', id: 'gl406' }],
		['star:hd12345', { kind: 'starDesignation', id: 'hd12345' }],
		['gal:mw', { kind: 'milkyway' }],
		['gal:12', { kind: 'galaxy', id: 12 }],
		['gen:s1.4.-2.7.3', { kind: 'genStar', level: 1, cx: 4, cy: -2, cz: 7, i: 3 }],
		['gen:g1.0.-3.2', { kind: 'genGalaxy', cx: 1, cy: 0, cz: -3, i: 2 }],
		['st:6b14b7ea0017', { kind: 'station', id: '6b14b7ea0017' }]
	])('%s reads and writes back', (key, place) => {
		expect(parsePlace(key)).toEqual(place);
		expect(formatPlace(parsePlace(key)!)).toBe(key);
		expect(isPlaceKey(key)).toBe(true);
	});

	it.each([
		'',
		'star',
		'star:',
		'star:-1',
		'star:Gl 406',
		'gal:',
		'gen:x1',
		'st:',
		'st:_starts-with-symbol',
		`st:${'a'.repeat(37)}`,
		'moon:1',
		`star:gl${'1'.repeat(PLACE_KEY_MAX)}`
	])('%j is not a place', (key) => {
		expect(parsePlace(key)).toBeNull();
		expect(isPlaceKey(key)).toBe(false);
	});

	it('refuses to write a station no row id can name', () => {
		expect(() => formatPlace({ kind: 'station', id: 'has space' })).toThrow(RangeError);
	});
});
