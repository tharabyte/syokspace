import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import ProfileDialog from './ProfileDialog.svelte';

describe('ProfileDialog', () => {
	it('asks who is flying, with no way to close it', async () => {
		const screen = await render(ProfileDialog, { name: 'Rin Tan', onSave: () => {} });
		await expect.element(screen.getByRole('dialog', { name: 'Who is flying?' })).toBeVisible();
		await expect
			.element(screen.getByText('This is how others see you next to your notes and your ship.'))
			.toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Close' })).not.toBeInTheDocument();
	});

	it('fills in your name, a handle from it and the first colour', async () => {
		const screen = await render(ProfileDialog, { name: 'Rin Tan', onSave: () => {} });
		const name = screen.getByRole('textbox', { name: 'Name' });
		const handle = screen.getByRole('textbox', { name: 'Handle' });
		await expect.element(name).toHaveValue('Rin Tan');
		await expect.element(name).toHaveAccessibleDescription('Up to 40 characters.');
		await expect.element(handle).toHaveValue('@rin_tan');
		await expect
			.element(handle)
			.toHaveAccessibleDescription('3 to 20 letters, numbers or _. People find you by it.');
		await expect.element(screen.getByRole('radiogroup', { name: 'Your colour' })).toBeVisible();
		await expect
			.element(screen.getByRole('radio', { name: 'Amber' }))
			.toHaveAttribute('aria-checked', 'true');
		await expect
			.element(screen.getByText("Your ship's light and your path take this colour."))
			.toBeVisible();
	});

	it('takes a handle given to it over its own suggestion', async () => {
		const screen = await render(ProfileDialog, { name: '', handle: 'rin', onSave: () => {} });
		await expect.element(screen.getByRole('textbox', { name: 'Handle' })).toHaveValue('@rin');
	});

	it('saves what you chose, cleaned', async () => {
		const onSave = vi.fn();
		const screen = await render(ProfileDialog, { name: 'Rin Tan', onSave });
		await screen.getByRole('textbox', { name: 'Handle' }).fill('@Rin');
		await screen.getByRole('radio', { name: 'Blue' }).click();
		await screen.getByRole('button', { name: 'Start flying' }).click();
		expect(onSave).toHaveBeenCalledWith({ name: 'Rin Tan', handle: 'rin', hue: 220 });
	});

	it('shows a problem only once you have touched the field, as you type', async () => {
		const screen = await render(ProfileDialog, { name: '', handle: '', onSave: () => {} });
		const handle = screen.getByRole('textbox', { name: 'Handle' });
		await expect.element(handle).not.toHaveAttribute('aria-invalid');
		await handle.click();
		await userEvent.keyboard('ab');
		await expect.element(handle).toHaveAttribute('aria-invalid', 'true');
		await expect
			.element(handle)
			.toHaveAccessibleDescription('That handle is 2 characters. Handles need at least 3.');
		await userEvent.keyboard('c');
		await expect.element(handle).not.toHaveAttribute('aria-invalid');
		await expect
			.element(screen.getByRole('textbox', { name: 'Name' }))
			.not.toHaveAttribute('aria-invalid');
	});

	it('shows every problem when you try to save, and saves nothing', async () => {
		const onSave = vi.fn();
		const screen = await render(ProfileDialog, { name: '', handle: '', onSave });
		await screen.getByRole('button', { name: 'Start flying' }).click();
		expect(onSave).not.toHaveBeenCalled();
		await expect
			.element(screen.getByRole('textbox', { name: 'Name' }))
			.toHaveAccessibleDescription('Your name is empty. Write the name others will see.');
		await expect
			.element(screen.getByRole('textbox', { name: 'Handle' }))
			.toHaveAccessibleDescription('That handle is 0 characters. Handles need at least 3.');
	});

	it('says a taken handle on the handle field, until it changes', async () => {
		const screen = await render(ProfileDialog, { name: 'Rin', taken: 'rin', onSave: () => {} });
		const handle = screen.getByRole('textbox', { name: 'Handle' });
		await expect.element(handle).toHaveAttribute('aria-invalid', 'true');
		await expect.element(handle).toHaveAccessibleDescription('@rin is taken. Try another.');
		await handle.fill('@rin_2');
		await expect.element(handle).not.toHaveAttribute('aria-invalid');
	});

	it('is busy while saving and does not save twice', async () => {
		const onSave = vi.fn();
		const screen = await render(ProfileDialog, { name: 'Rin', saving: true, onSave });
		const button = screen.getByRole('button', { name: 'Saving' });
		await expect.element(button).toHaveAttribute('aria-busy', 'true');
		await expect.element(button).toHaveAttribute('aria-disabled', 'true');
		(button.element() as HTMLElement).click();
		expect(onSave).not.toHaveBeenCalled();
	});

	it('shows a save that failed for another reason', async () => {
		const screen = await render(ProfileDialog, {
			name: 'Rin',
			error: 'You are offline. Check your connection and try again.',
			onSave: () => {}
		});
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('You are offline. Check your connection and try again.');
	});

	it('edits your profile later: Your profile, filled in, Save and Cancel', async () => {
		const onSave = vi.fn();
		const onCancel = vi.fn();
		const screen = await render(ProfileDialog, {
			name: 'Rin',
			handle: 'rin',
			hue: 220,
			edit: true,
			onSave,
			onCancel
		});
		const dialog = screen.getByRole('dialog', { name: 'Your profile' });
		await expect.element(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Rin');
		await expect
			.element(dialog.getByRole('radio', { name: 'Blue' }))
			.toHaveAttribute('aria-checked', 'true');
		await expect.element(dialog.getByRole('button', { name: 'Close' })).not.toBeInTheDocument();
		await dialog.getByRole('textbox', { name: 'Name' }).fill('Rin Tan');
		await dialog.getByRole('button', { name: 'Save' }).click();
		expect(onSave).toHaveBeenCalledWith({ name: 'Rin Tan', handle: 'rin', hue: 220 });
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		expect(onCancel).toHaveBeenCalledOnce();
	});

	it('cancels an edit on Escape', async () => {
		const onCancel = vi.fn();
		const screen = await render(ProfileDialog, {
			name: 'Rin',
			handle: 'rin',
			edit: true,
			onSave: vi.fn(),
			onCancel
		});
		await expect.element(screen.getByRole('dialog', { name: 'Your profile' })).toBeVisible();
		await userEvent.keyboard('{Escape}');
		expect(onCancel).toHaveBeenCalledOnce();
	});
});
