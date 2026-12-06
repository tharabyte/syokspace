import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Empty from './Empty.svelte';

describe('Empty', () => {
	it('says what is not here and what to do', async () => {
		const screen = await render(Empty, {
			text: 'Nobody has left a note here yet.',
			sub: 'Write one, and everyone who flies past can read it.'
		});
		expect(screen.container.querySelector('.sk-empty')).not.toBeNull();
		await expect.element(screen.getByText('Nobody has left a note here yet.')).toBeVisible();
		await expect
			.element(screen.getByText('Write one, and everyone who flies past can read it.'))
			.toHaveClass('sk-quiet');
	});
});
