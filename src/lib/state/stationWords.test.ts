import { describe, expect, it } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import { day, letterErrorWords, stationErrorWords } from './stationWords.ts';

describe('day', () => {
	it('writes a day as people read it, in this device’s time zone', () => {
		expect(day(new Date(2027, 0, 1, 9).toISOString())).toBe('1 Jan 2027');
		expect(day(new Date(2026, 8, 6, 23).toISOString())).toBe('6 Sep 2026');
	});

	it('says today for today', () => {
		const now = new Date(2026, 11, 6, 12).getTime();
		expect(day(new Date(2026, 11, 6, 1).toISOString(), now)).toBe('today');
		expect(day(new Date(2026, 11, 7, 1).toISOString(), now)).toBe('7 Dec 2026');
	});
});

describe('stationErrorWords', () => {
	const words = (e: unknown, founding = false) => stationErrorWords(e, 'refused', { founding });

	it.each([
		['already-in', 'They are in this station already, or invited.'],
		['founder-stays', 'You keep this station. Hand it over to a member before you leave it.'],
		['not-allowed', 'Only the people of this station can do that.'],
		['not-found', 'That station is not here any more.'],
		['offline', 'You are offline. Check your connection and try again.']
	] as const)('words %s', (code, text) => {
		expect(words(new DataError(code))).toBe(text);
	});

	it('says too many as stations founded when founding, a full station otherwise', () => {
		expect(words(new DataError('too-many'), true)).toBe(
			'You keep 3 stations, the most anyone can.'
		);
		expect(words(new DataError('too-many'))).toBe(
			'This station is full. Nobody more can be invited.'
		);
	});

	it('words a hand-over to someone who is no longer a member', () => {
		expect(words(new DataError('invalid', { problems: { userId: 'not-member' } }))).toBe(
			'That person is not a member any more. Pick someone else.'
		);
	});

	it('words a refused name', () => {
		expect(words(new DataError('invalid', { problems: { name: 'name-empty' } }))).toBe(
			'Your station needs a name. Write one first.'
		);
		expect(words(new DataError('invalid', { problems: { name: 'name-too-long' } }))).toBe(
			'That name is too long. Station names can be up to 40 characters.'
		);
		expect(words(new DataError('invalid', { problems: { model: 'model' } }))).toBe('refused');
	});

	it('says something went wrong for what is not a data error', () => {
		expect(words(new Error('x'))).toBe('Something went wrong on our side. Try again in a moment.');
	});
});

describe('letterErrorWords', () => {
	const words = (e: unknown) => letterErrorWords(e, 'refused');

	it('says an opened letter stays as it was', () => {
		expect(words(new DataError('opened'))).toBe('It has been opened, so it stays as it was sent.');
	});

	it('says when a letter opens, before its day', () => {
		const nextAt = new Date(2027, 0, 1, 0).toISOString();
		expect(words(new DataError('not-yet', { nextAt }))).toBe(
			'This letter opens 1 Jan 2027. Come back then.'
		);
	});

	it('says when the next letter can go, past letters a day', () => {
		const nextAt = new Date(2026, 11, 7, 9).toISOString();
		expect(words(new DataError('too-many', { nextAt }))).toMatch(
			/^You can send 5 letters a day\. The next one can go at 9:00/
		);
	});

	it.each([
		[{ text: 'text-empty' }, 'Your letter is empty. Write something first.'],
		[{ text: 'text-too-long' }, 'That letter is too long. Letters can be up to 1,000 characters.'],
		[{ opensAt: 'opens-invalid' }, 'Pick the day it opens.'],
		[{ opensAt: 'opens-past' }, 'Pick a day from tomorrow on.'],
		[
			{ opensAt: 'opens-too-far' },
			'A letter can open at most 10 years ahead. Pick an earlier day.'
		],
		[{ toId: 'to-self' }, 'You cannot write a letter to yourself. Pick someone else.'],
		[{ photoId: 'photo' }, 'refused']
	])('words a refused %o', (problems, text) => {
		expect(words(new DataError('invalid', { problems }))).toBe(text);
	});

	it.each([
		['not-allowed', 'Letters go between people of the same station.'],
		['not-found', 'That letter is not here any more.'],
		['too-many', 'Too many tries for now. Wait a few minutes and try again.']
	] as const)('words %s', (code, text) => {
		expect(words(new DataError(code))).toBe(text);
	});
});
