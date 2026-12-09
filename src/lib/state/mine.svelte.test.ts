import { describe, expect, it, vi } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import type { MyReply, MyReplyPage, NotePage } from '#lib/data/notes.ts';
import type { NoteRow, ReplyRow } from '#lib/data/types.ts';
import { MyNotes, type MyNotesDeps } from './mine.svelte.ts';

const NOW = Date.parse('2026-12-06T12:00:00.000Z');
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

const note = (id: string, minutesAgo: number, over: Partial<NoteRow> = {}): NoteRow =>
	({
		$id: id,
		$createdAt: at(minutesAgo),
		authorId: 'rin',
		place: 'star:102098',
		placeName: 'Deneb',
		text: `Note ${id}`,
		photoId: null,
		editedAt: null,
		...over
	}) as NoteRow;
const reply = (id: string, minutesAgo: number, on: NoteRow | null): MyReply => ({
	reply: {
		$id: id,
		$createdAt: at(minutesAgo),
		noteId: on?.$id ?? 'gone',
		authorId: 'rin',
		text: `Reply ${id}`
	} as ReplyRow,
	note: on
});
const notePage = (notes: NoteRow[], next: string | null = null): NotePage => ({
	notes,
	total: notes.length,
	next
});
const replyPage = (replies: MyReply[], next: string | null = null): MyReplyPage => ({
	replies,
	total: replies.length,
	next
});

const siti = note('siti1', 3000, { authorId: 'siti', placeName: 'Betelgeuse' });
const removed = note('gone1', 3000, {
	authorId: '_gone',
	placeName: 'Vega',
	text: '',
	removed: true
});

function setup(over: Partial<MyNotesDeps> = {}) {
	const deps: MyNotesDeps = {
		listNotesBy: vi.fn(() => Promise.resolve(notePage([note('deneb', 2880)]))),
		listMyReplies: vi.fn(() =>
			Promise.resolve(replyPage([reply('r1', 20, removed), reply('r2', 1440, siti)]))
		),
		...over
	};
	const prepare = vi.fn(() => Promise.resolve());
	const mine = new MyNotes({ me: 'rin', prepare, deps });
	return { mine, deps, prepare };
}

const nameOf = (id: string) => (id === 'siti' ? 'Siti' : 'A traveller');

describe('MyNotes (3.12)', () => {
	it('lists your notes and your replies together, newest first, worded by what they are on', async () => {
		const { mine, prepare } = setup();
		await mine.load();
		expect(mine.items.map((i) => mine.row(i, NOW, nameOf))).toEqual([
			{
				id: 'reply:r1',
				mark: 'reply',
				icon: 'reply',
				title: 'Your reply to a removed note on Vega',
				sub: '“Reply r1”',
				end: '20m'
			},
			{
				id: 'reply:r2',
				mark: 'reply',
				icon: 'reply',
				title: 'Your reply to Siti on Betelgeuse',
				sub: '“Reply r2”',
				end: '1d'
			},
			{
				id: 'note:deneb',
				mark: 'star',
				icon: 'place',
				title: 'Your note on Deneb',
				sub: '“Note deneb”',
				end: '2d'
			}
		]);
		// the writers of the notes replied to are read for their names
		expect(prepare).toHaveBeenCalledWith([removed, siti]);
		expect(mine.noteOf('reply:r2')).toBe(siti);
		expect(mine.noteOf('note:deneb')?.$id).toBe('deneb');
	});

	it('leaves out a reply whose note is gone, and one under a note of your own', async () => {
		const { mine } = setup({
			listMyReplies: vi.fn(() =>
				Promise.resolve(replyPage([reply('r1', 20, null), reply('r2', 30, note('own', 40))]))
			)
		});
		await mine.load();
		expect(mine.items.map((i) => i.id)).toEqual(['note:deneb']);
	});

	it('pages on: shows nothing older than what is still unread, and More reads that list on', async () => {
		const listNotesBy = vi.fn((_id: string, options?: { cursor?: string }) =>
			Promise.resolve(
				options?.cursor
					? notePage([note('n3', 500)])
					: notePage([note('n1', 10), note('n2', 100)], 'n2')
			)
		);
		const listMyReplies = vi.fn((options?: { cursor?: string }) =>
			Promise.resolve(
				options?.cursor
					? replyPage([reply('r3', 600, siti)])
					: replyPage([reply('r1', 50, siti), reply('r2', 400, siti)], 'r2')
			)
		);
		const { mine } = setup({ listNotesBy, listMyReplies });
		await mine.load();
		expect(listNotesBy).toHaveBeenCalledWith('rin', {});
		expect(listMyReplies).toHaveBeenCalledWith({});
		// notes beyond n2 are unread, so r2 (older than n2) waits
		expect(mine.items.map((i) => i.id)).toEqual(['note:n1', 'reply:r1', 'note:n2']);
		expect(mine.more).toBe(true);
		await mine.readMore();
		expect(listNotesBy).toHaveBeenLastCalledWith('rin', { cursor: 'n2' });
		expect(mine.items.map((i) => i.id)).toEqual(['note:n1', 'reply:r1', 'note:n2', 'reply:r2']);
		await mine.readMore();
		expect(listMyReplies).toHaveBeenLastCalledWith({ cursor: 'r2' });
		expect(mine.items.map((i) => i.id)).toEqual([
			'note:n1',
			'reply:r1',
			'note:n2',
			'reply:r2',
			'note:n3',
			'reply:r3'
		]);
		expect(mine.more).toBe(false);
	});

	it('words a read that failed, and tries again', async () => {
		const listMyReplies = vi
			.fn()
			.mockRejectedValueOnce(new DataError('offline'))
			.mockResolvedValue(replyPage([]));
		const { mine } = setup({ listMyReplies });
		await mine.load();
		expect(mine.error).toBe('You are offline. Check your connection and try again.');
		expect(mine.loading).toBe(false);
		await mine.retry();
		expect(mine.error).toBeNull();
		expect(mine.items.map((i) => i.id)).toEqual(['note:deneb']);
	});

	it('follows a note of yours deleted, or now removed, and the replies on it', async () => {
		const { mine } = setup({
			listMyReplies: vi.fn(() => Promise.resolve(replyPage([reply('r2', 1440, siti)])))
		});
		await mine.load();
		mine.forget('deneb', null);
		expect(mine.items.map((i) => i.id)).toEqual(['reply:r2']);
		const now = { ...siti, authorId: '_gone', text: '', removed: true };
		mine.forget('siti1', now);
		expect(mine.row(mine.items[0], NOW, nameOf).title).toBe(
			'Your reply to a removed note on Betelgeuse'
		);
		mine.forget('siti1', null);
		expect(mine.items).toEqual([]);
	});
});
