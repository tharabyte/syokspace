import { describe, expect, it, vi } from 'vitest';
import type { Arrival, NotePage } from '#lib/data/notes.ts';
import type { LinkRow, NoteRow, ProfileRow, ReplyRow } from '#lib/data/types.ts';
import { DataError } from '#lib/data/errors.ts';
import { Updates, type UpdateItem, type UpdatesDeps } from './updates.svelte.ts';

const NOW = Date.parse('2026-12-06T12:00:00.000Z');
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

const note = (id: string, by: string, minutesAgo: number, place = 'star:91262', name = 'Vega') =>
	({
		$id: id,
		$createdAt: at(minutesAgo),
		authorId: by,
		place,
		placeName: name,
		text: `Note ${id}`,
		photoId: null,
		editedAt: null
	}) as NoteRow;
const reply = (id: string, noteId: string, by: string, minutesAgo: number) =>
	({ $id: id, $createdAt: at(minutesAgo), noteId, authorId: by, text: `Reply ${id}` }) as ReplyRow;
const link = (id: string, from: string, to: string, by: string, minutesAgo: number) =>
	({
		$id: id,
		$createdAt: at(minutesAgo),
		fromNoteId: from,
		toNoteId: to,
		toPlace: null,
		authorId: by
	}) as LinkRow;
const profile = (id: string, name: string) =>
	({ $id: id, name, handle: id, hue: 200 }) as ProfileRow;

const mine = note('mine', 'rin', 600);
const page = (notes: NoteRow[]): NotePage => ({ notes, total: notes.length, next: null });

function deps(over: Partial<UpdatesDeps> = {}): UpdatesDeps {
	return {
		listNotesBy: vi.fn(() => Promise.resolve(page([mine]))),
		repliesToMany: vi.fn(() =>
			Promise.resolve([reply('r1', 'mine', 'mei', 40), reply('r0', 'mine', 'rin', 30)])
		),
		linksToMany: vi.fn(() => Promise.resolve([link('l1', 'theirs', 'mine', 'daniel', 300)])),
		notesAtMany: vi.fn(() =>
			Promise.resolve([note('aina1', 'aina', 120), note('own', 'rin', 100)])
		),
		getNotes: vi.fn(() => Promise.resolve([note('theirs', 'daniel', 310, 'star:97649', 'Altair')])),
		getProfiles: vi.fn(() =>
			Promise.resolve(
				new Map([
					['mei', profile('mei', 'Mei')],
					['aina', profile('aina', 'Aina')],
					['daniel', profile('daniel', 'Daniel')]
				])
			)
		),
		watchArrivals: vi.fn(() => () => undefined),
		...over
	};
}

function memory(start?: number) {
	const kept = new Map<string, string>();
	if (start !== undefined) kept.set('syokspace:updates-seen:rin', String(start));
	return {
		get: (key: string) => kept.get(key) ?? null,
		set: (key: string, value: string) => void kept.set(key, value),
		kept
	};
}

function setup(over: Partial<UpdatesDeps> = {}, seen?: number) {
	const d = deps(over);
	const store = memory(seen);
	let now = NOW;
	const updates = new Updates({
		deps: d,
		me: () => 'rin',
		places: () => ['star:91262'],
		storage: store,
		now: () => now
	});
	return { updates, d, store, later: (ms: number) => (now += ms) };
}

