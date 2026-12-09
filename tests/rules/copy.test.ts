import { describe, expect, it } from 'vitest';
import { messages } from '../../src/lib/i18n/messages.ts';
import { filesUnder, read } from './walk.ts';

const EM_DASH = String.fromCharCode(0x2014);
const CAPITALISED_NAME = /\b(Syokspace|SyokSpace|SYOKSPACE|Tharabyte|TharaByte|THARABYTE)\b/;

// Arguments to render each message that is a function.
const SAMPLE_ARGS: Record<string, unknown[]> = {
	hueName: [40],
	followName: ['Aina'],
	fromTheSun: ['25 ly'],
	photoTooBig: [14_900_000],
	charactersLeft: [12],
	charactersLeftOf: ['First clear night in weeks.'],
	placingNotes: [4812],
	count: [109_390],
	near: ['Vega'],
	between: ['Vega', 'Altair'],
	toGo: ['14 ly'],
	autopilotEngaged: ['Altair'],
	facts: [['25 ly from the Sun', 'Others flying nearby']],
	linkSentTo: ['rin@example.com'],
	nameTooLong: [41],
	handleTooShort: [2],
	handleTooLong: [21],
	handleReserved: ['admin'],
	handleTaken: ['rin'],
	megabytes: [2_200_000],
	starIn: ['Lyra'],
	notesCount: [12],
	handleOf: ['aina'],
	onPlace: ['Deneb'],
	timeAgo: [2, 'h'],
	photoBy: ['Mei'],
	notesBy: ['Aina'],
	replyCount: [3],
	linksTo: ['Altair'],
	theirNote: ['Aina'],
	theirNoteOn: ['Aina', 'Vega'],
	yourNoteOn: ['Polaris'],
	yourNoteOnInline: ['Polaris'],
	quoted: ['Always exactly where you left it.'],
	aNoteOn: ['Vega'],
	noteOn: ['Vega'],
	replyTo: ['Aina'],
	replyTooLong: [281],
	onPlaceTitle: ['Vega'],
	charactersOver: [4],
	everyoneCanRead: ['Vega'],
	notesADay: ['9:00 AM'],
	noteLeftOn: ['Vega'],
	linkTo: ["Aina's note"],
	nothingFound: ['pol'],
	nextNoteLinksTo: ["Aina's note on Vega"],
	noNotesNear: [50],
	foundSummary: [2, true],
	flyingSince: ['Nov 2026'],
	watchPlace: ['Vega'],
	repliedOn: ['Mei', 'Vega'],
	linkedYourNote: ['Daniel'],
	fromANoteOn: ['Altair'],
	wroteOn: ['Aina', 'Vega'],
	stationBeside: ['Vega'],
	besidePlace: ['Deneb'],
	invitedYou: ['Siti'],
	foundBeside: ['Vega'],
	foundItWillSit: ['Vega'],
	modelName: ['rotor-nexus'],
	foundLeft: [2],
	stationNameTooLong: [41],
	invitedName: ['Kairi'],
	peopleIn: ['Rooftop watchers'],
	onlyItsPeopleRead: ['Rooftop watchers'],
	leaveTitle: ['Rooftop watchers'],
	leftStation: ['Rooftop watchers'],
	stationBesidePlace: ['Rooftop watchers', 'Vega'],
	aLetterFrom: ['Daniel'],
	atStationDayCame: ['Rooftop watchers'],
	atStationOpens: ['Rooftop watchers', '1 Jan 2027'],
	fromName: ['Siti'],
	toName: ['Mei'],
	opensOn: ['1 Jan 2027'],
	openedOn: ['3 Jan 2027'],
	sealedDayCame: ['6 Dec 2026'],
	fromOpens: ['Siti', '1 Jan 2027'],
	flyTo: ['Rooftop watchers'],
	sealedOpened: ['6 Sep 2026', 'today'],
	sealedOpens: ['6 Dec 2026', 'today'],
	aLetterForYouFrom: ['Siti'],
	notYet: ['1 Jan 2027'],
	takeBackBody: ['Mei'],
	letterTo: ['Mei'],
	letterTooLong: [1001],
	lettersADay: ['9:00 AM'],
	letterLeftFor: ['Mei', 'Rooftop watchers'],
	mutesAllSound: ['M'],
	shipName: ['heron'],
	stopWatchingName: ['Vega'],
	stepOf: [1, 2],
	typeHandleHint: ['rin'],
	removedNoteOn: ['Vega'],
	yourReplyTo: ['Siti', 'Betelgeuse'],
	yourReplyToRemoved: ['Vega'],
	deleteNoteKept: [true],
	handOverOf: ['Rooftop watchers'],
	handOverTitle: ['Rooftop watchers', 'Siti'],
	handOverBody: ['Siti'],
	cantTakeIt: ['Mei'],
	keepsTheMost: ['Mei'],
	handedOver: ['Siti', 'Rooftop watchers'],
	handedYou: ['Rin', 'Rooftop watchers'],
	handOverFirstBody: [2],
	continueOpensOnce: [2, 'Rooftop watchers']
};

