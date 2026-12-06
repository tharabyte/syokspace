import { describe, expect, it } from 'vitest';
import {
	designationId,
	formatPlace,
	parsePlace,
	SUN_KEY,
	MILKY_WAY_KEY,
	type Place
} from './places.ts';

describe('place keys', () => {
	// Fails if a stored key stops resolving to the same place (notes would lose their star).
	it.each<[string, Place]>([
		['star:32349', { kind: 'star', hip: 32349 }],
		['star:0', { kind: 'star', hip: 0 }],
		['star:gl406', { kind: 'starDesignation', id: 'gl406' }],
		['star:gj1002', { kind: 'starDesignation', id: 'gj1002' }],
		['star:nn3005', { kind: 'starDesignation', id: 'nn3005' }],
		['star:wo9066', { kind: 'starDesignation', id: 'wo9066' }],
		['star:gl412.1a', { kind: 'starDesignation', id: 'gl412.1a' }],
		['star:hd12345', { kind: 'starDesignation', id: 'hd12345' }],
		['star:hyg118210', { kind: 'starDesignation', id: 'hyg118210' }],
		['gal:mw', { kind: 'milkyway' }],
		['gal:117', { kind: 'galaxy', id: 117 }],
		['gen:s2.-4.0.13.57', { kind: 'genStar', level: 2, cx: -4, cy: 0, cz: 13, i: 57 }],
		['gen:g-31.2.8.0', { kind: 'genGalaxy', cx: -31, cy: 2, cz: 8, i: 0 }]
	])('%s parses and formats back', (key, place) => {
		expect(parsePlace(key)).toEqual(place);
		expect(formatPlace(place)).toBe(key);
	});

	// Fails if malformed keys from stored data or a URL are taken as real places.
	it.each([
		'',
		'star:',
		'star:-3',
		'star:1.5',
		'star:abc',
		'star:Gl406',
		'star:gl 406',
		'star:gl',
		'star:gla',
		'star:hip12',
		'star:hd012',
		'star:hyg0',
		'star:gl406-',
		'gal:',
		'gal:x',
		'gen:s9.0.0.0.1',
		'gen:s1.0.0.1',
		'gen:g1.2.3',
		'gen:s1.0.0.0.-1',
		'gen:s1.00.0.0.1',
		'st:abc',
		'h:12'
	])('rejects "%s"', (key) => {
		expect(parsePlace(key)).toBeNull();
	});

	// Fails if the Sun or the Milky Way keys change: stored notes use them.
	it('names the Sun and the Milky Way', () => {
		expect(SUN_KEY).toBe('star:0');
		expect(MILKY_WAY_KEY).toBe('gal:mw');
	});

	// Fails if catalogue names are not normalised the one way the data build does it: the same
	// star would get two keys, and notes on one would not show on the other.
	it('normalises catalogue designations to key ids', () => {
		expect(designationId('Gl 406')).toBe('gl406');
		expect(designationId('GJ 1002')).toBe('gj1002');
		expect(designationId('Gl 412.1 A')).toBe('gl412.1a');
		expect(designationId('NN 3005')).toBe('nn3005');
		expect(designationId('')).toBeNull();
		expect(designationId('LHS 288')).toBeNull();
	});

	// Fails if a key grows past the notes.place column (64 characters).
	it('keeps the longest generated key inside 64 characters', () => {
		const big = -2_000_000_000;
		const key = formatPlace({ kind: 'genStar', level: 3, cx: big, cy: big, cz: big, i: 2499 });
		expect(key.length).toBeLessThanOrEqual(64);
	});
});
