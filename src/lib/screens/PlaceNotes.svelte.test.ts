import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PlaceNotes from './PlaceNotes.svelte';
import type { CardModel } from './types.ts';

const card = (id: string, over: Partial<CardModel> = {}): CardModel => ({
	id,
	who: 'Aina',
	hue: 200,
	mine: false,
	meta: '@aina · 2h',
	text: `Note ${id}`,
	photo: null,
	links: [],
	replies: 0,
	arrived: false,
	...over
});

const props = (over: Record<string, unknown> = {}) => ({
	name: 'Vega',
	eyebrow: 'Star in Lyra',
	line: '25 ly from the Sun · 12 notes',
	tab: 'recent' as const,
	recent: { loading: false, error: null, cards: [card('a', { arrived: true }), card('b')] },
	linked: { loading: false, error: null, cards: [] },
	onTab: vi.fn(),
	onMore: vi.fn(),
	onRetry: vi.fn(),
	onClose: vi.fn(),
	onWrite: vi.fn(),
	onReply: vi.fn(),
	onLink: vi.fn(),
	onOpenLink: vi.fn(),
	...over
});

describe('PlaceNotes', () => {
	it('has Fly here beside Write while you are not there, and none once you are', async () => {
		const onFlyHere = vi.fn();
		const screen = await render(PlaceNotes, props({ onFlyHere }));
		const fly = screen.getByRole('button', { name: 'Fly here' });
		await expect.element(fly).toHaveClass('sk-btn', 'sk-btn--ghost');
		// on phone it is the arrow alone, named Fly here
		expect(fly.element().querySelector('.sk-tablet-up')?.textContent).toBe('Fly here');
		await fly.click();
		expect(onFlyHere).toHaveBeenCalledOnce();
		const there = await render(PlaceNotes, props());
		expect(there.container.querySelectorAll('[aria-label="Fly here"]')).toHaveLength(0);
	});

	it('heads with the kind of place, its name and one line, and lists the notes', async () => {
		const screen = await render(PlaceNotes, props());
		const panel = screen.getByRole('region', { name: 'Vega' });
		await expect.element(panel).toHaveClass('sk-panel--tall');
		await expect.element(screen.getByText('Star in Lyra')).toHaveClass('sk-eyebrow');
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Vega' }))
			.toHaveClass('sk-name');
		await expect.element(screen.getByText('25 ly from the Sun · 12 notes')).toBeVisible();
		await expect
			.element(screen.getByRole('tab', { name: 'Recent' }))
			.toHaveAttribute('aria-selected', 'true');
		const list = screen.getByRole('tabpanel', { name: 'Recent' });
		const cards = list.getByRole('article').all();
		expect(cards).toHaveLength(2);
		await expect.element(cards[0]).toHaveClass('sk-note--arrived');
	});

	it('has Write a note and the watch bell in its foot, and no share button', async () => {
		const onWatch = vi.fn();
		const p = props({ onWatch });
		const screen = await render(PlaceNotes, p);
		await screen.getByRole('button', { name: 'Write a note' }).click();
		expect(p.onWrite).toHaveBeenCalledOnce();
		const bell = screen.getByRole('button', { name: 'Watch Vega' });
		await expect.element(bell).toHaveAttribute('aria-pressed', 'false');
		await bell.click();
		expect(onWatch).toHaveBeenCalledOnce();
		expect(document.querySelectorAll('.sk-panel__foot button')).toHaveLength(2);
	});

	it('shows the bell pressed and lit while you watch the place', async () => {
		const screen = await render(PlaceNotes, props({ watched: true, onWatch: vi.fn() }));
		const bell = screen.getByRole('button', { name: 'Watch Vega' });
		await expect.element(bell).toHaveAttribute('aria-pressed', 'true');
		await expect.element(bell).toHaveClass('sk-iconbtn--on');
	});

	it('has no bell where watching is not offered', async () => {
		const screen = await render(PlaceNotes, props());
		expect(screen.getByRole('button', { name: 'Watch Vega' }).elements()).toHaveLength(0);
	});

	it('acts on a note by its id', async () => {
		const p = props();
		const screen = await render(PlaceNotes, p);
		await screen.getByRole('button', { name: 'Reply' }).first().click();
		await screen.getByRole('button', { name: 'Link', exact: true }).nth(1).click();
		expect(p.onReply).toHaveBeenCalledWith('a');
		expect(p.onLink).toHaveBeenCalledWith('b');
	});

	it('offers more notes, and says plainly when there are none', async () => {
		const p = props({ more: true });
		const screen = await render(PlaceNotes, p);
		await screen.getByRole('button', { name: 'More notes' }).click();
		expect(p.onMore).toHaveBeenCalledOnce();
		await screen.unmount();
		const empty = await render(
			PlaceNotes,
			props({ recent: { loading: false, error: null, cards: [] } })
		);
		await expect.element(empty.getByText('Nobody has left a note here yet.')).toBeVisible();
	});

	it('shows the notes linked here on their tab', async () => {
		const p = props({
			tab: 'linked',
			linked: { loading: false, error: null, cards: [card('far', { meta: 'on Deneb · just now' })] }
		});
		const screen = await render(PlaceNotes, p);
		const list = screen.getByRole('tabpanel', { name: 'Linked here' });
		await expect.element(list.getByText('on Deneb · just now')).toBeVisible();
		await screen.getByRole('tab', { name: 'Recent' }).click();
		expect(p.onTab).toHaveBeenCalledWith('recent');
	});

	it('says when the notes did not load, with Try again', async () => {
		const p = props({ recent: { loading: false, error: 'The notes did not load.', cards: [] } });
		const screen = await render(PlaceNotes, p);
		await expect.element(screen.getByRole('alert')).toHaveTextContent('The notes did not load.');
		await screen.getByRole('button', { name: 'Try again' }).click();
		expect(p.onRetry).toHaveBeenCalledOnce();
	});
});

describe('PlaceNotes with removed notes and your own', () => {
	it('keeps a removed note in its place with its reply count, and More only on yours', async () => {
		const onNoteMore = vi.fn();
		const onReply = vi.fn();
		const screen = await render(
			PlaceNotes,
			props({
				onNoteMore,
				onReply,
				recent: {
					loading: false,
					error: null,
					cards: [
						card('gone', { who: '', meta: '', text: '', replies: 2, removed: true }),
						card('mine', { who: 'You', mine: true }),
						card('theirs')
					]
				}
			})
		);
		const cards = [...document.querySelectorAll('.sk-note')];
		expect(cards[0].classList.contains('sk-note--removed')).toBe(true);
		await screen.getByRole('button', { name: '2 replies' }).click();
		expect(onReply).toHaveBeenCalledWith('gone');
		expect(document.querySelectorAll('.sk-note__more')).toHaveLength(1);
		await screen.getByRole('button', { name: 'More' }).click();
		expect(onNoteMore).toHaveBeenCalledWith('mine');
	});
});
