import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Button from './Button.svelte';
import IconButton from './IconButton.svelte';

const text = (t: string) => createRawSnippet(() => ({ render: () => `<span>${t}</span>` }));

describe('Button', () => {
	it('is a button of its variant that calls back', async () => {
		const onclick = vi.fn();
		const screen = await render(Button, {
			variant: 'primary',
			size: 'lg',
			onclick,
			children: text('Start flying')
		});
		const b = screen.getByRole('button', { name: 'Start flying' });
		await expect.element(b).toHaveClass('sk-btn', 'sk-btn--primary', 'sk-btn--lg');
		await expect.element(b).toHaveAttribute('type', 'button');
		await b.click();
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('has a quiet danger kind, for Delete my account', async () => {
		const screen = await render(Button, {
			variant: 'quiet-danger',
			onclick: vi.fn(),
			children: text('Delete my account')
		});
		await expect
			.element(screen.getByRole('button', { name: 'Delete my account' }))
			.toHaveClass('sk-btn', 'sk-btn--quiet-danger');
	});
});

describe('Button with a reason', () => {
	it('cannot be pressed yet: still focusable, aria-disabled, named reason under it', async () => {
		const onclick = vi.fn();
		const screen = await render(Button, {
			variant: 'danger',
			block: true,
			reason: 'Continue opens once both stations are handed over.',
			onclick,
			children: text('Continue')
		});
		const b = screen.getByRole('button', { name: 'Continue' });
		await expect.element(b).toHaveAttribute('aria-disabled', 'true');
		expect((b.element() as HTMLButtonElement).disabled).toBe(false);
		await expect
			.element(b)
			.toHaveAccessibleDescription('Continue opens once both stations are handed over.');
		const reason = screen.getByText('Continue opens once both stations are handed over.');
		await expect.element(reason).toHaveClass('sk-reason');
		expect(b.element().nextElementSibling).toBe(reason.element());
		(b.element() as HTMLElement).click();
		expect(onclick).not.toHaveBeenCalled();
	});
});

describe('IconButton', () => {
	it('is named by its label and shows the dot when asked', async () => {
		const screen = await render(IconButton, {
			icon: 'user',
			label: 'You',
			dot: true,
			variant: 'glass',
			onclick: () => {}
		});
		const b = screen.getByRole('button', { name: 'You' });
		await expect.element(b).toHaveClass('sk-iconbtn--glass');
		expect(b.element().querySelector('.sk-iconbtn__dot')).not.toBeNull();
	});
});
