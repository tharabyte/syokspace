import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Panel from './Panel.svelte';

const head = createRawSnippet(() => ({ render: () => `<h2 class="sk-name">Rin</h2>` }));
const body = createRawSnippet(() => ({ render: () => `<button type="button">Sign out</button>` }));

describe('Panel', () => {
	it('is a named region with its head and body', async () => {
		const screen = await render(Panel, { label: 'You', onClose: () => {}, head, children: body });
		const panel = screen.getByRole('region', { name: 'You' });
		await expect.element(panel).toHaveClass('sk-panel');
		await expect.element(screen.getByRole('heading', { name: 'Rin' })).toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Sign out' })).toBeVisible();
	});

	it('takes focus when it opens and closes on Close and Escape', async () => {
		const onClose = vi.fn();
		const screen = await render(Panel, { label: 'You', onClose, head, children: body });
		await expect.element(screen.getByRole('region', { name: 'You' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		expect(onClose).toHaveBeenCalledTimes(1);
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(onClose).toHaveBeenCalledTimes(2);
	});

	it('is reached in order with Tab: close, then the body', async () => {
		const screen = await render(Panel, { label: 'You', onClose: () => {}, head, children: body });
		await userEvent.tab();
		await expect.element(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
		await userEvent.tab();
		await expect.element(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
	});
});