function rendered(): (readonly [string, string])[] {
	return Object.entries(messages).flatMap(([key, value]): (readonly [string, string])[] => {
		if (typeof value === 'string') return [[key, value]];
		// a list of lines; a line in parts (before, bold, after) reads as the parts joined
		if (Array.isArray(value))
			return value.map(
				(v: string | readonly string[], i) =>
					[`${key}[${i}]`, typeof v === 'string' ? v : v.join('')] as const
			);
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

describe('notes', () => {
	it('gives a photo size to one decimal, never 0 MB', () => {
		expect([messages.megabytes(2_200_000), messages.megabytes(70)]).toEqual(['2.1 MB', '0.1 MB']);
	});

	it('counts notes and replies in words, one and many', () => {
		expect([messages.notesCount(1), messages.notesCount(12)]).toEqual(['1 note', '12 notes']);
		expect([messages.replyCount(1), messages.replyCount(3)]).toEqual(['1 reply', '3 replies']);
	});

	it('says when the next note can go up, with the limit', () => {
		expect(messages.notesADay('9:00 AM')).toBe(
			'You can leave 5 notes a day. The next one can go up at 9:00 AM.'
		);
	});
});

describe('settings', () => {
	it('names each ship, and the Kestrel for one it does not know', () => {
		expect([messages.shipName('heron'), messages.shipName('default')]).toEqual([
			'Heron',
			'Kestrel'
		]);
	});

	it('says what goes when you delete your account, the bold part in the middle', () => {
		expect(messages.deleteGoes.map((parts) => parts.join(''))).toEqual([
			'Your profile: name, handle and colour',
			'Your notes, replies, links and photos',
			'Letters not yet opened',
			'Your place in stations. A station only you are in closes.'
		]);
		expect(messages.deleteGoesListed.at(-1)?.join('')).toBe('Your place in stations');
	});

	it('says what stays: a note with replies as a removed note, opened letters, shared stations', () => {
		const line = (item: string | readonly string[]) =>
			typeof item === 'string' ? item : item.join('');
		expect(messages.deleteStays.map(line)).toEqual([
			'A note with replies stays, reading \u201cThis note was removed.\u201d with no name. Its replies stay.',
			'Letters already opened stay with the one they were for.',
			'A station others are in stays. You hand it to a member first.'
		]);
		expect(messages.deleteStaysListed).toEqual(messages.deleteStays.slice(0, 2));
	});

	it('says what Continue waits for, by how many stations are left to hand over', () => {
		expect([
			messages.continueOpensOnce(1, 'Night shift'),
			messages.continueOpensOnce(2, ''),
			messages.continueOpensOnce(3, '')
		]).toEqual([
			'Continue opens once Night shift is handed over.',
			'Continue opens once both stations are handed over.',
			'Continue opens once every station is handed over.'
		]);
	});
});

describe('removed notes and handing over', () => {
	it('words a note with replies being deleted with or without its photo', () => {
		expect(messages.deleteNoteKept(true)).toMatch(/^Its words and photo go\. It has replies/);
		expect(messages.deleteNoteKept(false)).toMatch(/^Its words go\. It has replies/);
	});

	it('names the one who keeps a station without a pronoun', () => {
		expect(messages.handOverBody('Siti')).toBe('Siti will keep this station. You stay a member.');
		expect(messages.keepsTheMost('Mei')).toBe('Mei already keeps 3 stations, the most anyone can.');
		expect(messages.handedYou('Rin', 'Rooftop watchers')).toBe(
			'Rin handed you Rooftop watchers. You keep it now.'
		);
	});
});

describe('stations and letters', () => {
	it('says how many stations are left to found, without counting people', () => {
		expect([messages.foundLeft(3), messages.foundLeft(1), messages.foundLeft(2)]).toEqual([
			'You can found 3 stations.',
			'You can found 1 more station.',
			'You can found 2 more stations.'
		]);
		expect(messages.stationFull).not.toMatch(/\d/);
	});

	it('names each station model', () => {
		expect(messages.modelName('giant-round-spacestation')).toBe('Round station');
	});

	it('says when the next letter can go, with the limit', () => {
		expect(messages.lettersADay('9:00 AM')).toBe(
			'You can send 5 letters a day. The next one can go at 9:00 AM.'
		);
		expect(messages.opensTooFar).toBe(
			'A letter can open at most 10 years ahead. Pick an earlier day.'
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
