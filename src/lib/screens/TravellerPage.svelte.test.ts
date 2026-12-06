import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import TravellerPage from './TravellerPage.svelte';

const rows = [
	{
		id: 'a',
		mark: 'star' as const,
		title: 'Vega',
		sub: '“Saw this one from a rooftop in Ipoh.”',
		end: '2h'
	},
	{
		id: 'b',
		mark: 'star' as const,
		title: 'Deneb',
		sub: '“Third corner of the summer triangle.”',
		end: '2d'
	},
	{
		id: 'c',
		mark: 'station' as const,
		title: 'Rooftop watchers',
		sub: 'Station beside Altair',
		end: '5d'
	}
];

const props = (over: Record<string, unknown> = {}) => ({
	name: 'Aina',
	hue: 200,
	line: '@aina · flying since Nov 2026',
	notes: { loading: false, error: null, rows },
	onClose: vi.fn(),
	onOpen: vi.fn(),
	onMore: vi.fn(),
	onRetry: vi.fn(),
	...over
});

describe('TravellerPage', () => {
	it('heads with their mark, name, handle and since when they fly', async () => {
		const screen = await render(TravellerPage, props());
		const panel = screen.getByRole('region', { name: 'Aina' });
		await expect.element(panel).toHaveClass('sk-panel--tall');
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Aina' }))
			.toHaveClass('sk-name');
		await expect.element(screen.getByText('@aina · flying since Nov 2026')).toBeVisible();
		const avatar = screen.container.querySelector('.sk-avatar') as HTMLElement;
		expect(avatar.classList).toContain('sk-avatar--lg');
		expect(avatar.classList).not.toContain('sk-avatar--me');
	});

	it('keeps what was read above a More that failed', async () => {
		const screen = await render(
			TravellerPage,
			props({ notes: { loading: false, error: 'The notes did not load.', rows } })
		);
		await expect.element(screen.getByRole('button', { name: /Vega/ })).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
	});

	it('lists their notes by place, quoted, with how long ago, and opens one', async () => {
		const p = props();
		const screen = await render(TravellerPage, p);
		const list = screen.getByRole('region', { name: 'Notes by Aina' });
		await expect
			.element(list.getByText('Notes by Aina', { exact: true }))
			.toHaveClass('sk-eyebrow');
		const vega = list.getByRole('button', { name: /Vega/ });
		await expect.element(vega.getByText('2h')).toHaveClass('sk-row__end');
		await vega.click();
		expect(p.onOpen).toHaveBeenCalledWith('a');
	});

	it('has no Follow ship or Write a letter when they are not flying and share no station', async () => {
		const screen = await render(TravellerPage, props());
		await expect.element(screen.getByText('Follow ship')).not.toBeInTheDocument();
		await expect.element(screen.getByText('Write a letter')).not.toBeInTheDocument();
	});

	it('marks a note at a station with the station mark', async () => {
		const screen = await render(TravellerPage, props());
		const row = screen.getByRole('button', { name: /Rooftop watchers/ });
		expect(row.element().querySelector('.sk-row__mark--station')).not.toBeNull();
		await expect.element(row.getByText('Station beside Altair')).toBeVisible();
	});

	it('reads more, says when there are none, and words a failure', async () => {
		const p = props({ more: true });
		const screen = await render(TravellerPage, p);
		await screen.getByRole('button', { name: 'More notes' }).click();
		expect(p.onMore).toHaveBeenCalled();
		await screen.unmount();

		const none = await render(
			TravellerPage,
			props({ notes: { loading: false, error: null, rows: [] } })
		);
		await expect.element(none.getByText('No notes yet.')).toBeVisible();
		await none.unmount();

		const q = props({ notes: { loading: false, error: 'The notes did not load.', rows: [] } });
		const failed = await render(TravellerPage, q);
		await failed.getByRole('button', { name: 'Try again' }).click();
		expect(q.onRetry).toHaveBeenCalled();
	});

	it('offers Follow ship while they fly, and follows', async () => {
		const onFollow = vi.fn();
		const screen = await render(TravellerPage, props({ onFollow }));
		const follow = screen.getByRole('button', { name: 'Follow ship' });
		await expect.element(follow).toHaveClass('sk-btn--primary');
		await follow.click();
		expect(onFollow).toHaveBeenCalledOnce();
	});

	it('has no Follow ship while they are not flying', async () => {
		const screen = await render(TravellerPage, props());
		await expect
			.element(screen.getByRole('button', { name: 'Follow ship' }))
			.not.toBeInTheDocument();
	});

	it('offers Write a letter, quietly, when you share a station with them', async () => {
		const onWriteLetter = vi.fn();
		const screen = await render(TravellerPage, props({ onWriteLetter, onFollow: vi.fn() }));
		const write = screen.getByRole('button', { name: 'Write a letter' });
		await expect.element(write).toHaveClass('sk-btn--ghost');
		await write.click();
		expect(onWriteLetter).toHaveBeenCalledOnce();
	});
});
