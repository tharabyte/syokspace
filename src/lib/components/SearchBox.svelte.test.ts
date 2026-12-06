import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import SearchBox from './SearchBox.svelte';

describe('SearchBox', () => {
	it('is a named search box that takes what is typed', async () => {
		const screen = await render(SearchBox, { label: 'Search your notes' });
		const box = screen.getByRole('searchbox', { name: 'Search your notes' });
		await expect.element(box).toHaveAttribute('placeholder', 'Search your notes');
		await userEvent.type(box, 'pol');
		await expect.element(box).toHaveValue('pol');
		expect(box.element().closest('.sk-search__box')).not.toBeNull();
	});
});
