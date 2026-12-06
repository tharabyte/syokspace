import { describe, expect, it, vi } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import type { LetterBodyRow, LetterRow, ProfileRow } from '#lib/data/types.ts';
import type { NewLetter } from '#lib/data/letters.ts';
import { dateInput, Letters, type LettersDeps } from './letters.svelte.ts';

const NOW = new Date(2026, 11, 6, 12).getTime();
const days = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

const letter = (id: string, over: Partial<LetterRow> = {}) =>
	({
		$id: id,
		$createdAt: days(-30),
		stationId: 'roof',
		fromId: 'siti',
		toId: 'rin',
		opensAt: days(10),
		openedAt: null,
		...over
	}) as LetterRow;
const body = (letterId: string, text: string, photoId: string | null = null) =>
	({ $id: letterId, letterId, text, photoId }) as LetterBodyRow;
const profile = (id: string, name: string) =>
	({ $id: id, name, handle: id, hue: 200 }) as ProfileRow;

const sealed = letter('sealed');
const ready = letter('ready', { fromId: 'daniel', opensAt: days(-1), $createdAt: days(-40) });
const opened = letter('opened', { fromId: 'mei', opensAt: days(-5), openedAt: days(-2) });
const mineSent = letter('sent1', { fromId: 'rin', toId: 'mei', opensAt: days(70) });

function deps(over: Partial<LettersDeps> = {}): LettersDeps {
	return {
		lettersFor: vi.fn(() => Promise.resolve([sealed, ready, opened])),
		lettersFrom: vi.fn(() => Promise.resolve([mineSent])),
		letterBody: vi.fn((id: string) =>
			Promise.resolve(
				id === 'opened'
					? body('opened', 'Happy new year.', 'pic1')
					: id === 'sent1'
						? body('sent1', 'Two months since the rooftop night.')
						: null
			)
		),
		openLetter: vi.fn((id: string) =>
			Promise.resolve({
				letter: { ...ready, $id: id, openedAt: days(0) },
				body: body(id, 'Three months since Altair.')
			})
		),
		sendLetter: vi.fn((input: NewLetter) =>
			Promise.resolve({
				letter: letter(input.letterId, {
					fromId: 'rin',
					toId: input.toId,
					stationId: input.stationId,
					opensAt: input.opensAt,
					$createdAt: days(0)
				}),
				body: body(input.letterId, input.text, input.photoId ?? null)
			})
		),
		changeLetter: vi.fn(({ letterId, text }: { letterId: string; text: string }) =>
			Promise.resolve(body(letterId, text))
		),
		takeBackLetter: vi.fn(() => Promise.resolve()),
		newLetterId: vi.fn(() => 'new1'),
		watchLetters: vi.fn(() => () => undefined),
		getProfiles: vi.fn(() =>
			Promise.resolve(
				new Map([
					['siti', profile('siti', 'Siti')],
					['daniel', profile('daniel', 'Daniel')],
					['mei', profile('mei', 'Mei')]
				])
			)
		),
		checkPhoto: vi.fn(() => null),
		shrinkPhoto: vi.fn((file: Blob) => Promise.resolve(file)),
		uploadPhoto: vi.fn(() => Promise.resolve('pic9')),
		deletePhoto: vi.fn(() => Promise.resolve()),
		photoUrl: vi.fn((id: string) => `/photos/${id}`),
		...over
	};
}

function setup(over: Partial<LettersDeps> = {}) {
	const d = deps(over);
	const say = vi.fn();
	const askSignIn = vi.fn();
	const letters = new Letters({ deps: d, me: () => 'rin', say, askSignIn, now: () => NOW });
	return { letters, d, say, askSignIn };
}

