import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as limits from './limits.ts';

// docs/data-model.md states the limits in words; this keeps the code and the doc in step.
const doc = readFileSync(new URL('../../docs/data-model.md', import.meta.url), 'utf8');
const row = (label: string) => {
	const line = doc.split('\n').find((l) => l.startsWith(`| ${label} |`));
	if (!line) throw new Error(`docs/data-model.md has no limit row "${label}"`);
	return line.split('|')[2].trim();
};

describe('limits match docs/data-model.md', () => {
	it.each([
		['Note and reply length', `${limits.NOTE_MAX_CHARS} characters`],
		['Notes a day', `${limits.NOTES_PER_DAY}`],
		['Links from one note', `${limits.LINKS_PER_NOTE}`],
		['Place name on a note', `${limits.PLACE_NAME_MAX_CHARS} characters`],
		['Place key', `${limits.PLACE_KEY_MAX} characters`],
		['Photos per note or letter', `${limits.PHOTOS_PER_NOTE}`],
		['Photo size', `${limits.PHOTO_MAX_BYTES / 1024 / 1024} MB`],
		['Photo long side after shrinking', `${limits.PHOTO_MAX_SIDE_PX} px`],
		['Letter length', `${limits.LETTER_MAX_CHARS} characters`],
		['Letters a day', `${limits.LETTERS_PER_DAY}`],
		['Letter opens at most', `${limits.LETTER_OPENS_MAX_DAYS} days ahead`],
		['Station members', `${limits.STATION_MAX_MEMBERS}`],
		['Stations one person founds', `${limits.STATIONS_FOUNDED_MAX}`],
		['Station name', `${limits.STATION_NAME_MAX_CHARS} characters`]
	])('%s', (label, value) => {
		expect(row(label)).toBe(value);
	});

	it('lists the photo types the bucket allows', () => {
		const bucket = doc.split('\n').find((l) => l.startsWith('| `photos` |'));
		expect(bucket?.split('|')[3].trim()).toBe(limits.PHOTO_EXTENSIONS.join(', '));
	});
});
