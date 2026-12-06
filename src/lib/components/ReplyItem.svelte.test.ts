import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ReplyItem from './ReplyItem.svelte';

describe('ReplyItem', () => {
	it('is a tinted block with who, when and the words', async () => {
		const screen = await render(ReplyItem, {
			who: 'You',
			hue: 40,
			mine: true,
			when: 'just now',
			text: 'Same here.'
		});
		expect(screen.container.querySelector('.sk-reply')).not.toBeNull();
		await expect.element(screen.getByText('You')).toBeVisible();
		await expect.element(screen.getByText('just now')).toHaveClass('sk-quiet');
		await expect.element(screen.getByText('Same here.')).toHaveClass('sk-reply__text');
		const avatar = screen.container.querySelector('.sk-avatar')!;
		expect([...avatar.classList]).toEqual(
			expect.arrayContaining(['sk-avatar--sm', 'sk-avatar--me'])
		);
	});
});
