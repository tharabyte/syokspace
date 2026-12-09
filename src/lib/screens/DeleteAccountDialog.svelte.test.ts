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
			.element(dialog.getByRole('list', { name: 'What stays' }))
			.not.toHaveClass('sk-bullets--danger');
		expect(document.querySelectorAll('.sk-dialog li')).toHaveLength(7);
		expect(document.querySelector('.sk-reason')).toBeNull();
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

describe('DeleteAccountDialog with stations to hand over first (9.5)', () => {
	const handOver = [
		{ id: 'roof', name: 'Rooftop watchers', sub: 'Beside Vega' },
		{ id: 'night', name: 'Night shift', sub: 'Beside Deneb' }
	];
	const closes = [{ id: 'diary', name: 'Sky diary', sub: 'Beside Sheliak · only you are in it' }];

	it('lists them to hand over, and those that close, in the middle that scrolls', async () => {
		const onHandOver = vi.fn();
		const screen = await render(DeleteAccountDialog, props({ handOver, closes, onHandOver }));
		const dialog = screen.getByRole('dialog', { name: 'Delete your account?' });
		const body = document.querySelector('.sk-dialog__body')!;
		expect([...body.querySelectorAll('.sk-field__label')].map((l) => l.textContent)).toEqual([
			'Hand over first',
			'Closes',
			'What goes',
			'What stays'
		]);
		await expect
			.element(
				dialog.getByText('Others are in these stations. Give each one to a member, then come back.')
			)
			.toBeVisible();
		await dialog.getByRole('button', { name: /Night shift/ }).click();
		expect(onHandOver).toHaveBeenCalledWith('night');
		// a station that closes is said, not opened
		expect(dialog.getByRole('button', { name: /Sky diary/ }).elements()).toHaveLength(0);
		await expect.element(dialog.getByText('Beside Sheliak · only you are in it')).toBeVisible();
		const goes = dialog.getByRole('list', { name: 'What goes' }).element();
		expect(goes.lastElementChild?.textContent?.trim()).toBe('Your place in stations');
		expect(dialog.getByRole('list', { name: 'What stays' }).element().children).toHaveLength(2);
	});

	it('keeps Continue shut, saying why, until they are handed over', async () => {
		const p = props({ handOver, closes });
		const screen = await render(DeleteAccountDialog, p);
		const go = screen.getByRole('button', { name: 'Continue' });
		await expect.element(go).toHaveAttribute('aria-disabled', 'true');
		await expect
			.element(go)
			.toHaveAccessibleDescription('Continue opens once both stations are handed over.');
		(go.element() as HTMLElement).click();
		expect(p.onContinue).not.toHaveBeenCalled();
		const one = await render(DeleteAccountDialog, props({ handOver: handOver.slice(0, 1) }));
		await expect
			.element(one.getByText('Continue opens once Rooftop watchers is handed over.'))
			.toHaveClass('sk-reason');
	});

	it('waits on Continue while it reads which stations others are in', async () => {
		const p = props({ checking: true });
		const screen = await render(DeleteAccountDialog, p);
		const go = screen.getByRole('button', { name: 'Continue' });
		await expect.element(go).toHaveAttribute('aria-busy', 'true');
		(go.element() as HTMLElement).click();
		expect(p.onContinue).not.toHaveBeenCalled();
	});
});
