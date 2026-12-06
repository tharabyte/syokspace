import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import WhereCard from './WhereCard.svelte';

describe('WhereCard', () => {
	it('names where you are, with the second line when given', async () => {
		const screen = await render(WhereCard, {
			near: 'Near Vega',
			sub: '25 ly from the Sun · Others flying nearby'
		});
		const card = screen.getByRole('group', { name: 'Where you are' });
		await expect.element(card.getByText('Near Vega')).toBeVisible();
		await expect.element(card.getByText('25 ly from the Sun · Others flying nearby')).toBeVisible();
	});

	it('leaves the second line out when there is none', async () => {
		const screen = await render(WhereCard, { near: 'Near Vega' });
		expect(screen.container.querySelector('.sk-where__sub')).toBeNull();
	});
});
