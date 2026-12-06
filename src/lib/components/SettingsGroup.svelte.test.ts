import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SettingsGroup from './SettingsGroup.svelte';

const rows = createRawSnippet(() => ({ render: () => '<button type="button">Music</button>' }));

describe('SettingsGroup', () => {
	it('is a section named by its heading, over one tinted list', async () => {
		const screen = await render(SettingsGroup, { title: 'Sound', children: rows });
		const group = screen.getByRole('region', { name: 'Sound' });
		await expect.element(group).toHaveClass('sk-set');
		await expect
			.element(screen.getByRole('heading', { level: 3, name: 'Sound' }))
			.toHaveClass('sk-set__title');
		const list = group.element().querySelector('.sk-set__list');
		expect(list?.textContent).toBe('Music');
	});

	it('takes a label in place of a heading, and its content bare when it is its own list', async () => {
		const screen = await render(SettingsGroup, { label: 'Sign in', list: false, children: rows });
		await expect.element(screen.getByRole('region', { name: 'Sign in' })).toBeVisible();
		await expect.element(screen.getByRole('heading')).not.toBeInTheDocument();
		expect(screen.container.querySelector('.sk-set__list')).toBeNull();
	});

	it('has a quiet line under it, on desktop only when asked', async () => {
		const screen = await render(SettingsGroup, {
			title: 'Sound',
			hint: 'M mutes all sound.',
			hintDesktop: true,
			children: rows
		});
		await expect
			.element(screen.getByText('M mutes all sound.'))
			.toHaveClass('sk-set__hint', 'sk-desktop-only');
	});

	it('ends with a quiet button, in danger when it removes', async () => {
		const onclick = vi.fn();
		const screen = await render(SettingsGroup, {
			title: 'You',
			more: { label: 'Delete my account', danger: true, onclick },
			children: rows
		});
		const more = screen.getByRole('button', { name: 'Delete my account' });
		await expect.element(more).toHaveClass('sk-btn--quiet-danger', 'sk-set__more');
		await more.click();
		expect(onclick).toHaveBeenCalledOnce();
	});
});
