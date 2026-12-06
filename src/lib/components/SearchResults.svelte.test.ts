import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SearchResults from './SearchResults.svelte';

const groups = [
	{
		label: 'Places',
		options: [
			{
				id: 'place:gal:m31',
				title: 'Andromeda Galaxy',
				sub: 'Galaxy · 2.5 million ly',
				end: '31 notes',
				icon: 'place' as const
			},
			{
				id: 'place:star:80763',
				title: 'Antares',
				sub: 'Star in Scorpius · 550 ly',
				icon: 'place' as const
			}
		]
	},
	{
		label: 'People',
		options: [{ id: 'person:anan', title: 'Anan', sub: '@anan', person: { name: 'Anan', hue: 20 } }]
	}
];

const props = (over: Record<string, unknown> = {}) => ({
	id: 'found',
	label: 'Search results',
	groups,
	activeId: 'found-place:gal:m31',
	onPick: vi.fn(),
	...over
});

describe('SearchResults', () => {
	it('is a named listbox floating under the field, in groups', async () => {
		const screen = await render(SearchResults, props());
		const list = screen.getByRole('listbox', { name: 'Search results' });
		await expect.element(list).toHaveAttribute('id', 'found');
		expect(screen.container.querySelector('.sk-results')?.classList).toContain('sk-results--float');
		await expect.element(screen.getByRole('group', { name: 'Places' })).toBeVisible();
		await expect.element(screen.getByRole('group', { name: 'People' })).toBeVisible();
		expect(screen.getByRole('option').all()).toHaveLength(3);
	});

	it('marks the active option, with ids the field can point at', async () => {
		const screen = await render(SearchResults, props());
		const first = screen.getByRole('option', { name: /Andromeda Galaxy/ });
		await expect.element(first).toHaveAttribute('id', 'found-place:gal:m31');
		await expect.element(first).toHaveAttribute('aria-selected', 'true');
		await expect.element(first).toHaveClass('sk-row--active');
		await expect
			.element(screen.getByRole('option', { name: /Antares/ }))
			.toHaveAttribute('aria-selected', 'false');
	});

	it('shows a place with its line and notes, and a person in their colour with their handle', async () => {
		const screen = await render(SearchResults, props());
		await expect.element(screen.getByText('Galaxy · 2.5 million ly')).toHaveClass('sk-row__sub');
		await expect.element(screen.getByText('31 notes')).toHaveClass('sk-row__end');
		const anan = screen.getByRole('option', { name: /Anan/ });
		await expect.element(anan.getByText('@anan')).toBeVisible();
		await expect.element(anan.getByText('A', { exact: true })).toHaveClass('sk-avatar');
	});

	it('picks an option on click', async () => {
		const p = props();
		const screen = await render(SearchResults, p);
		await screen.getByRole('option', { name: /Antares/ }).click();
		expect(p.onPick).toHaveBeenCalledWith('place:star:80763');
	});

	it('says what it found in a status beside the list, never counting people', async () => {
		const screen = await render(
			SearchResults,
			props({ status: '2 places, and people by that name' })
		);
		const status = screen.getByRole('status');
		await expect.element(status).toHaveTextContent('2 places, and people by that name');
		expect(screen.getByRole('listbox').element().contains(status.element())).toBe(false);
	});

	it('says when nothing is there', async () => {
		const screen = await render(
			SearchResults,
			props({ groups: [], empty: 'Nothing by that name.' })
		);
		await expect.element(screen.getByRole('status')).toHaveTextContent('Nothing by that name.');
		await expect.element(screen.getByText('Nothing by that name.')).toBeVisible();
		await expect.element(screen.getByRole('option')).not.toBeInTheDocument();
	});

	it('lies flat inside a sheet on phone', async () => {
		const screen = await render(SearchResults, props({ float: false }));
		const results = screen.container.querySelector('.sk-results')!;
		expect(results.classList).toContain('sk-results--flat');
		expect(results.classList).not.toContain('sk-results--float');
	});
});
