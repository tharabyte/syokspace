import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Toggle from './Toggle.svelte';

describe('Toggle', () => {
	it('is a switch named by its label, with its line under it', async () => {
		const screen = await render(Toggle, {
			label: 'Music',
			hint: 'Calm tracks while you fly',
			on: false,
			onChange: vi.fn()
		});
		const toggle = screen.getByRole('switch', { name: 'Music' });
		await expect.element(toggle).toHaveAttribute('aria-checked', 'false');
		await expect.element(toggle).toHaveClass('sk-toggle');
		await expect.element(toggle).not.toHaveClass('sk-toggle--on');
		await expect.element(screen.getByText('Calm tracks while you fly')).toHaveClass('sk-quiet');
	});

	it('shows on, and asks for the other state when tapped', async () => {
		const onChange = vi.fn();
		const screen = await render(Toggle, { label: 'Music', on: true, onChange });
		const toggle = screen.getByRole('switch', { name: 'Music' });
		await expect.element(toggle).toHaveAttribute('aria-checked', 'true');
		await expect.element(toggle).toHaveClass('sk-toggle--on');
		await toggle.click();
		expect(onChange).toHaveBeenCalledWith(false);
	});
});
