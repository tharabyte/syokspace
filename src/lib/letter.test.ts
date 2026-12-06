import { describe, expect, it } from 'vitest';
import { LETTER_MAX_CHARS, LETTER_OPENS_MAX_DAYS } from './limits.ts';
import { canOpen, checkLetter, checkLetterText, checkOpensAt, latestOpensAt } from './letter.ts';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

describe('checkLetterText', () => {
	it('cleans the text as notes do', () => {
		expect(checkLetterText('  Dear Ana,\n\n\n\nsee you there. ')).toEqual({
			ok: true,
			value: 'Dear Ana,\n\nsee you there.'
		});
	});

	it('refuses an empty letter, or one past the limit', () => {
		expect(checkLetterText(' ​\n')).toEqual({ ok: false, problem: 'text-empty' });
		expect(checkLetterText(undefined)).toEqual({ ok: false, problem: 'text-empty' });
		expect(checkLetterText('a'.repeat(LETTER_MAX_CHARS)).ok).toBe(true);
		expect(checkLetterText('a'.repeat(LETTER_MAX_CHARS + 1))).toEqual({
			ok: false,
			problem: 'text-too-long'
		});
	});
});

describe('checkOpensAt', () => {
	it('takes a time after now, handed back in ISO form', () => {
		expect(checkOpensAt('2026-12-07T12:00:00+00:00', NOW)).toEqual({
			ok: true,
			value: '2026-12-07T12:00:00.000Z'
		});
		expect(checkOpensAt(at(1000), NOW).ok).toBe(true);
	});

	it('refuses now and any time before', () => {
		expect(checkOpensAt(NOW.toISOString(), NOW)).toEqual({ ok: false, problem: 'opens-past' });
		expect(checkOpensAt(at(-DAY), NOW)).toEqual({ ok: false, problem: 'opens-past' });
	});

	it(`refuses a time more than ${LETTER_OPENS_MAX_DAYS} days on`, () => {
		expect(checkOpensAt(at(LETTER_OPENS_MAX_DAYS * DAY), NOW).ok).toBe(true);
		expect(checkOpensAt(at(LETTER_OPENS_MAX_DAYS * DAY + 1000), NOW)).toEqual({
			ok: false,
			problem: 'opens-too-far'
		});
		expect(latestOpensAt(NOW).toISOString()).toBe(at(LETTER_OPENS_MAX_DAYS * DAY));
	});

	it.each([undefined, null, 5, '', 'tomorrow', '2026-13-40T00:00:00Z', '1765000000000'])(
		'refuses %j as no time at all',
		(value) => {
			expect(checkOpensAt(value, NOW)).toEqual({ ok: false, problem: 'opens-invalid' });
		}
	);
});

describe('checkLetter', () => {
	it('checks the words and the day together', () => {
		expect(checkLetter({ text: ' Hi ', opensAt: at(DAY) }, NOW)).toEqual({
			ok: true,
			value: { text: 'Hi', opensAt: at(DAY) }
		});
		expect(checkLetter({ text: '', opensAt: 'soon' }, NOW)).toEqual({
			ok: false,
			problems: { text: 'text-empty', opensAt: 'opens-invalid' }
		});
	});
});

describe('canOpen', () => {
	it('opens from its day on, never before', () => {
		expect(canOpen({ opensAt: at(1) }, NOW)).toBe(false);
		expect(canOpen({ opensAt: NOW.toISOString() }, NOW)).toBe(true);
		expect(canOpen({ opensAt: at(-DAY) }, NOW)).toBe(true);
	});
});
