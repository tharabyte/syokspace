import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import NotesFeed from './NotesFeed.svelte';
import type { CardModel } from './types.ts';

const card = (id: string, over: Partial<CardModel> = {}): CardModel => ({
	id,
	who: 'Aina',
	hue: 200,
	mine: false,
	meta: 'on Vega · 2h',
	text: `Note ${id}`,
	photo: null,
	links: [],
	replies: 0,
	arrived: false,
	...over
});

const props = (over: Record<string, unknown> = {}) => ({
	tab: 'recent' as const,
	list: { loading: false, error: null, cards: [card('a', { replies: 2 }), card('b')] },
	nearLy: 50,
	onTab: vi.fn(),
	onMore: vi.fn(),
	onRetry: vi.fn(),
	onClose: vi.fn(),
	onOpen: vi.fn(),
	onReply: vi.fn(),
	onLink: vi.fn(),
	onOpenLink: vi.fn(),
	onSomewhere: vi.fn(),
	onSignIn: vi.fn(),
	...over
});

describe('NotesFeed', () => {
	it('is the Notes panel with Recent, Near you and Yours, and the notes as cards', async () => {
		const screen = await render(NotesFeed, props());
		const panel = screen.getByRole('region', { name: 'Notes' });
		await expect.element(panel).toHaveClass('sk-panel--tall');
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Notes' }))
			.toHaveClass('sk-h2');
		expect(screen.getByRole('tab').all()).toHaveLength(3);
		await expect
			.element(screen.getByRole('tab', { name: 'Recent' }))
			.toHaveAttribute('aria-selected', 'true');
		const cards = screen.getByRole('tabpanel', { name: 'Recent' }).getByRole('article').all();
		expect(cards).toHaveLength(2);
		await expect.element(cards[0].getByText('on Vega · 2h')).toBeVisible();
	});

	it('switches tabs, opens a note from its words, replies and links', async () => {
		const p = props();
		const screen = await render(NotesFeed, p);
		await screen.getByRole('tab', { name: 'Near you' }).click();
		expect(p.onTab).toHaveBeenCalledWith('near');
		await screen.getByRole('button', { name: 'Note b' }).click();
		expect(p.onOpen).toHaveBeenCalledWith('b');
		await screen.getByRole('button', { name: '2 replies' }).click();
		expect(p.onReply).toHaveBeenCalledWith('a');
		await screen.getByRole('button', { name: 'Link', exact: true }).first().click();
		expect(p.onLink).toHaveBeenCalledWith('a');
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(p.onClose).toHaveBeenCalled();
	});

	it('reads more with More notes', async () => {
		const p = props({ more: true });
		const screen = await render(NotesFeed, p);
		await screen.getByRole('button', { name: 'More notes' }).click();
		expect(p.onMore).toHaveBeenCalled();
	});

	it('offers Take me somewhere when nothing is near', async () => {
		const p = props({ tab: 'near', list: { loading: false, error: null, cards: [] } });
		const screen = await render(NotesFeed, p);
		await expect
			.element(screen.getByText('None of the newest notes are within 50 light years.'))
			.toBeVisible();
		await screen.getByRole('button', { name: 'Take me somewhere' }).click();
		expect(p.onSomewhere).toHaveBeenCalled();
	});

	it('asks a guest to sign in to see their notes', async () => {
		const p = props({
			tab: 'yours',
			guest: true,
			list: { loading: false, error: null, cards: [] }
		});
		const screen = await render(NotesFeed, p);
		await expect.element(screen.getByText('Sign in to see your notes.')).toBeVisible();
		await screen.getByRole('button', { name: 'Sign in' }).click();
		expect(p.onSignIn).toHaveBeenCalled();
	});

	it('says it is looking, and words a list that did not load with Try again', async () => {
		const loading = await render(
			NotesFeed,
			props({ list: { loading: true, error: null, cards: [] } })
		);
		await expect.element(loading.getByText('Finding notes')).toBeVisible();
		await loading.unmount();
		const p = props({ list: { loading: false, error: 'The notes did not load.', cards: [] } });
		const screen = await render(NotesFeed, p);
		await expect.element(screen.getByRole('alert')).toHaveTextContent('The notes did not load.');
		await screen.getByRole('button', { name: 'Try again' }).click();
		expect(p.onRetry).toHaveBeenCalled();
	});

	it('says when More found nothing more near you, and offers More while there is more', async () => {
		const p = props({ tab: 'near', noneMore: true, more: true });
		const screen = await render(NotesFeed, p);
		await expect.element(screen.getByText('None near you among the newest notes.')).toBeVisible();
		await screen.getByRole('button', { name: 'More notes' }).click();
		expect(p.onMore).toHaveBeenCalled();
	});

	it('offers More under the empty Near you while older notes remain', async () => {
		const screen = await render(
			NotesFeed,
			props({ tab: 'near', more: true, list: { loading: false, error: null, cards: [] } })
		);
		await expect.element(screen.getByRole('button', { name: 'More notes' })).toBeVisible();
	});

	it('keeps the cards read above a More that failed', async () => {
		const screen = await render(
			NotesFeed,
			props({ list: { loading: false, error: 'The notes did not load.', cards: [card('a')] } })
		);
		await expect.element(screen.getByRole('article')).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
	});
});
