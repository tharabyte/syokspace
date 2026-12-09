import { describe, expect, it, vi } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import ConfirmDialog from './ConfirmDialog.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	title: 'Leave Rooftop watchers?',
	body: 'You will not see its board any more. Your notes stay on it.',
	confirm: 'Leave',
	cancel: 'Stay',
	onConfirm: vi.fn(),
	onCancel: vi.fn(),
	...over
});

describe('ConfirmDialog', () => {
	it('asks first, with the thing that cannot be undone in danger', async () => {
		const p = props();
		const screen = await render(ConfirmDialog, p);
		await expect
			.element(screen.getByRole('dialog', { name: 'Leave Rooftop watchers?' }))
			.toBeVisible();
		await expect
			.element(screen.getByText('You will not see its board any more. Your notes stay on it.'))
			.toBeVisible();
		const leave = screen.getByRole('button', { name: 'Leave' });
		await expect.element(leave).toHaveClass('sk-btn--danger');
		await leave.click();
		expect(p.onConfirm).toHaveBeenCalledOnce();
		await screen.getByRole('button', { name: 'Stay' }).click();
		expect(p.onCancel).toHaveBeenCalledOnce();
	});

	it('waits while busy, and says why it did not go', async () => {
		const p = props({ busy: true, error: 'You are offline. Check your connection and try again.' });
		const screen = await render(ConfirmDialog, p);
		const leave = screen.getByRole('button', { name: 'Leave' });
		await expect.element(leave).toHaveAttribute('aria-busy', 'true');
		(leave.element() as HTMLElement).click();
		expect(p.onConfirm).not.toHaveBeenCalled();
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('You are offline. Check your connection and try again.');
	});
});

describe('ConfirmDialog, other shapes', () => {
	it('can carry an eyebrow, a primary action and no close mark (6.7)', async () => {
		const screen = await render(
			ConfirmDialog,
			props({
				eyebrow: 'Hand over',
				title: 'Give Rooftop watchers to Siti?',
				body: 'Siti will keep this station. You stay a member.',
				confirm: 'Hand over',
				cancel: 'Cancel',
				variant: 'primary',
				closeMark: false
			})
		);
		await expect
			.element(screen.getByText('Hand over', { exact: true }).first())
			.toHaveClass('sk-eyebrow');
		await expect
			.element(screen.getByRole('button', { name: 'Hand over' }))
			.toHaveClass('sk-btn--primary');
		expect(screen.getByRole('button', { name: 'Close' }).elements()).toHaveLength(0);
	});

	it('shows what it will look like under the words (3.13)', async () => {
		const preview = createRawSnippet(() => ({
			render: () => '<article class="sk-note" aria-label="How it will show"></article>'
		}));
		const screen = await render(ConfirmDialog, props({ children: preview }));
		const dialog = screen.getByRole('dialog').element();
		const kids = [...dialog.children];
		const words = kids.findIndex((k) => k.classList.contains('sk-muted'));
		const shown = kids.findIndex((k) => k.getAttribute('aria-label') === 'How it will show');
		expect(shown).toBe(words + 1);
	});
});
