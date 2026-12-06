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
