import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import DeleteAccountDialog from './DeleteAccountDialog.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	step: 1 as const,
	handle: 'rin',
	typed: '',
	matches: false,
	busy: false,
	error: null,
	onContinue: vi.fn(),
	onConfirm: vi.fn(),
	onCancel: vi.fn(),
	...over
});

describe('DeleteAccountDialog', () => {
	it('step 1 says what goes and what stays, and goes on or keeps the account', async () => {
		const p = props();
		const screen = await render(DeleteAccountDialog, p);
		const dialog = screen.getByRole('dialog', { name: 'Delete your account?' });
		await expect.element(dialog.getByText('Step 1 of 2')).toBeVisible();
		await expect.element(dialog.getByText('This cannot be undone.')).toBeVisible();
		await expect
			.element(dialog.getByRole('list', { name: 'What goes' }))
			.toHaveClass('sk-bullets--danger');
		await expect
			.element(dialog.getByRole('list', { name: 'Stations and letters' }))
			.not.toHaveClass('sk-bullets--danger');
		await dialog.getByRole('button', { name: 'Continue' }).click();
		expect(p.onContinue).toHaveBeenCalledOnce();
		await dialog.getByRole('button', { name: 'Keep my account' }).click();
		expect(p.onCancel).toHaveBeenCalledOnce();
	});

	it('step 2 asks for your handle, and Delete waits for it', async () => {
		const p = props({ step: 2 });
		const screen = await render(DeleteAccountDialog, p);
		const dialog = screen.getByRole('dialog', { name: 'Type your handle to delete' });
		await expect.element(dialog.getByText('Step 2 of 2')).toBeVisible();
		await expect.element(dialog.getByText('Type @rin to go on.')).toBeVisible();
		const del = dialog.getByRole('button', { name: 'Delete my account' });
		await expect.element(del).toHaveAttribute('aria-disabled', 'true');
		// Enter in the field asks nothing while the handle is not yours
		await dialog.getByRole('textbox', { name: 'Your handle' }).click();
		await userEvent.keyboard('{Enter}');
		expect(p.onConfirm).not.toHaveBeenCalled();
		await dialog.getByRole('textbox', { name: 'Your handle' }).fill('@rin');
		await expect.element(dialog.getByRole('textbox', { name: 'Your handle' })).toHaveValue('@rin');
	});

	it('deletes once your handle matches, and says what went wrong', async () => {
		const p = props({
			step: 2,
			typed: '@rin',
			matches: true,
			error: 'Your account was not deleted. Try again.'
		});
		const screen = await render(DeleteAccountDialog, p);
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('Your account was not deleted. Try again.');
		await screen.getByRole('button', { name: 'Delete my account' }).click();
		expect(p.onConfirm).toHaveBeenCalledOnce();
	});

	it('keeps the account on Escape', async () => {
		const p = props();
		const screen = await render(DeleteAccountDialog, p);
		await expect.element(screen.getByRole('dialog')).toBeVisible();
		await userEvent.keyboard('{Escape}');
		expect(p.onCancel).toHaveBeenCalledOnce();
	});

	it('finishes a delete cut short: no steps, no handle, Finish deleting or Sign out', async () => {
		const onSignOut = vi.fn();
		const p = props({ step: 2, finish: true, handle: '', matches: true, onSignOut });
		const screen = await render(DeleteAccountDialog, p);
		const dialog = screen.getByRole('dialog', { name: 'Finish deleting your account' });
		await expect
			.element(
				dialog.getByText(
					'Deleting your account stopped part way. Finish to delete what is left and sign out.'
				)
			)
			.toBeVisible();
		await expect.element(dialog.getByText(/Step/)).not.toBeInTheDocument();
		await expect.element(dialog.getByRole('textbox')).not.toBeInTheDocument();
		await dialog.getByRole('button', { name: 'Finish deleting' }).click();
		expect(p.onConfirm).toHaveBeenCalledOnce();
		await dialog.getByRole('button', { name: 'Sign out' }).click();
		expect(onSignOut).toHaveBeenCalledOnce();
	});
});
