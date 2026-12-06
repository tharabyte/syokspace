import { describe, expect, it } from 'vitest';
import { formatDistance, formatSpeed, lyFromPc, pcFromLy, PC_TO_LY } from './units.ts';

describe('formatDistance', () => {
	// Fails if the formatter stops speaking light years or drops the unit.
	it.each([
		[0, '0 ly'],
		[0.004, 'under 0.01 ly'],
		[0.25, '0.25 ly'],
		[4.24, '4.2 ly'],
		[25.04, '25 ly'],
		[642.7, '643 ly'],
		[8600, '8,600 ly'],
		[26_000, '26 thousand ly'],
		[163_000, '163 thousand ly'],
		[2_537_000, '2.5 million ly'],
		[2_000_000, '2 million ly'],
		[53_500_000, '54 million ly'],
		[2_400_000_000, '2.4 billion ly'],
		[999_999, '1 million ly'],
		[999_700_000, '1 billion ly']
	])('%d ly reads "%s"', (ly, text) => {
		expect(formatDistance(ly)).toBe(text);
	});

	// Fails if a bad number (NaN from a missing place) reaches the screen as "NaN ly".
	it('never shows NaN or a negative distance', () => {
		expect(formatDistance(Number.NaN)).toBe('0 ly');
		expect(formatDistance(-5)).toBe('0 ly');
	});
});

describe('parsecs and light years', () => {
	// Fails if the conversion constant drifts from the IAU value.
	it('converts both ways', () => {
		expect(PC_TO_LY).toBeCloseTo(3.26156, 5);
		expect(lyFromPc(10)).toBeCloseTo(32.6156, 4);
		expect(pcFromLy(lyFromPc(1234.5))).toBeCloseTo(1234.5, 9);
	});
});

describe('formatSpeed', () => {
	// one decimal at walking speeds, then the same words as a distance
	it.each([
		[0, '0 ly a second'],
		[0.62, '0.6 ly a second'],
		[3.04, '3 ly a second'],
		[2_500_000, '2.5 million ly a second']
	])('%s ly a second reads "%s"', (v, text) => {
		expect(formatSpeed(v)).toBe(text);
	});
});
