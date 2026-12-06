import { describe, expect, it } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import { ago, noteErrorWords, photoProblemWords, placeEyebrow, placeLine } from './noteWords.ts';

const NOW = Date.parse('2026-12-06T12:00:00.000Z');
const before = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('ago', () => {
	it.each([
		[before(10_000), 'just now'],
		[before(5 * MIN), '5m'],
		[before(59 * MIN), '59m'],
		[before(2 * HOUR + 5 * MIN), '2h'],
		[before(DAY + HOUR), '1d'],
		[before(8 * DAY), '1w'],
		[before(29 * DAY), '4w'],
		[before(95 * DAY), '3mo'],
		[before(800 * DAY), '2y']
	])('words %s as %s', (iso, words) => {
		expect(ago(iso, NOW)).toBe(words);
	});

	it('says just now for a time a little ahead of this clock', () => {
		expect(ago(new Date(NOW + 30_000).toISOString(), NOW)).toBe('just now');
	});
});

describe('placeEyebrow', () => {
	it('names a star by its constellation, a galaxy by its kind', () => {
		expect(placeEyebrow({ kind: 'star', constellation: 'Lyra' })).toBe('Star in Lyra');
		expect(placeEyebrow({ kind: 'star', constellation: null })).toBe('Star');
		expect(placeEyebrow({ kind: 'generated-star', constellation: null })).toBe('Star');
		expect(placeEyebrow({ kind: 'galaxy', constellation: null })).toBe('Galaxy');
		expect(placeEyebrow({ kind: 'generated-galaxy', constellation: null })).toBe('Galaxy');
	});

	it('names a station by the place it sits beside, when that is known', () => {
		expect(placeEyebrow({ kind: 'station', constellation: null }, 'Vega')).toBe(
			'Station beside Vega'
		);
		expect(placeEyebrow({ kind: 'station', constellation: null })).toBe('Station');
	});
});

describe('noteErrorWords at a station', () => {
	it('says a private station keeps its notes to itself', () => {
		const error = new DataError('invalid', { problems: { link: 'link-private' } });
		expect(noteErrorWords(error, 'refused')).toBe(
			'A note at a private station cannot link to anywhere else, or be linked to.'
		);
	});
});

describe('placeLine', () => {
	it('gives the distance and how many notes, leaving out a count of none', () => {
		expect(placeLine(25.04, 12)).toBe('25 ly from the Sun · 12 notes');
		expect(placeLine(25.04, 1)).toBe('25 ly from the Sun · 1 note');
		expect(placeLine(25.04, 0)).toBe('25 ly from the Sun');
	});

	it('leaves out the distance of the Sun itself, or of a place it cannot place', () => {
		expect(placeLine(0, 3)).toBe('3 notes');
		expect(placeLine(null, 0)).toBe('');
	});
});

describe('photoProblemWords', () => {
	it('words a photo too big with its size, and a file that is not a photo', () => {
		expect(photoProblemWords({ problem: 'too-big', bytes: 14_900_000 })).toBe(
			'That photo is 14.2 MB. Photos can be up to 10 MB.'
		);
		expect(photoProblemWords({ problem: 'type', bytes: 100 })).toBe(
			'That file is not a photo. Pick a jpg, png, webp or heic.'
		);
	});
});

describe('noteErrorWords', () => {
	const refused = 'That note did not post. Check it and try again.';

	it('says when the next note can go up, in local time', () => {
		const nextAt = '2026-12-07T09:00:00.000Z';
		const time = new Date(nextAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
		expect(noteErrorWords(new DataError('too-many', { nextAt }), refused)).toBe(
			`You can leave 5 notes a day. The next one can go up at ${time}.`
		);
	});

	it('words a link already there, too many links and a photo it cannot open', () => {
		expect(noteErrorWords(new DataError('linked'), refused)).toBe(
			'Those two notes are already linked.'
		);
		expect(noteErrorWords(new DataError('too-many'), refused, { links: true })).toBe(
			'That note already has 3 links, the most one note can make.'
		);
		expect(noteErrorWords(new DataError('too-many'), refused)).toBe(
			'Too many tries for now. Wait a few minutes and try again.'
		);
		expect(noteErrorWords(new DataError('photo-unreadable'), refused)).toBe(
			'This browser cannot open that photo. Try a jpg or png.'
		);
	});

	it('falls back to the account wording for the rest', () => {
		expect(noteErrorWords(new DataError('offline'), refused)).toBe(
			'You are offline. Check your connection and try again.'
		);
		expect(noteErrorWords(new DataError('invalid'), refused)).toBe(refused);
		expect(noteErrorWords(new Error('boom'), refused)).toBe(
			'Something went wrong on our side. Try again in a moment.'
		);
	});
});
