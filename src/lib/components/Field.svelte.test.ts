import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Field from './Field.svelte';

describe('Field', () => {
	it('is a text box named by its label and described by its hint', async () => {
		const screen = await render(Field, {
			label: 'Email',
			type: 'email',
			placeholder: 'you@example.com',
			hint: 'We send a sign-in link. No password.'
		});
		const input = screen.getByRole('textbox', { name: 'Email' });
		await expect.element(input).toHaveClass('sk-field__input');
		await expect.element(input).toHaveAttribute('type', 'email');
		await expect.element(input).toHaveAttribute('placeholder', 'you@example.com');
		await expect.element(input).toHaveAccessibleDescription('We send a sign-in link. No password.');
		await expect.element(input).not.toHaveAttribute('aria-invalid');
		await expect
			.element(screen.getByText('We send a sign-in link. No password.'))
			.toHaveClass('sk-field__hint');
	});

	it('says what is wrong in place of the hint, tied to the input', async () => {
		const screen = await render(Field, {
			label: 'Handle',
			value: '@ab',
			hint: '3 to 20 letters, numbers or _.',
			error: 'That handle is 2 characters. Handles need at least 3.'
		});
		const input = screen.getByRole('textbox', { name: 'Handle' });
		await expect.element(input).toHaveAttribute('aria-invalid', 'true');
		await expect
			.element(input)
			.toHaveAccessibleDescription('That handle is 2 characters. Handles need at least 3.');
		await expect
			.element(screen.getByText('3 to 20 letters, numbers or _.'))
			.not.toBeInTheDocument();
	});

	it('takes typing and reports it', async () => {
		let typed = '';
		const screen = await render(Field, {
			label: 'Name',
			value: '',
			oninput: (e: Event) => (typed = (e.currentTarget as HTMLInputElement).value)
		});
		await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Rin');
		expect(typed).toBe('Rin');
	});

	it('is reached with Tab', async () => {
		const screen = await render(Field, { label: 'Name' });
		await userEvent.tab();
		await expect.element(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
	});
});
