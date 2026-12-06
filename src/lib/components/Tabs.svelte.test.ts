import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Tabs from './Tabs.svelte';

const items = [
	{ value: 'recent', label: 'Recent' },
	{ value: 'linked', label: 'Linked here' }
];

describe('Tabs', () => {
	it('is a tab list with the chosen tab selected and the only tab stop', async () => {
		const screen = await render(Tabs, {
			label: 'Which notes',
			items,
			value: 'recent',
			panelId: 'p',
			onChange: () => {}
		});
		await expect
			.element(screen.getByRole('tablist', { name: 'Which notes' }))
			.toHaveClass('sk-seg');
		const recent = screen.getByRole('tab', { name: 'Recent' });
		await expect.element(recent).toHaveAttribute('aria-selected', 'true');
		await expect.element(recent).toHaveClass('sk-seg__item--on');
		await expect
			.element(screen.getByRole('tab', { name: 'Linked here' }))
			.toHaveAttribute('tabindex', '-1');
	});

	it('switches on a tap and with the arrow keys', async () => {
		const onChange = vi.fn();
		const screen = await render(Tabs, {
			label: 'Which notes',
			items,
			value: 'recent',
			panelId: 'p',
			onChange
		});
		await screen.getByRole('tab', { name: 'Linked here' }).click();
		expect(onChange).toHaveBeenLastCalledWith('linked');
		(screen.getByRole('tab', { name: 'Recent' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(onChange).toHaveBeenLastCalledWith('linked');
		await userEvent.keyboard('{ArrowLeft}');
		expect(onChange).toHaveBeenLastCalledWith('linked');
	});

	it('goes to the first tab with Home and the last with End', async () => {
		const onChange = vi.fn();
		const three = [...items, { value: 'mine', label: 'Mine' }];
		const screen = await render(Tabs, {
			label: 'Which notes',
			items: three,
			value: 'linked',
			panelId: 'p',
			onChange
		});
		(screen.getByRole('tab', { name: 'Linked here' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{End}');
		expect(onChange).toHaveBeenLastCalledWith('mine');
		await expect.element(screen.getByRole('tab', { name: 'Mine' })).toHaveFocus();
		await userEvent.keyboard('{Home}');
		expect(onChange).toHaveBeenLastCalledWith('recent');
		await expect.element(screen.getByRole('tab', { name: 'Recent' })).toHaveFocus();
	});
});
