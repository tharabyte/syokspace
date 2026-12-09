import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import SearchField from './SearchField.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	label: 'Search',
	placeholder: 'Stars, stations, @people',
	listboxId: 'found',
	expanded: false,
	onMove: vi.fn(),
	onPick: vi.fn(),
	onClose: vi.fn(),
	onFocus: vi.fn(),
	onBlur: vi.fn(),
	...over
});

describe('SearchField', () => {
	it('is a named combobox with its placeholder and the / hint', async () => {
		const screen = await render(SearchField, props());
		const box = screen.getByRole('combobox', { name: 'Search' });
		await expect.element(box).toHaveAttribute('placeholder', 'Stars, stations, @people');
		await expect.element(box).toHaveAttribute('aria-expanded', 'false');
		await expect.element(box).toHaveAttribute('aria-controls', 'found');
		await expect.element(box).toHaveAttribute('aria-autocomplete', 'list');
		await expect.element(screen.getByText('/')).toHaveClass('sk-kbd');
	});

	it('says which result is active while open', async () => {
		const screen = await render(SearchField, props({ expanded: true, activeId: 'found-1' }));
		const box = screen.getByRole('combobox', { name: 'Search' });
		await expect.element(box).toHaveAttribute('aria-expanded', 'true');
		await expect.element(box).toHaveAttribute('aria-activedescendant', 'found-1');
	});

	it('moves with the arrow keys, picks on Enter and closes on Escape', async () => {
		const p = props({ expanded: true });
		const screen = await render(SearchField, p);
		await screen.getByRole('combobox').click();
		expect(p.onFocus).toHaveBeenCalled();
		await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{Enter}{Escape}');
		expect(p.onMove.mock.calls).toEqual([[1], [1], [-1]]);
		expect(p.onPick).toHaveBeenCalledOnce();
		expect(p.onClose).toHaveBeenCalledOnce();
		(document.activeElement as HTMLElement).blur();
		expect(p.onBlur).toHaveBeenCalledOnce();
	});

	it('takes the words typed', async () => {
		const screen = await render(SearchField, props());
		await screen.getByRole('combobox').fill('ant');
		await expect.element(screen.getByRole('combobox')).toHaveValue('ant');
	});

	it('takes focus on / from anywhere but another field', async () => {
		const screen = await render(SearchField, props());
		const box = screen.getByRole('combobox');
		(document.activeElement as HTMLElement | null)?.blur();
		await userEvent.keyboard('/');
		await expect.element(box).toHaveFocus();
		await expect.element(box).toHaveValue('');

		const other = document.createElement('textarea');
		document.body.append(other);
		other.focus();
		await userEvent.keyboard('/');
		expect(document.activeElement).toBe(other);
		expect(other.value).toBe('/');
		other.remove();
	});

	it('takes focus on Ctrl+K and Cmd+K too', async () => {
		const screen = await render(SearchField, props());
		const box = screen.getByRole('combobox');
		(document.activeElement as HTMLElement | null)?.blur();
		await userEvent.keyboard('{Control>}k{/Control}');
		await expect.element(box).toHaveFocus();
		(document.activeElement as HTMLElement | null)?.blur();
		await userEvent.keyboard('{Meta>}k{/Meta}');
		await expect.element(box).toHaveFocus();
		await expect.element(box).toHaveValue('');
	});

	it('takes no / or Cmd/Ctrl+K while the page holds its keys (a dialog open, not flying)', async () => {
		let allow = false;
		const screen = await render(SearchField, props({ allowKeys: () => allow }));
		const box = screen.getByRole('combobox');
		(document.activeElement as HTMLElement | null)?.blur();
		await userEvent.keyboard('{Control>}k{/Control}');
		await userEvent.keyboard('/');
		await expect.element(box).not.toHaveFocus();
		allow = true;
		await userEvent.keyboard('{Control>}k{/Control}');
		await expect.element(box).toHaveFocus();
	});

	it('takes no Cmd/Ctrl+K from behind an open modal dialog', async () => {
		const screen = await render(SearchField, props());
		const modal = document.createElement('div');
		modal.setAttribute('role', 'dialog');
		modal.setAttribute('aria-modal', 'true');
		document.body.append(modal);
		(document.activeElement as HTMLElement | null)?.blur();
		await userEvent.keyboard('{Control>}k{/Control}');
		await expect.element(screen.getByRole('combobox')).not.toHaveFocus();
		modal.remove();
	});

	it('holds the results under it', async () => {
		const children = createRawSnippet(() => ({ render: () => '<div id="found">results</div>' }));
		const screen = await render(SearchField, props({ children }));
		await expect.element(screen.getByText('results')).toBeVisible();
	});
});
