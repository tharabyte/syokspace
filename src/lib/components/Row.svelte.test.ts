import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Row from './Row.svelte';

describe('Row', () => {
	it('opens what it names, with its mark, line and end', async () => {
		const onclick = vi.fn();
		const screen = await render(Row, {
			mark: 'star',
			icon: 'place',
			title: 'Your note on Polaris',
			sub: '“Always exactly where you left it.”',
			end: '1w',
			onclick
		});
		const row = screen.getByRole('button', { name: /Your note on Polaris/ });
		await expect.element(row).toHaveClass('sk-row');
		await expect.element(row).not.toHaveAttribute('aria-pressed');
		expect(row.element().querySelector('.sk-row__mark--star')).not.toBeNull();
		await expect.element(screen.getByText('1w')).toHaveClass('sk-row__end');
		await row.click();
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('is pressed and ticked when picked', async () => {
		const screen = await render(Row, {
			mark: 'link',
			icon: 'link',
			title: "Aina's note on Vega",
			selected: true,
			onclick: () => {}
		});
		const row = screen.getByRole('button', { name: "Aina's note on Vega" });
		await expect.element(row).toHaveAttribute('aria-pressed', 'true');
		await expect.element(row).toHaveClass('sk-row--active');
		expect(row.element().querySelectorAll('svg')).toHaveLength(2);
	});
});
