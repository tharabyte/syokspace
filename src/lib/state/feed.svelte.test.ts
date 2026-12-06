import { describe, expect, it, vi } from 'vitest';
import type { NotePage } from '#lib/data/notes.ts';
import type { NoteRow } from '#lib/data/types.ts';
import {
	FeedView,
	NEAR_YOU_FIND,
	NEAR_YOU_LY,
	NEAR_YOU_PAGES,
	SOMEWHERE_FRESH_MS,
	SomewherePlaces,
	type FeedDeps
} from './feed.svelte.ts';

const note = (id: string, place = 'star:91262', authorId = 'aina'): NoteRow =>
	({
		$id: id,
		$createdAt: '2026-12-06T10:00:00.000Z',
		authorId,
		place,
		placeName: 'Vega',
		text: `Note ${id}`,
		photoId: null,
		editedAt: null
	}) as NoteRow;

const page = (notes: NoteRow[], next: string | null = null): NotePage => ({
	notes,
	total: notes.length,
	next
});

function fakeDeps(over: Partial<FeedDeps> = {}) {
	return {
		listRecentNotes: vi.fn(() => Promise.resolve(page([note('a'), note('b')], 'b'))),
		listNotesBy: vi.fn(() => Promise.resolve(page([note('m', 'star:0', 'rin')]))),
		...over
	} satisfies FeedDeps;
}

const settle = () => new Promise((r) => setTimeout(r, 0));

function feed(
	deps: FeedDeps,
	over: { distance?: (key: string) => number | null; me?: { id: string } | null } = {}
) {
	const prepare = vi.fn(() => Promise.resolve());
	const view = new FeedView({
		deps,
		sky: () => ({ distanceTo: over.distance ?? (() => 10) }),
		me: () => (over.me === undefined ? { id: 'rin' } : over.me),
		prepare
	});
	return { view, prepare };
}

describe('FeedView', () => {
	it('opens on Recent with the newest notes, and readies their cards', async () => {
		const deps = fakeDeps();
		const { view, prepare } = feed(deps);
		await view.start();
		expect(view.tab).toBe('recent');
		expect(view.recent.notes.map((n) => n.$id)).toEqual(['a', 'b']);
		expect(view.recent.next).toBe('b');
		expect(view.recent.loading).toBe(false);
		expect(prepare).toHaveBeenCalledWith([note('a'), note('b')]);
	});

	it('reads more of Recent from where it left off, without doubles', async () => {
		const deps = fakeDeps({
			listRecentNotes: vi.fn((options?: { cursor?: string }) =>
				Promise.resolve(
					options?.cursor ? page([note('b'), note('c')]) : page([note('a'), note('b')], 'b')
				)
			)
		});
		const { view } = feed(deps);
		await view.start();
		await view.more();
		expect(deps.listRecentNotes).toHaveBeenLastCalledWith({ cursor: 'b' });
		expect(view.recent.notes.map((n) => n.$id)).toEqual(['a', 'b', 'c']);
		expect(view.recent.next).toBeNull();
	});

	it('words a Recent that did not load, and loads it again on Try again', async () => {
		const deps = fakeDeps({
			listRecentNotes: vi
				.fn()
				.mockRejectedValueOnce(new Error('offline'))
				.mockResolvedValue(page([note('a')]))
		});
		const { view } = feed(deps);
		await view.start();
		expect(view.recent.error).toBe('Something went wrong on our side. Try again in a moment.');
		await view.retry();
		expect(view.recent.error).toBeNull();
		expect(view.recent.notes).toHaveLength(1);
	});

	it(`keeps the notes within ${NEAR_YOU_LY} ly of the ship for Near you`, async () => {
		const deps = fakeDeps({
			listRecentNotes: vi.fn(() =>
				Promise.resolve(page([note('near', 'star:1'), note('far', 'star:2'), note('lost', 'x:3')]))
			)
		});
		const { view } = feed(deps, {
			distance: (key) => (key === 'star:1' ? NEAR_YOU_LY : key === 'star:2' ? 51 : null)
		});
		await view.start();
		await view.setTab('near');
		expect(view.near.notes.map((n) => n.$id)).toEqual(['near']);
	});

	it(`reads on for Near you until ${NEAR_YOU_FIND} are found`, async () => {
		let n = 0;
		const deps = fakeDeps({
			listRecentNotes: vi.fn(() => {
				n += 1;
				const notes = Array.from({ length: 8 }, (_, i) => note(`p${n}-${i}`));
				return Promise.resolve(page(notes, `p${n}`));
			})
		});
		const { view } = feed(deps);
		await view.setTab('near');
		expect(deps.listRecentNotes).toHaveBeenCalledTimes(3);
		expect(view.near.notes).toHaveLength(24);
		expect(view.near.next).toBe('p3');
	});

	it(`stops reading for Near you after ${NEAR_YOU_PAGES} pages`, async () => {
		let n = 0;
		const deps = fakeDeps({
			listRecentNotes: vi.fn(() => {
				n += 1;
				return Promise.resolve(page([note(`far${n}`, 'star:2')], `c${n}`));
			})
		});
		const { view } = feed(deps, { distance: () => 900 });
		await view.setTab('near');
		expect(deps.listRecentNotes).toHaveBeenCalledTimes(NEAR_YOU_PAGES);
		expect(view.near.notes).toEqual([]);
		expect(view.near.loading).toBe(false);
	});

	it('shows Yours from your own notes', async () => {
		const deps = fakeDeps();
		const { view } = feed(deps);
		await view.setTab('yours');
		expect(deps.listNotesBy).toHaveBeenCalledWith('rin', {});
		expect(view.yours.notes.map((n) => n.$id)).toEqual(['m']);
	});

	it('reads nothing for Yours when a guest is flying', async () => {
		const deps = fakeDeps();
		const { view } = feed(deps, { me: null });
		await view.setTab('yours');
		expect(deps.listNotesBy).not.toHaveBeenCalled();
		expect(view.guest).toBe(true);
	});

	it('reads each tab once, however often it is shown', async () => {
		const deps = fakeDeps();
		const { view } = feed(deps);
		await view.start();
		await view.setTab('yours');
		await view.setTab('recent');
		await view.setTab('yours');
		await settle();
		expect(deps.listRecentNotes).toHaveBeenCalledTimes(1);
		expect(deps.listNotesBy).toHaveBeenCalledTimes(1);
	});

	it('says what a More round of Near you found, and has nothing more to read at the end', async () => {
		const deps = fakeDeps({
			listRecentNotes: vi.fn((options?: { cursor?: string }) =>
				Promise.resolve(
					options?.cursor
						? page([note('far', 'star:2')])
						: page(
								Array.from({ length: NEAR_YOU_FIND }, (_, i) => note(`near${i}`, 'star:1')),
								'c1'
							)
				)
			)
		});
		const { view } = feed(deps, { distance: (key) => (key === 'star:1' ? 5 : 900) });
		await view.setTab('near');
		expect(view.near.moreFound).toBeNull();
		await view.more();
		expect(view.near.moreFound).toBe(0);
		expect(view.near.next).toBeNull();
		expect(view.near.notes).toHaveLength(NEAR_YOU_FIND);
	});

	it('measures a load of Near you from one place of the ship, each place once', async () => {
		let ship = 10;
		let moved = false;
		const distance = vi.fn(() => ship);
		const deps = fakeDeps({
			listRecentNotes: vi.fn((options?: { cursor?: string }) => {
				// the first time, the ship flies on while the second page is on its way
				if (options?.cursor && !moved) {
					moved = true;
					ship = 60;
				}
				return Promise.resolve(
					options?.cursor
						? page([note('b', 'star:2')], null)
						: page([note('a', 'star:1'), note('a2', 'star:1')], 'c1')
				);
			})
		});
		const { view } = feed(deps, { distance });
		await view.setTab('near');
		// both measured where the ship ended up: neither is near any more
		expect(view.near.notes).toEqual([]);
		ship = 10;
		await view.retry();
		expect(view.near.notes.map((n) => n.$id)).toEqual(['a', 'a2', 'b']);
	});

	it('goes on from where a failed More stopped, keeping what was read', async () => {
		const listRecentNotes = vi
			.fn()
			.mockResolvedValueOnce(page([note('a')], 'a'))
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce(page([note('b')]));
		const { view } = feed(fakeDeps({ listRecentNotes }));
		await view.start();
		await view.more();
		expect(view.recent.error).not.toBeNull();
		expect(view.recent.notes.map((n) => n.$id)).toEqual(['a']);
		await view.retry();
		expect(listRecentNotes).toHaveBeenLastCalledWith({ cursor: 'a' });
		expect(view.recent.notes.map((n) => n.$id)).toEqual(['a', 'b']);
		expect(view.recent.error).toBeNull();
	});
});

