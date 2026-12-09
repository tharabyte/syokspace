import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import HandOverPanel from './HandOverPanel.svelte';

const members = [
	{ id: 'siti', name: 'Siti', handle: 'siti', hue: 270 },
	{ id: 'mei', name: 'Mei', handle: 'mei', hue: 140 }
];

describe('HandOverPanel (6.6)', () => {
	it('names the station, says who is listed, and picks a member', async () => {
		const onPick = vi.fn();
		const onBack = vi.fn();
		const screen = await render(HandOverPanel, {
			station: 'Rooftop watchers',
			members,
			onBack,
			onPick
		});
		await expect
			.element(screen.getByRole('region', { name: 'Hand over Rooftop watchers' }))
			.toBeVisible();
		await expect.element(screen.getByText('Rooftop watchers')).toHaveClass('sk-eyebrow');
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Hand over' }))
			.toBeVisible();
		await expect
			.element(screen.getByText('Pick a member to keep it. People still invited are not listed.'))
			.toBeVisible();
		await expect.element(screen.getByRole('searchbox', { name: 'Search members' })).toBeVisible();
		const group = screen.getByRole('group', { name: 'Members' });
		await group.getByRole('button', { name: /Mei/ }).click();
		expect(onPick).toHaveBeenCalledWith('mei');
		await screen.getByRole('button', { name: 'Back' }).click();
		expect(onBack).toHaveBeenCalledOnce();
	});

	it('says so when the search finds nobody', async () => {
		const screen = await render(HandOverPanel, {
			station: 'Rooftop watchers',
			members: [],
			query: 'zz',
			onBack: vi.fn(),
			onPick: vi.fn()
		});
		await expect.element(screen.getByText('Nobody by that name.')).toBeVisible();
	});
});
