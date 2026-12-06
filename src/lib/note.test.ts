import { describe, expect, it } from 'vitest';
import { checkNote, checkReply, cleanText, isAppwriteId } from './note.ts';
import { NOTE_MAX_CHARS, PLACE_NAME_MAX_CHARS } from './limits.ts';

describe('cleanText', () => {
	it('trims spaces and newlines around the text', () => {
		expect(cleanText('  \n First clear night in weeks.\n\n ')).toBe('First clear night in weeks.');
	});

	it('drops control and formatting characters but keeps newlines and emoji joins', () => {
		const family = '\u{1F469}‍\u{1F467}';
		expect(cleanText('Ve‮ga​\u0007\tnear')).toBe('Veganear');
		expect(cleanText(`a\nb ${family}`)).toBe(`a\nb ${family}`);
		expect(cleanText('line one\r\nline two')).toBe('line one\nline two');
	});

	it('brings three or more line breaks down to one blank line', () => {
		expect(cleanText('a\n\n\n\n\nb')).toBe('a\n\nb');
		expect(cleanText('a\n \n  \n\nb')).toBe('a\n\nb');
		expect(cleanText('a\n\nb')).toBe('a\n\nb');
	});

	it('leaves nothing of text that was only invisible characters', () => {
		expect(cleanText('​‮ \n')).toBe('');
	});
});

describe('checkNote', () => {
	const good = { text: 'First clear night in weeks.', placeName: 'Vega' };

	it('accepts a good note and hands back the cleaned values', () => {
		expect(checkNote({ text: '  Hello\n\n\n\nthere ', placeName: '  Near\n Vega ' })).toEqual({
			ok: true,
			value: { text: 'Hello\n\nthere', placeName: 'Near Vega' }
		});
	});

	it('refuses an empty note, or one of only invisible characters', () => {
		expect(checkNote({ ...good, text: '  \n ' })).toEqual({
			ok: false,
			problems: { text: 'text-empty' }
		});
		expect(checkNote({ ...good, text: '​‮' })).toMatchObject({
			problems: { text: 'text-empty' }
		});
	});

	it('counts the text in characters, not code units, after cleaning', () => {
		expect(checkNote({ ...good, text: '🌟'.repeat(NOTE_MAX_CHARS) }).ok).toBe(true);
		expect(checkNote({ ...good, text: `  ${'a'.repeat(NOTE_MAX_CHARS)}  ` }).ok).toBe(true);
		expect(checkNote({ ...good, text: 'a'.repeat(NOTE_MAX_CHARS + 1) })).toEqual({
			ok: false,
			problems: { text: 'text-too-long' }
		});
	});

	it('refuses an empty place name or one over the limit', () => {
		expect(checkNote({ ...good, placeName: ' ' })).toEqual({
			ok: false,
			problems: { placeName: 'place-name' }
		});
		expect(checkNote({ ...good, placeName: 'a'.repeat(PLACE_NAME_MAX_CHARS) }).ok).toBe(true);
		expect(checkNote({ ...good, placeName: 'a'.repeat(PLACE_NAME_MAX_CHARS + 1) })).toEqual({
			ok: false,
			problems: { placeName: 'place-name' }
		});
	});

	it('refuses input of the wrong shape, naming every field, as a function receives from anyone', () => {
		expect(checkNote({ text: 42, placeName: null })).toEqual({
			ok: false,
			problems: { text: 'text-empty', placeName: 'place-name' }
		});
		expect(checkNote({})).toEqual({
			ok: false,
			problems: { text: 'text-empty', placeName: 'place-name' }
		});
	});
});

describe('checkReply', () => {
	it('accepts a reply and hands back the cleaned text', () => {
		expect(checkReply({ text: ' Same here. ' })).toEqual({
			ok: true,
			value: { text: 'Same here.' }
		});
	});

	it('refuses an empty reply or one over the limit', () => {
		expect(checkReply({ text: '' })).toEqual({ ok: false, problems: { text: 'text-empty' } });
		expect(checkReply({ text: 7 })).toEqual({ ok: false, problems: { text: 'text-empty' } });
		expect(checkReply({ text: 'a'.repeat(NOTE_MAX_CHARS + 1) })).toEqual({
			ok: false,
			problems: { text: 'text-too-long' }
		});
	});
});

describe('isAppwriteId', () => {
	it.each(['6b14b7ea001781a2325a', 'a', 'a.b-c_d', 'A'.repeat(36)])('%s is an id', (id) => {
		expect(isAppwriteId(id)).toBe(true);
	});

	it.each(['', '_a', '-a', 'a b', 'a/b', 'a'.repeat(37), 3, null])('%j is not an id', (id) => {
		expect(isAppwriteId(id)).toBe(false);
	});
});
