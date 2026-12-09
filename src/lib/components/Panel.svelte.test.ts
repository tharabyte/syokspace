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

	it('holds still while locked: Close and Back are off and Escape does nothing', async () => {
		const onClose = vi.fn();
		const onBack = vi.fn();
		const screen = await render(Panel, {
			label: 'Write a note',
			locked: true,
			onClose,
			onBack,
			head,
			children: body
		});
		await expect.element(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
		await expect.element(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
		await userEvent.keyboard('{Escape}');
		expect([onClose, onBack].map((f) => f.mock.calls.length)).toEqual([0, 0]);
	});

	it('is reached in order with Tab: close, then the body', async () => {
		const screen = await render(Panel, { label: 'You', onClose: () => {}, head, children: body });
		await userEvent.tab();
		await expect.element(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
		await userEvent.tab();
		await expect.element(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
	});

	it('sizes as the design system draws it, with a foot', async () => {
		const foot = createRawSnippet(() => ({ render: () => `<button type="button">Post</button>` }));
		const screen = await render(Panel, {
			label: 'Write a note',
			size: 'full',
			onClose: () => {},
			head,
			children: body,
			foot
		});
		const panel = screen.getByRole('region', { name: 'Write a note' });
		await expect.element(panel).toHaveClass('sk-panel--full');
		expect(document.querySelector('.sk-panel__foot')?.textContent).toBe('Post');
	});

	it('goes back instead of closing when it is a step inside another panel', async () => {
		const onBack = vi.fn();
		const screen = await render(Panel, { label: 'A note on Vega', onBack, head, children: body });
		await expect.element(screen.getByRole('button', { name: 'Close' })).not.toBeInTheDocument();
		await userEvent.keyboard('{Escape}');
		await screen.getByRole('button', { name: 'Back' }).click();
		expect(onBack).toHaveBeenCalledTimes(2);
	});

	it('can be a bare sheet that leaves focus where it is', async () => {
		const field = document.createElement('input');
		document.body.append(field);
		field.focus();
		const screen = await render(Panel, {
			label: 'Search results',
			takeFocus: false,
			children: body
		});
		await expect.element(screen.getByRole('region', { name: 'Search results' })).toBeVisible();
		expect(document.activeElement).toBe(field);
		expect(document.querySelector('.sk-panel__head')).toBeNull();
		field.remove();
	});

	it('says nobody can reply in its foot, with a lock', async () => {
		const screen = await render(Panel, {
			label: 'Note on Vega',
			onBack: () => {},
			head,
			children: body,
			closed: 'Replies are closed.'
		});
		const line = screen.getByText('Replies are closed.');
		await expect.element(line).toHaveClass('sk-panel__closed');
		expect(line.element().parentElement?.classList).toContain('sk-panel__foot');
		expect(line.element().querySelector('svg')).not.toBeNull();
	});
});
