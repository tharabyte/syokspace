import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Bullets from './Bullets.svelte';

describe('Bullets', () => {
	it('lists lines with dots, a part of a line in bold', async () => {
		const screen = await render(Bullets, {
			label: 'What goes',
			items: [
				['Your ', 'profile', ': name, handle and colour'],
				'A station only you are in closes.'
			]
		});
		const list = screen.getByRole('list', { name: 'What goes' });
		await expect.element(list).toHaveClass('sk-bullets');
		await expect.element(list).not.toHaveClass('sk-bullets--danger');
		const items = screen.getByRole('listitem');
		expect(items.elements().map((li) => li.textContent)).toEqual([
			'Your profile: name, handle and colour',
			'A station only you are in closes.'
		]);
		await expect.element(screen.getByText('profile')).toHaveProperty('tagName', 'B');
	});

	it('dots in danger what will be removed', async () => {
		const screen = await render(Bullets, { items: ['Your notes'], danger: true });
		await expect.element(screen.getByRole('list')).toHaveClass('sk-bullets', 'sk-bullets--danger');
	});
});
