import { describe, expect, it } from 'vitest';
import { dateInput, opensRange, startOfDay } from './letterDays.ts';

describe('letter days', () => {
	it('holds a day as a date input does', () => {
		expect(dateInput(new Date(2027, 1, 4))).toBe('2027-02-04');
	});

	it('starts a date input day at local midnight, and has none for nothing', () => {
		expect(startOfDay('2027-02-14')).toBe(new Date(2027, 1, 14).toISOString());
		expect(startOfDay('')).toBe('');
	});

	it('opens from tomorrow to at most ten years on', () => {
		const { min, max } = opensRange(new Date(2026, 11, 6, 12).getTime());
		expect(min).toBe('2026-12-07');
		expect(max.startsWith('2036-')).toBe(true);
	});
});
