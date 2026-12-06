import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Composer from './Composer.svelte';

describe('Composer', () => {
	it('is a named text area with its rule and what is left', async () => {
		const screen = await render(Composer, {
			label: 'Your note',
			hint: 'One photo, up to 10 MB',
			count: '186 left'
		});
		const area = screen.getByRole('textbox', { name: 'Your note' });
		await expect.element(area).toHaveClass('sk-composer__area');
		await userEvent.type(area, 'First clear night');
		await expect.element(area).toHaveValue('First clear night');
		await expect.element(screen.getByText('One photo, up to 10 MB')).toBeVisible();
		await expect.element(screen.getByText('186 left')).not.toHaveClass('sk-composer__count--near');
	});

	it('turns the count gold near the limit', async () => {
		const screen = await render(Composer, {
			label: 'Your note',
			hint: '',
			count: '12 left',
			near: true
		});
		await expect.element(screen.getByText('12 left')).toHaveClass('sk-composer__count--near');
	});
});
