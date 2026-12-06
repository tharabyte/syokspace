import { describe, expect, it } from 'vitest';
import { HUES, checkProfile, normaliseHandle, suggestHandle } from './profile.ts';
import { HANDLE_MAX_CHARS, NAME_MAX_CHARS } from './limits.ts';
import { messages } from './i18n/messages.ts';

describe('HUES', () => {
	it('offers the eight colours of the hue picker, each a whole degree', () => {
		expect(HUES).toEqual([40, 10, 330, 270, 220, 190, 150, 90]);
	});

	it('gives every colour a name people hear, from messages', () => {
		expect(HUES.map((hue) => messages.hueName(hue))).toEqual([
			'Amber',
			'Coral',
			'Rose',
			'Violet',
			'Blue',
			'Sky',
			'Green',
			'Lime'
		]);
	});
});

describe('normaliseHandle', () => {
	it('drops a leading @, spaces around it and capitals', () => {
		expect(normaliseHandle('  @Rin_Tan ')).toBe('rin_tan');
	});
});

describe('suggestHandle', () => {
	it('makes a handle from a name', () => {
		expect(suggestHandle('Rin Tan')).toBe('rin_tan');
	});

	it('drops characters a handle cannot hold and keeps it within the limit', () => {
		expect(suggestHandle('Zoë-Anne O’Neil the Long Named')).toBe('zoeanne_oneil_the_lo');
		expect(suggestHandle('Zoë-Anne O’Neil the Long Named')).toHaveLength(HANDLE_MAX_CHARS);
	});

	it('gives an empty string when nothing usable is left', () => {
		expect(suggestHandle('李')).toBe('');
	});
});

describe('checkProfile', () => {
	const good = { name: 'Rin', handle: '@Rin', hue: 220 };

	it('accepts a good profile and hands back the cleaned values', () => {
		expect(checkProfile({ name: '  Rin  ', handle: '@Rin', hue: 220 })).toEqual({
			ok: true,
			value: { name: 'Rin', handle: 'rin', hue: 220 }
		});
	});

	it('refuses an empty name', () => {
		expect(checkProfile({ ...good, name: '   ' })).toEqual({
			ok: false,
			problems: { name: 'name-empty' }
		});
	});

	it('counts a name in characters, not code units', () => {
		expect(checkProfile({ ...good, name: '🌟'.repeat(NAME_MAX_CHARS) }).ok).toBe(true);
		expect(checkProfile({ ...good, name: 'a'.repeat(NAME_MAX_CHARS + 1) })).toEqual({
			ok: false,
			problems: { name: 'name-too-long' }
		});
	});

	it('refuses a handle shorter than 3 or longer than 20', () => {
		expect(checkProfile({ ...good, handle: 'ab' }).ok).toBe(false);
		expect(checkProfile({ ...good, handle: 'ab' })).toMatchObject({
			problems: { handle: 'handle-too-short' }
		});
		expect(checkProfile({ ...good, handle: 'a'.repeat(21) })).toMatchObject({
			problems: { handle: 'handle-too-long' }
		});
		expect(checkProfile({ ...good, handle: 'abc' }).ok).toBe(true);
		expect(checkProfile({ ...good, handle: 'a'.repeat(20) }).ok).toBe(true);
	});

	it('refuses a handle with anything but a-z, 0-9 and _', () => {
		for (const handle of ['rin tan', 'rin-tan', 'rïn', 'rin.t']) {
			expect(checkProfile({ ...good, handle })).toMatchObject({
				problems: { handle: 'handle-characters' }
			});
		}
	});

	it('refuses handles that could pass for syokspace itself', () => {
		for (const handle of ['admin', 'syokspace', 'tharabyte', 'guest', 'support']) {
			expect(checkProfile({ ...good, handle })).toMatchObject({
				problems: { handle: 'handle-reserved' }
			});
		}
	});

	it('drops invisible control and formatting characters from a name, keeping emoji joins', () => {
		const family = '\u{1F469}\u200d\u{1F467}';
		expect(checkProfile({ ...good, name: 'R\u202ein\u200b\u0007' })).toMatchObject({
			value: { name: 'Rin' }
		});
		expect(checkProfile({ ...good, name: `Rin ${family}` })).toMatchObject({
			value: { name: `Rin ${family}` }
		});
		expect(checkProfile({ ...good, name: '\u200b\u202e' })).toEqual({
			ok: false,
			problems: { name: 'name-empty' }
		});
	});

	it('refuses a colour that is not one of the eight', () => {
		expect(checkProfile({ ...good, hue: 41 })).toEqual({ ok: false, problems: { hue: 'hue' } });
	});

	it('reports every problem at once', () => {
		expect(checkProfile({ name: '', handle: 'a', hue: -1 })).toEqual({
			ok: false,
			problems: { name: 'name-empty', handle: 'handle-too-short', hue: 'hue' }
		});
	});

	it('refuses input of the wrong shape, as a function receives from anyone', () => {
		expect(checkProfile({ name: 3, handle: null, hue: '220' })).toEqual({
			ok: false,
			problems: { name: 'name-empty', handle: 'handle-too-short', hue: 'hue' }
		});
	});
});