describe('Letters', () => {
	it('reads the letters for you and from you, and the words of those opened', async () => {
		const { letters, d } = setup();
		await letters.load();
		expect(letters.received.map((l) => l.$id)).toEqual(['sealed', 'ready', 'opened']);
		expect(letters.sent.map((l) => l.$id)).toEqual(['sent1']);
		expect(d.letterBody).toHaveBeenCalledWith('opened');
		expect(d.letterBody).not.toHaveBeenCalledWith('sealed');
		expect(letters.bodies.get('opened')?.text).toBe('Happy new year.');
	});

	it('names a writer whose account is gone as someone no longer here', async () => {
		const { letters } = setup({
			getProfiles: vi.fn(() => Promise.resolve(new Map([['siti', profile('siti', 'Siti')]])))
		});
		// before the names are read, a writer is just a traveller
		expect(letters.nameOf('mei')).toBe('A traveller');
		await letters.load();
		expect(letters.nameOf('siti')).toBe('Siti');
		expect(letters.nameOf('mei')).toBe('Someone no longer here');
	});

	it('tells a sealed letter from one whose day has come and one opened', async () => {
		const { letters } = setup();
		await letters.load();
		expect(letters.received.map((l) => letters.state(l))).toEqual(['sealed', 'ready', 'opened']);
	});

	it('words the unopened ones as updates', async () => {
		const { letters } = setup();
		await letters.load();
		const items = letters.updates((id) => (id === 'roof' ? 'Rooftop watchers' : null));
		expect(items.map((i) => [i.title, i.sub, i.at])).toEqual([
			['A letter from Siti', `At Rooftop watchers · opens ${letters.day(days(10))}`, days(-30)],
			['A letter from Daniel', 'At Rooftop watchers · its day has come', days(-1)]
		]);
		// a station you can no longer see is named so
		expect(letters.updates(() => null)[1].sub).toBe('At a station you left · its day has come');
		expect(items.every((i) => i.kind === 'letter')).toBe(true);
	});

	it('shows at a station the letters for you there that are not opened', async () => {
		const { letters } = setup();
		await letters.load();
		expect(letters.atStation('roof').map((l) => l.$id)).toEqual(['sealed', 'ready']);
		expect(letters.atStation('other')).toEqual([]);
	});

	it('opens a letter on its day, and keeps it shown there, opened', async () => {
		const { letters, d } = setup();
		await letters.load();
		await letters.open('ready');
		expect(d.openLetter).toHaveBeenCalledWith('ready');
		expect(letters.bodies.get('ready')?.text).toBe('Three months since Altair.');
		expect(letters.state(letters.received.find((l) => l.$id === 'ready')!)).toBe('opened');
		expect(letters.atStation('roof').map((l) => l.$id)).toEqual(['sealed', 'ready']);
	});

	it('says when a letter opens, if asked before its day', async () => {
		const { letters } = setup({
			openLetter: vi.fn(() =>
				Promise.reject(new DataError('not-yet', { nextAt: new Date(2027, 0, 1).toISOString() }))
			)
		});
		await letters.load();
		await letters.open('sealed');
		expect(letters.openError.get('sealed')).toBe('This letter opens 1 Jan 2027. Come back then.');
	});

	it('opens a sent letter to change its words, before it opens', async () => {
		const { letters, d, say } = setup();
		await letters.load();
		const view = letters.view('sent1')!;
		await view.loaded;
		expect(view.text).toBe('Two months since the rooftop night.');
		view.text = 'Look up at ten.';
		expect(await letters.change(view)).toBe(true);
		expect(d.changeLetter).toHaveBeenCalledWith({ letterId: 'sent1', text: 'Look up at ten.' });
		expect(say).toHaveBeenCalledWith('Words changed.');
	});

	it('takes a sent letter back: it leaves Sent', async () => {
		const { letters, d } = setup();
		await letters.load();
		const view = letters.view('sent1')!;
		expect(await letters.takeBack(view)).toBe(true);
		expect(d.takeBackLetter).toHaveBeenCalledWith('sent1');
		expect(letters.sent).toEqual([]);
	});

	it('says an opened letter stays as it was', async () => {
		const { letters } = setup({
			takeBackLetter: vi.fn(() => Promise.reject(new DataError('opened')))
		});
		await letters.load();
		const view = letters.view('sent1')!;
		expect(await letters.takeBack(view)).toBe(false);
		expect(view.error).toBe('It has been opened, so it stays as it was sent.');
	});

	describe('writing', () => {
		it('limits the day it opens: from tomorrow, at most ten years on', () => {
			const { letters } = setup();
			const draft = letters.newDraft();
			expect(draft.min).toBe(dateInput(new Date(2026, 11, 7)));
			expect(draft.max).toBe(dateInput(new Date(2036, 11, 3)));
		});

		it('seals a letter with a photo under one id and puts it in Sent', async () => {
			const { letters, d, say } = setup();
			await letters.load();
			const draft = letters.newDraft({ to: 'mei', at: 'roof' });
			draft.text = ' Look up at ten. ';
			draft.opensOn = '2027-02-14';
			await letters.pickPhoto(draft, new File(['x'], 'roof.jpg', { type: 'image/jpeg' }));
			const sent = await letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
			expect(d.uploadPhoto).toHaveBeenCalledOnce();
			expect(d.sendLetter).toHaveBeenCalledWith({
				letterId: 'new1',
				stationId: 'roof',
				toId: 'mei',
				text: 'Look up at ten.',
				opensAt: new Date(2027, 1, 14).toISOString(),
				photoId: 'pic9'
			});
			expect(sent?.$id).toBe('new1');
			expect(letters.sent[0].$id).toBe('new1');
			expect(say).toHaveBeenCalledWith('Letter left for Mei at Rooftop watchers.');
		});

		it('knows the name of whom a letter it sealed is for, first time written to', async () => {
			const { letters } = setup({
				getProfiles: vi.fn((ids: readonly string[]) =>
					Promise.resolve(
						new Map(ids.map((id) => [id, profile(id, id[0].toUpperCase() + id.slice(1))]))
					)
				)
			});
			await letters.load();
			expect(letters.profiles.has('kairi')).toBe(false);
			const draft = letters.newDraft({ to: 'kairi', at: 'roof' });
			draft.text = 'Hello';
			draft.opensOn = '2027-02-14';
			await letters.send(draft, { name: 'Kairi', station: 'Rooftop watchers' });
			expect(letters.nameOf('kairi')).toBe('Kairi');
		});

		it('says what is missing before it asks', async () => {
			const { letters, d } = setup();
			const draft = letters.newDraft({ to: 'mei', at: 'roof' });
			draft.opensOn = '2027-02-14';
			await letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
			expect(draft.error).toBe('Your letter is empty. Write something first.');
			draft.text = 'Hello';
			draft.opensOn = '';
			await letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
			expect(draft.error).toBe('Pick the day it opens.');
			draft.opensOn = '2026-12-06';
			await letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
			expect(draft.error).toBe('Pick a day from tomorrow on.');
			expect(d.sendLetter).not.toHaveBeenCalled();
		});

		it('keeps the id and the photo to seal again when it cannot tell if it went', async () => {
			const sendLetter = vi.fn(() => Promise.reject(new DataError('offline')));
			const { letters, d } = setup({ sendLetter });
			const draft = letters.newDraft({ to: 'mei', at: 'roof' });
			draft.text = 'Hello';
			draft.opensOn = '2027-02-14';
			await letters.pickPhoto(draft, new File(['x'], 'roof.jpg', { type: 'image/jpeg' }));
			await letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
			expect(draft.error).toBe(
				'We could not tell if your letter went. Seal it again; it will not go twice.'
			);
			await letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
			expect(d.uploadPhoto).toHaveBeenCalledOnce();
			expect(d.newLetterId).toHaveBeenCalledOnce();
			expect(d.deletePhoto).not.toHaveBeenCalled();
		});

		it('takes the photo down after a definite refusal, and says why', async () => {
			const { letters, d } = setup({
				sendLetter: vi.fn(() =>
					Promise.reject(
						new DataError('too-many', { nextAt: new Date(2026, 11, 7, 9).toISOString() })
					)
				)
			});
			const draft = letters.newDraft({ to: 'mei', at: 'roof' });
			draft.text = 'Hello';
			draft.opensOn = '2027-02-14';
			await letters.pickPhoto(draft, new File(['x'], 'roof.jpg', { type: 'image/jpeg' }));
			await letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
			expect(draft.error).toMatch(/^You can send 5 letters a day/);
			expect(d.deletePhoto).toHaveBeenCalledWith('pic9');
		});
	});

	describe('words', () => {
		it('says when a letter opens, in Letters and at its station', async () => {
			const today = letter('today', { opensAt: days(0), $createdAt: days(-30) });
			const { letters } = setup({
				lettersFor: vi.fn(() => Promise.resolve([sealed, today, ready, opened]))
			});
			await letters.load();
			const sealedOn = letters.day(days(-30));
			expect(letters.received.map((l) => letters.when(l, 'letters'))).toEqual([
				`Opens ${letters.day(days(10))}`,
				'Its day has come',
				'Its day has come',
				`Sealed ${sealedOn} · opened ${letters.day(days(-2))}`
			]);
			expect(letters.received.map((l) => letters.when(l, 'station'))).toEqual([
				`From Siti · opens ${letters.day(days(10))}`,
				`Sealed ${sealedOn} · opens today`,
				`Sealed ${letters.day(days(-40))} · its day has come`,
				`Sealed ${sealedOn} · opened ${letters.day(days(-2))}`
			]);
			// titled at its station: who it is from is said once
			expect(letters.received.map((l) => letters.title(l, 'station'))).toEqual([
				'A letter for you',
				'A letter for you from Siti',
				'A letter for you from Daniel',
				'From Mei'
			]);
			expect(letters.title(sealed, 'letters')).toBe('From Siti');
		});
	});

	describe('a clock', () => {
		it('moves a letter to its day as the day comes, and the first day a new one may open', async () => {
			vi.useFakeTimers();
			let now = NOW;
			const d = deps();
			const letters = new Letters({
				deps: d,
				me: () => 'rin',
				say: vi.fn(),
				askSignIn: vi.fn(),
				now: () => now
			});
			try {
				await letters.load();
				const draft = letters.newDraft();
				expect(draft.min).toBe(dateInput(new Date(NOW + 86_400_000)));
				expect(letters.state(sealed)).toBe('sealed');
				letters.start();
				now = NOW + 11 * 86_400_000;
				await vi.advanceTimersByTimeAsync(60_000);
				expect(letters.state(sealed)).toBe('ready');
				expect(draft.min).toBe(dateInput(new Date(now + 86_400_000)));
				letters.clear();
			} finally {
				vi.useRealTimers();
			}
		});
	});

	describe('after sign-out', () => {
		function later<T>() {
			let settle!: (value: T) => void;
			const promise = new Promise<T>((r) => (settle = r));
			return { promise, settle };
		}

		it('keeps no words of a letter that opened as you signed out', async () => {
			const opening = later<{ letter: LetterRow; body: LetterBodyRow }>();
			const { letters } = setup({ openLetter: vi.fn(() => opening.promise) });
			await letters.load();
			const open = letters.open('ready');
			await Promise.resolve();
			letters.clear();
			opening.settle({ letter: { ...ready, openedAt: days(0) }, body: body('ready', 'Hi.') });
			await open;
			expect(letters.bodies.size).toBe(0);
			expect(letters.received).toEqual([]);
			expect(letters.openError.size).toBe(0);
		});

		it('keeps no words of a sent letter read as you signed out', async () => {
			const reading = later<LetterBodyRow | null>();
			const { letters } = setup({
				letterBody: vi.fn((id: string) =>
					id === 'sent1' ? reading.promise : Promise.resolve(null)
				)
			});
			await letters.load();
			const view = letters.view('sent1')!;
			letters.clear();
			reading.settle(body('sent1', 'Words.'));
			await view.loaded;
			expect(letters.bodies.size).toBe(0);
		});

		it('keeps nothing of a letter sealed or changed as you signed out', async () => {
			const sending = later<{ letter: LetterRow; body: LetterBodyRow }>();
			const changing = later<LetterBodyRow>();
			const { letters } = setup({
				sendLetter: vi.fn(() => sending.promise),
				changeLetter: vi.fn(() => changing.promise)
			});
			await letters.load();
			const view = letters.view('sent1')!;
			await view.loaded;
			view.editing = 'New words.';
			const change = letters.change(view);
			const draft = letters.newDraft({ to: 'mei', at: 'roof' });
			draft.text = 'Hello';
			draft.opensOn = '2027-02-14';
			const send = letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
			await Promise.resolve();
			await Promise.resolve();
			letters.clear();
			changing.settle(body('sent1', 'New words.'));
			sending.settle({
				letter: letter('new1', { fromId: 'rin', toId: 'mei' }),
				body: body('new1', 'Hello')
			});
			await change;
			expect(await send).toBeNull();
			expect(letters.sent).toEqual([]);
			expect(letters.bodies.size).toBe(0);
		});
	});

	describe('a refused letter', () => {
		it('says when whom it is for is no longer in that station', async () => {
			for (const error of [
				new DataError('not-allowed'),
				new DataError('invalid', { problems: { toId: 'not-member' } })
			]) {
				const { letters } = setup({ sendLetter: vi.fn(() => Promise.reject(error)) });
				const draft = letters.newDraft({ to: 'mei', at: 'roof' });
				draft.text = 'Hello';
				draft.opensOn = '2027-02-14';
				await letters.send(draft, { name: 'Mei', station: 'Rooftop watchers' });
				expect(draft.error).toBe('They are not in that station any more.');
			}
		});
	});
});