describe('Updates', () => {
	it('lists replies and links to your notes and new notes where you watch, newest first', async () => {
		const { updates } = setup();
		await updates.load();
		expect(updates.items.map((i) => [i.title, i.sub, i.end])).toEqual([
			['Mei replied on Vega', '“Reply r1”', '40m'],
			['Aina wrote on Vega', '“Note aina1”', '2h'],
			['Daniel linked your note', 'From a note on Altair', '5h']
		]);
	});

	it('leaves out what you wrote yourself', async () => {
		const { updates } = setup();
		await updates.load();
		expect(updates.items.some((i) => i.title.startsWith('Rin'))).toBe(false);
		expect(updates.items).toHaveLength(3);
	});

	it('leaves out a removed note where you watch: nobody wrote it any more', async () => {
		const gone = { ...note('gone', '_gone', 50), text: '', removed: true } as NoteRow;
		const { updates } = setup({
			notesAtMany: vi.fn(() => Promise.resolve([gone, note('aina1', 'aina', 120)]))
		});
		await updates.load();
		expect(updates.items.map((i) => i.id)).not.toContain('note:gone');
		expect(updates.items.map((i) => i.id)).toContain('note:aina1');
	});

	it('opens the note each one is about', async () => {
		const { updates } = setup();
		await updates.load();
		expect(updates.items.map((i) => i.note?.$id)).toEqual(['mine', 'aina1', 'theirs']);
	});

	it('reads your newest 100 notes and the places you watch', async () => {
		const { updates, d } = setup();
		await updates.load();
		expect(d.listNotesBy).toHaveBeenCalledWith('rin', { limit: 100 });
		expect(d.repliesToMany).toHaveBeenCalledWith(['mine'], 'rin');
		expect(d.linksToMany).toHaveBeenCalledWith(['mine'], 'rin');
		expect(d.notesAtMany).toHaveBeenCalledWith(['star:91262'], 'rin');
	});

	it('names someone with no profile plainly', async () => {
		const { updates } = setup({ getProfiles: vi.fn(() => Promise.resolve(new Map())) });
		await updates.load();
		expect(updates.items[0].title).toBe('Someone replied on Vega');
	});

	it('drops a link whose note is gone', async () => {
		const { updates } = setup({ getNotes: vi.fn(() => Promise.resolve([])) });
		await updates.load();
		expect(updates.items.map((i) => i.title)).not.toContain('Daniel linked your note');
	});

	it('says when it could not read, and keeps what it had', async () => {
		const { updates, d } = setup();
		await updates.load();
		vi.mocked(d.repliesToMany).mockRejectedValueOnce(new DataError('offline'));
		await updates.load();
		expect(updates.error).toBe('You are offline. Check your connection and try again.');
		expect(updates.items).toHaveLength(3);
	});

	describe('the dot on You', () => {
		it('lights for anything newer than when you last looked', async () => {
			const { updates } = setup({}, NOW - 60 * 60_000);
			await updates.load();
			expect(updates.fresh).toBe(true);
			updates.seen();
			expect(updates.fresh).toBe(false);
		});

		it('remembers when you looked, per person', async () => {
			const { updates, store } = setup({}, NOW - 60 * 60_000);
			await updates.load();
			updates.seen();
			expect(store.kept.get('syokspace:updates-seen:rin')).toBe(String(NOW));
		});

		// Fails if a device clock behind Appwrite's keeps the dot lit after you looked.
		it('goes out when you look, even with the device clock behind', async () => {
			const { updates, later } = setup({}, NOW - 60 * 60_000);
			await updates.load();
			later(-24 * 60 * 60_000);
			updates.seen();
			expect(updates.fresh).toBe(false);
		});

		it('lights for an invitation or a letter newer than when you last looked', async () => {
			const d = deps({
				listNotesBy: vi.fn(() => Promise.resolve(page([]))),
				repliesToMany: vi.fn(() => Promise.resolve([])),
				linksToMany: vi.fn(() => Promise.resolve([])),
				notesAtMany: vi.fn(() => Promise.resolve([]))
			});
			const store = memory(NOW - 60 * 60_000);
			let more: UpdateItem[] = [];
			const updates = new Updates({
				deps: d,
				me: () => 'rin',
				places: () => [],
				storage: store,
				now: () => NOW,
				more: () => more
			});
			await updates.load();
			expect(updates.fresh).toBe(false);
			more = [
				{
					id: 'invite:roof',
					kind: 'invite',
					title: 'Siti invited you to Rooftop watchers',
					sub: 'Station beside Vega',
					end: '10m',
					at: at(10)
				}
			];
			expect(updates.all.map((i) => i.id)).toEqual(['invite:roof']);
			expect(updates.fresh).toBe(true);
			updates.seen();
			expect(updates.fresh).toBe(false);
		});

		it('starts dark the first time: what was there before is not news', async () => {
			const { updates } = setup();
			await updates.load();
			expect(updates.fresh).toBe(false);
		});
	});

	describe('live', () => {
		function live(over: Partial<UpdatesDeps> = {}) {
			let hear: (a: Arrival) => void = () => undefined;
			const stop = vi.fn();
			const s = setup(
				{
					watchArrivals: vi.fn((on: (a: Arrival) => void) => {
						hear = on;
						return stop;
					}),
					...over
				},
				NOW - 60 * 60_000
			);
			return { ...s, hear: (a: Arrival) => hear(a), stop };
		}

		it('reads again shortly after something about you arrives', async () => {
			vi.useFakeTimers();
			try {
				const { updates, d, hear } = live();
				await updates.load();
				updates.start();
				hear({ kind: 'reply', row: reply('r2', 'mine', 'mei', 0) });
				hear({ kind: 'note', row: note('n9', 'aina', 0) });
				await vi.advanceTimersByTimeAsync(2000);
				expect(d.repliesToMany).toHaveBeenCalledTimes(2);
			} finally {
				vi.useRealTimers();
			}
		});

		it('ignores what is not about you or where you watch, and your own writing', async () => {
			vi.useFakeTimers();
			try {
				const { updates, d, hear } = live();
				await updates.load();
				updates.start();
				hear({ kind: 'reply', row: reply('r3', 'someone-else', 'mei', 0) });
				hear({ kind: 'note', row: note('n8', 'aina', 0, 'gal:mw') });
				hear({ kind: 'note', row: note('n7', 'rin', 0) });
				hear({ kind: 'link', row: link('l2', 'x', 'other', 'mei', 0) });
				await vi.advanceTimersByTimeAsync(2000);
				expect(d.repliesToMany).toHaveBeenCalledTimes(1);
			} finally {
				vi.useRealTimers();
			}
		});

		it('stops listening on clear, and forgets the list', async () => {
			const { updates, stop } = live();
			await updates.load();
			updates.start();
			updates.clear();
			expect(stop).toHaveBeenCalledOnce();
			expect(updates.items).toEqual([]);
			expect(updates.fresh).toBe(false);
		});
	});
});
