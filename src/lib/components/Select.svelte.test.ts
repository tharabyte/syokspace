import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Select from './Select.svelte';

const options = [
	{ id: 'mei', title: 'Mei', sub: '@mei', person: { name: 'Mei', hue: 150 } },
	{ id: 'siti', title: 'Siti', sub: '@siti', person: { name: 'Siti', hue: 270 } },
	{ id: 'daniel', title: 'Daniel', sub: '@daniel', person: { name: 'Daniel', hue: 330 } }
];

const props = (over: Record<string, unknown> = {}) => ({
	label: 'To',
	placeholder: 'Pick someone',
	searchLabel: 'Search people',
	empty: 'Nobody by that name.',
	options,
	value: null,
	onPick: vi.fn(),
	...over
});

describe('Select', () => {
	it('is a button named by its label, showing the chosen option or the placeholder', async () => {
		const screen = await render(Select, props({ value: 'siti' }));
		const button = screen.getByRole('button', { name: /^To/ });
		await expect.element(button).toHaveClass('sk-select__button');
		await expect.element(button).toHaveAttribute('aria-expanded', 'false');
		await expect.element(button).toHaveAccessibleName('To Siti @siti');
		await expect.element(screen.getByText('@siti')).toHaveClass('sk-quiet');
	});

	it('opens a searchable list; the search narrows it, and a pick closes it', async () => {
		const onPick = vi.fn();
		const screen = await render(Select, props({ onPick }));
		await screen.getByRole('button', { name: /^To/ }).click();
		const search = screen.getByRole('combobox', { name: 'Search people' });
		await expect.element(search).toHaveFocus();
		await expect.element(screen.getByRole('option')).toHaveLength(3);
		await userEvent.keyboard('da');
		await expect.element(screen.getByRole('option')).toHaveLength(1);
		await screen.getByRole('option', { name: /Daniel/ }).click();
		expect(onPick).toHaveBeenCalledWith('daniel');
		await expect.element(screen.getByRole('listbox')).not.toBeInTheDocument();
	});

	it('moves with the arrow keys, picks with Enter, closes on Escape', async () => {
		const onPick = vi.fn();
		const screen = await render(Select, props({ onPick }));
		const button = screen.getByRole('button', { name: /^To/ });
		await button.click();
		await userEvent.keyboard('{ArrowDown}{Enter}');
		expect(onPick).toHaveBeenCalledWith('siti');
		await button.click();
		await userEvent.keyboard('{Escape}');
		await expect.element(screen.getByRole('listbox')).not.toBeInTheDocument();
		await expect.element(button).toHaveFocus();
	});

	it('says when nothing matches', async () => {
		const screen = await render(Select, props());
		await screen.getByRole('button', { name: /^To/ }).click();
		await userEvent.keyboard('zz');
		await expect.element(screen.getByText('Nobody by that name.')).toHaveClass('sk-select__none');
	});

	it('hands the search words out and filters nothing when it searches elsewhere', async () => {
		const onQuery = vi.fn();
		const screen = await render(Select, props({ onQuery, options: options.slice(0, 1) }));
		await screen.getByRole('button', { name: /^To/ }).click();
		await userEvent.keyboard('zz');
		expect(onQuery).toHaveBeenLastCalledWith('zz');
		await expect.element(screen.getByRole('option')).toHaveLength(1);
	});
});
