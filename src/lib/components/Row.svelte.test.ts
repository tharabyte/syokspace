import { createRawSnippet } from 'svelte';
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

	it('marks a station or a letter in their colours', async () => {
		const screen = await render(Row, {
			mark: 'station',
			icon: 'station',
			title: 'Night shift',
			sub: 'Beside Deneb',
			role: 'Keeps it',
			onclick: () => {}
		});
		const row = screen.getByRole('button', { name: /Night shift/ });
		expect(row.element().querySelector('.sk-row__mark--station')).not.toBeNull();
		await expect.element(screen.getByText('Keeps it')).toHaveClass('sk-role');
	});

	it('leads with a person in place of a mark', async () => {
		const screen = await render(Row, {
			person: { name: 'Kairi', hue: 90 },
			title: 'Kairi',
			sub: '@kairi',
			end: 'Invited',
			onclick: () => {}
		});
		const row = screen.getByRole('button', { name: /Kairi/ });
		expect(row.element().querySelector('.sk-avatar')).not.toBeNull();
		expect(row.element().querySelector('.sk-row__mark')).toBeNull();
	});

	it('is a plain row, not a button, when it opens nothing, with an action at its end', async () => {
		const onEdit = vi.fn();
		const action = createRawSnippet(() => ({
			render: () => '<button type="button">Edit</button>',
			setup: (node: Element) => {
				node.addEventListener('click', onEdit);
			}
		}));
		const screen = await render(Row, {
			person: { name: 'Rin', hue: 40 },
			title: 'Rin',
			sub: '@rin',
			action
		});
		const row = screen.container.querySelector('.sk-row')!;
		expect(row.tagName).toBe('DIV');
		await expect.element(screen.getByText('@rin')).toHaveClass('sk-row__sub');
		await screen.getByRole('button', { name: 'Edit' }).click();
		expect(onEdit).toHaveBeenCalledOnce();
		expect(row.querySelector('.sk-row__end button')).not.toBeNull();
	});
});
