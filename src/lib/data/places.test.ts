import { describe, expect, it } from 'vitest';
import { PLACE_KEY_MAX, formatPlace, parsePlace, type Place } from './places.ts';

describe('parsePlace', () => {
	it.each<[string, Place]>([
		['star:32349', { kind: 'star', hip: 32349 }],
		['gal:31', { kind: 'gal', id: '31' }],
		['gen:9f3a01', { kind: 'gen', seed: '9f3a01' }],
		['st:6650aa01b2c3', { kind: 'st', id: '6650aa01b2c3' }]
	])('reads %s', (key, place) => {
		expect(parsePlace(key)).toEqual(place);
	});

	it.each([
		'',
		'star',
		'star:',
		'star:abc',
		'star:0',
		'star:-4',
		'star:1.5',
		'star:007',
		'planet:4',
		'STAR:4',
		'gal:',
		'gal:a b',
		'gen:',
		'gen:Ab!',
		'st:',
		'st:_lead',
		'st:has space',
		' star:4',
		`gen:${'a'.repeat(PLACE_KEY_MAX)}`
	])('refuses %j', (key) => {
		expect(parsePlace(key)).toBeNull();
	});
});

describe('formatPlace', () => {
	it.each<[Place, string]>([
		[{ kind: 'star', hip: 1 }, 'star:1'],
		[{ kind: 'gal', id: '44051' }, 'gal:44051'],
		[{ kind: 'gen', seed: 'k2' }, 'gen:k2'],
		[{ kind: 'st', id: 'abc_DEF.1-2' }, 'st:abc_DEF.1-2']
	])('writes %j as %s', (place, key) => {
		expect(formatPlace(place)).toBe(key);
	});

	it('round-trips through parsePlace', () => {
		const places: Place[] = [
			{ kind: 'star', hip: 71683 },
			{ kind: 'gal', id: '0' },
			{ kind: 'gen', seed: 'zz9' },
			{ kind: 'st', id: 'x1' }
		];
		for (const p of places) expect(parsePlace(formatPlace(p))).toEqual(p);
	});

	it.each<Place>([
		{ kind: 'star', hip: 0 },
		{ kind: 'star', hip: 2.5 },
		{ kind: 'gal', id: '' },
		{ kind: 'gen', seed: 'has space' },
		{ kind: 'st', id: 'a'.repeat(37) }
	])('throws on %j, which no key can hold', (place) => {
		expect(() => formatPlace(place)).toThrow(RangeError);
	});
});
