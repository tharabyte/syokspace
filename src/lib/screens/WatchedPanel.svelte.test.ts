import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import WatchedPanel from './WatchedPanel.svelte';

const rows = [
	{ id: 'w1', title: 'Vega', sub: 'Star in Lyra', station: false },
	{ id: 'w3', title: 'Rooftop watchers', sub: 'Station beside Vega', station: true }
];

const props = (over: Record<string, unknown> = {}) => ({
	loading: false,
	error: null,
	none: false,
	rows,
	query: '',
	onStop: vi.fn(),
	onRetry: vi.fn(),
	onBack: vi.fn(),
	...over
});

describe('WatchedPanel', () => {
	it('lists the places you watch with Stop watching on each, and a search', async () => {
		const p = props();
		const screen = await render(WatchedPanel, p);
		const panel = screen.getByRole('region', { name: 'Watched places' });
		await expect
			.element(panel.getByText('You hear about new notes at these places in You, Updates.'))
			.toBeVisible();
		await expect
			.element(panel.getByRole('searchbox', { name: 'Search places you watch' }))
			.toBeVisible();
		await expect.element(panel.getByText('Station beside Vega')).toBeVisible();
		const station = panel.element().querySelectorAll('.sk-row__mark')[1];
		expect(station.classList.contains('sk-row__mark--station')).toBe(true);
		await panel.getByRole('button', { name: 'Stop watching Rooftop watchers' }).click();
		expect(p.onStop).toHaveBeenCalledWith('w3');
		await panel.getByRole('button', { name: 'Back' }).click();
		expect(p.onBack).toHaveBeenCalledOnce();
	});

	it('says when you watch nothing, with no search', async () => {
		const screen = await render(WatchedPanel, props({ none: true, rows: [] }));
		await expect.element(screen.getByText('You are not watching any places.')).toBeVisible();
		await expect
			.element(screen.getByText('Press the bell on a place to hear when someone writes there.'))
			.toBeVisible();
		await expect.element(screen.getByRole('searchbox')).not.toBeInTheDocument();
	});

	it('says when nothing matches the search', async () => {
		const screen = await render(WatchedPanel, props({ rows: [], query: 'pol' }));
		await expect.element(screen.getByText('Nothing found for pol.')).toBeVisible();
	});

	it('says when they did not load, with Try again', async () => {
		const p = props({ rows: [], error: 'Your watched places did not load.' });
		const screen = await render(WatchedPanel, p);
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('Your watched places did not load.');
		await screen.getByRole('button', { name: 'Try again' }).click();
		expect(p.onRetry).toHaveBeenCalledOnce();
	});
});
