import { describe, expect, it } from 'vitest';
import { messages } from '../../src/lib/i18n/messages.ts';
import { filesUnder, read } from './walk.ts';

const EM_DASH = String.fromCharCode(0x2014);
const CAPITALISED_NAME = /\b(Syokspace|SyokSpace|SYOKSPACE|Tharabyte|TharaByte|THARABYTE)\b/;

// Arguments to render each message that is a function.
const SAMPLE_ARGS: Record<string, unknown[]> = {
	hueName: [40],
	fromTheSun: ['25 ly'],
	photoTooBig: [14_900_000],
	charactersLeft: [12],
	charactersLeftOf: ['First clear night in weeks.'],
	placingNotes: [4812],
	count: [109_390],
	near: ['Vega'],
	between: ['Vega', 'Altair'],
	toGo: ['14 ly'],
	toPlace: ['Altair'],
	autopilotEngaged: ['Altair'],
	facts: [['25 ly from the Sun', 'Others flying nearby']],
	linkSentTo: ['rin@example.com'],
	nameTooLong: [41],
	handleTooShort: [2],
	handleTooLong: [21],
	handleReserved: ['admin'],
	handleTaken: ['rin']
};

function rendered(): (readonly [string, string])[] {
	return Object.entries(messages).flatMap(([key, value]): (readonly [string, string])[] => {
		if (typeof value === 'string') return [[key, value]];
		if (Array.isArray(value)) return value.map((v: string, i) => [`${key}[${i}]`, v] as const);
		const args = SAMPLE_ARGS[key];
		if (!args) throw new Error(`copy.test.ts needs sample arguments for messages.${key}`);
		return [[`${key}()`, (value as (...a: unknown[]) => string)(...args)]];
	});
}

describe('words people read', () => {
	it.each(rendered())('%s follows the copy rules', (_key, text) => {
		expect(text).not.toContain(EM_DASH);
		expect(text).not.toMatch(CAPITALISED_NAME);
		expect(text).not.toMatch(/!\s*$/);
		expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
	});

	it('words a photo that is too big with its size and the limit', () => {
		expect(messages.photoTooBig(14_900_000)).toBe(
			'That photo is 14.2 MB. Photos can be up to 10 MB.'
		);
	});
});

describe('source and docs', () => {
	const files = [
		...filesUnder('src', (n) => /\.(ts|svelte|css|html)$/.test(n)),
		...filesUnder('docs', (n) => n.endsWith('.md')),
		...filesUnder('.ai', (n) => n.endsWith('.md')),
		'CLAUDE.md'
	];

	it.each(files)('%s has no em dash and no capitalised product name', (file) => {
		const text = read(file);
		expect(text).not.toContain(EM_DASH);
		expect(text).not.toMatch(CAPITALISED_NAME);
	});
});
