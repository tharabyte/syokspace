import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Dialog from './Dialog.svelte';
import '#lib/styles/app.css';

const inside = createRawSnippet(() => ({ render: () => `<button type="button">Inside</button>` }));

describe('Dialog', () => {
	it('is a modal dialog named by its heading, over a blurred scrim with the brand', async () => {
		const screen = await render(Dialog, { title: 'Sign in to leave notes', children: inside });
		const dialog = screen.getByRole('dialog', { name: 'Sign in to leave notes' });
		await expect.element(dialog).toHaveClass('sk-dialog');
		await expect.element(dialog).toHaveAttribute('aria-modal', 'true');
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Sign in to leave notes' }))
			.toHaveClass('sk-h2');
		expect(document.querySelector('.sk-scrim.sk-scrim--blur')).not.toBeNull();
		expect(document.querySelector('.sk-top .sk-brand')).not.toBeNull();
	});

	it('takes focus and keeps it inside', async () => {
		const screen = await render(Dialog, { title: 'Check your email', children: inside });
		const close = screen.getByRole('button', { name: 'Close' });
		await expect.element(close).toHaveFocus();
		await userEvent.tab();
		await expect.element(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
		await userEvent.tab();
		await expect.element(close).toHaveFocus();
	});

	it('closes on the close button', async () => {
		const onClose = vi.fn();
		const screen = await render(Dialog, { title: 'Check your email', onClose, children: inside });
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(onClose).toHaveBeenCalledOnce();
	});

	it('closes on Escape', async () => {
		const onClose = vi.fn();
		const screen = await render(Dialog, { title: 'Check your email', onClose, children: inside });
		await expect.element(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		expect(onClose).toHaveBeenCalledOnce();
	});

	it('has no way out when it is not closable', async () => {
		const onClose = vi.fn();
		const screen = await render(Dialog, {
			title: 'Who is flying?',
			closable: false,
			onClose,
			children: inside
		});
		await expect.element(screen.getByRole('button', { name: 'Close' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		expect(onClose).not.toHaveBeenCalled();
		await expect.element(screen.getByRole('dialog', { name: 'Who is flying?' })).toBeVisible();
	});

	it('heads with a step over the title, and closes on Escape with no close mark', async () => {
		const onClose = vi.fn();
		const screen = await render(Dialog, {
			title: 'Delete your account?',
			eyebrow: 'Step 1 of 2',
			closeMark: false,
			onClose,
			children: inside
		});
		await expect.element(screen.getByText('Step 1 of 2')).toHaveClass('sk-eyebrow');
		await expect
			.element(screen.getByRole('dialog', { name: 'Delete your account?' }))
			.toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Close' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		expect(onClose).toHaveBeenCalledOnce();
	});
});
