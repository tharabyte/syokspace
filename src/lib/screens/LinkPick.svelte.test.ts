import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LinkPick from './LinkPick.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	placeName: 'Deneb',
	groups: [
		{
			label: 'Picked up',
			rows: [
				{ id: 'note:a', title: "Aina's note on Vega", mark: 'link' as const, icon: 'link' as const }
			]
		},
		{
			label: 'Places you passed',
			rows: [
				{
					id: 'place:star:91262',
					title: 'Vega',
					sub: 'Star in Lyra',
					mark: 'star' as const,
					icon: 'place' as const
				}
			]
		},
		{ label: 'Places', rows: [] },
		{ label: 'Your notes', rows: [] }
	],
	selected: 'note:a',
	onBack: vi.fn(),
	onChoose: vi.fn(),
	onDone: vi.fn(),
	onNone: vi.fn(),
	...over
});

describe('LinkPick', () => {
	it('lists the groups that have something, the chosen one ticked', async () => {
		const p = props();
		const screen = await render(LinkPick, p);
		await expect
			.element(screen.getByRole('region', { name: 'Link this note to' }))
			.toHaveClass('sk-panel--full');
		await expect.element(screen.getByText('On Deneb')).toHaveClass('sk-eyebrow--gold');
		await expect.element(screen.getByRole('group', { name: 'Picked up' })).toBeVisible();
		await expect.element(screen.getByRole('group', { name: 'Places' })).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole('button', { name: "Aina's note on Vega" }))
			.toHaveAttribute('aria-pressed', 'true');
		await screen.getByRole('button', { name: /Vega Star in Lyra/ }).click();
		expect(p.onChoose).toHaveBeenCalledWith('place:star:91262');
	});

	it('is done, or links to nothing, or goes back', async () => {
		const p = props();
		const screen = await render(LinkPick, p);
		await screen.getByRole('button', { name: 'Done' }).click();
		await screen.getByRole('button', { name: 'No link' }).click();
		await screen.getByRole('button', { name: 'Back' }).click();
		expect([p.onDone, p.onNone, p.onBack].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
	});
});
