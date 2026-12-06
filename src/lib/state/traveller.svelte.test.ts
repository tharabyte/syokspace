import { describe, expect, it, vi } from 'vitest';
import type { NotePage } from '#lib/data/notes.ts';
import type { NoteRow, ProfileRow } from '#lib/data/types.ts';
import { TravellerView, flyingSince } from './traveller.svelte.ts';

const aina = {
	$id: 'aina',
	$createdAt: '2026-11-14T08:00:00.000Z',
	name: 'Aina',
	handle: 'aina',
	hue: 200
} as ProfileRow;

const NOW = Date.parse('2026-12-06T12:00:00.000Z');

const note = (id: string, minutesAgo: number, text = `Note ${id}`): NoteRow =>
	({
		$id: id,
		$createdAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
		authorId: 'aina',
		place: 'star:91262',
		placeName: 'Vega',
		text,
		photoId: null,
		editedAt: null
	}) as NoteRow;

const page = (notes: NoteRow[], next: string | null = null): NotePage => ({
	notes,
	total: notes.length,
	next
});

describe('flyingSince', () => {
	it('says the month and year someone started flying', () => {
		expect(flyingSince('2026-11-14T08:00:00.000Z')).toBe('flying since Nov 2026');
	});
});

describe('TravellerView', () => {
	it('heads with the handle and since when they fly', () => {
		const view = new TravellerView(aina, { listNotesBy: vi.fn() });
		expect(view.line).toBe('@aina · flying since Nov 2026');
	});

	it('reads their notes, newest first, and more from where it left off', async () => {
		const listNotesBy = vi.fn((_id: string, options?: { cursor?: string }) =>
			Promise.resolve(
				options?.cursor ? page([note('c', 3000)]) : page([note('a', 120), note('b', 2880)], 'b')
			)
		);
		const view = new TravellerView(aina, { listNotesBy });
		await view.load();
		expect(listNotesBy).toHaveBeenCalledWith('aina', {});
		expect(view.notes.map((n) => n.$id)).toEqual(['a', 'b']);
		expect(view.next).toBe('b');
		await view.more();
		expect(listNotesBy).toHaveBeenLastCalledWith('aina', { cursor: 'b' });
		expect(view.notes.map((n) => n.$id)).toEqual(['a', 'b', 'c']);
		expect(view.next).toBeNull();
	});

	it('words each note as a row: the place, the words quoted on one line, how long ago', async () => {
		const view = new TravellerView(aina, {
			listNotesBy: () => Promise.resolve(page([note('a', 120, 'Saw this one\nfrom a rooftop.')]))
		});
		await view.load();
		expect(view.row(view.notes[0], NOW)).toEqual({
			id: 'a',
			mark: 'star',
			title: 'Vega',
			sub: '“Saw this one from a rooftop.”',
			end: '2h'
		});
	});

	it('words a note at a station by its station and the star it sits beside', async () => {
		const view = new TravellerView(aina, {
			listNotesBy: () =>
				Promise.resolve(
					page([{ ...note('s', 60), place: 'st:roof', placeName: 'Rooftop watchers' }])
				)
		});
		await view.load();
		const beside = (id: string) => (id === 'roof' ? 'Vega' : null);
		expect(view.row(view.notes[0], NOW, beside)).toEqual({
			id: 's',
			mark: 'station',
			title: 'Rooftop watchers',
			sub: 'Station beside Vega',
			end: '1h'
		});
		expect(view.row(view.notes[0], NOW, () => null).sub).toBe('Station');
	});

	it('words a list that did not load', async () => {
		const view = new TravellerView(aina, {
			listNotesBy: () => Promise.reject(new Error('offline'))
		});
		await view.load();
		expect(view.error).toBe('Something went wrong on our side. Try again in a moment.');
		expect(view.loading).toBe(false);
	});

	it('goes on from where a failed More stopped, keeping what was read', async () => {
		const listNotesBy = vi
			.fn()
			.mockResolvedValueOnce(page([note('a', 120)], 'a'))
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce(page([note('b', 3000)]));
		const view = new TravellerView(aina, { listNotesBy });
		await view.load();
		await view.more();
		expect(view.error).not.toBeNull();
		await view.retry();
		expect(listNotesBy).toHaveBeenLastCalledWith('aina', { cursor: 'a' });
		expect(view.notes.map((n) => n.$id)).toEqual(['a', 'b']);
	});
});