describe('SomewherePlaces', () => {
	const recent = () =>
		Promise.resolve(page([note('a', 'star:1'), note('b', 'star:2'), note('c', 'star:1')]));

	it('uses the notes the feed read, each place once, on half the presses', () => {
		const load = vi.fn(() => Promise.resolve({ listRecentNotes: vi.fn(recent) }));
		const low = new SomewherePlaces(load, { random: () => 0.2 });
		expect(low.candidates([note('a', 'star:1'), note('c', 'star:1')])).toEqual(['star:1']);
		const high = new SomewherePlaces(load, { random: () => 0.7 });
		expect(high.candidates([note('a', 'star:1')])).toBeUndefined();
		expect(load).not.toHaveBeenCalled();
	});

	it('never waits: with nothing read it gives none at once and reads for next time', async () => {
		const listRecentNotes = vi.fn(recent);
		const places = new SomewherePlaces(() => Promise.resolve({ listRecentNotes }), {
			random: () => 0
		});
		expect(places.candidates()).toBeUndefined();
		await places.warm();
		expect(listRecentNotes).toHaveBeenCalledTimes(1);
		expect(places.candidates()).toEqual(['star:1', 'star:2']);
		expect(listRecentNotes).toHaveBeenCalledTimes(1);
	});

	it('reads again in the background once what it has is old', async () => {
		let now = 0;
		const listRecentNotes = vi.fn(recent);
		const places = new SomewherePlaces(() => Promise.resolve({ listRecentNotes }), {
			random: () => 0,
			now: () => now
		});
		await places.warm();
		now = SOMEWHERE_FRESH_MS + 1;
		expect(places.candidates()).toEqual(['star:1', 'star:2']);
		await places.warm();
		expect(listRecentNotes).toHaveBeenCalledTimes(2);
	});

	it('gives none when the notes do not load', async () => {
		const places = new SomewherePlaces(
			() => Promise.resolve({ listRecentNotes: () => Promise.reject(new Error('offline')) }),
			{ random: () => 0 }
		);
		await places.warm();
		expect(places.candidates()).toBeUndefined();
	});
});
