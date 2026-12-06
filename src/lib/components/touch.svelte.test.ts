import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/tokens.css';
import '#lib/styles/sk.css';
import NoteCard from './NoteCard.svelte';
import Segmented from './Segmented.svelte';
import Select from './Select.svelte';
import Tabs from './Tabs.svelte';

// How the design system's classes behave in the app's own stylesheet: the
// smallest thing a thumb presses below desktop, and focus rings.

/** An app screen of a width, the container the design system's queries read. */
function screenOf(width: number): HTMLElement {
	const app = document.createElement('div');
	app.className = 'sk-app';
	app.style.width = `${width}px`;
	document.body.append(app);
	return app;
}

const height = (el: Element) => parseFloat(getComputedStyle(el).minHeight);

afterEach(() => {
	for (const app of document.querySelectorAll('.sk-app')) app.remove();
});

describe('below desktop, a thumb reaches every control', () => {
	it('gives tabs and segmented options 44px', async () => {
		const target = screenOf(390);
		const tabs = await render(Tabs, {
			target,
			props: {
				label: 'Show',
				items: [
					{ value: 'a', label: 'Notes' },
					{ value: 'b', label: 'People' }
				],
				value: 'a',
				panelId: 'p',
				onChange: () => {}
			}
		});
		expect(height(tabs.getByRole('tab', { name: 'Notes' }).element())).toBe(44);
		const seg = await render(Segmented, {
			target,
			props: {
				label: 'Who',
				items: [
					{ value: 'a', label: 'One' },
					{ value: 'b', label: 'Two' }
				],
				value: 'a',
				onChange: () => {}
			}
		});
		expect(height(seg.getByRole('radio', { name: 'One' }).element())).toBe(44);
	});

	it("gives a note's Reply and Link 44px", async () => {
		const target = screenOf(820);
		const note = await render(NoteCard, {
			target,
			props: {
				who: 'Mei',
				hue: 150,
				mine: false,
				meta: '@mei · 20m',
				text: 'Hello',
				photo: null,
				links: [],
				replies: 0,
				arrived: false,
				onReply: () => {},
				onLink: () => {}
			}
		});
		expect(height(note.getByRole('button', { name: 'Reply' }).element())).toBe(44);
		expect(height(note.getByRole('button', { name: 'Link' }).element())).toBe(44);
	});

	it('keeps the desktop sizes on desktop', async () => {
		const target = screenOf(1440);
		const tabs = await render(Tabs, {
			target,
			props: {
				label: 'Show',
				items: [{ value: 'a', label: 'Notes' }],
				value: 'a',
				panelId: 'p',
				onChange: () => {}
			}
		});
		expect(height(tabs.getByRole('tab', { name: 'Notes' }).element())).toBe(38);
	});
});

describe('focus', () => {
	it('rings the search box in a select, not its bare input', async () => {
		const target = screenOf(390);
		const select = await render(Select, {
			target,
			props: {
				label: 'To',
				placeholder: 'Pick someone',
				searchLabel: 'Search people',
				empty: 'Nobody',
				options: [{ id: 'mei', title: 'Mei' }],
				value: null,
				onPick: () => {}
			}
		});
		select.getByRole('button', { name: /^To/ }).element().focus();
		await userEvent.keyboard('{ArrowDown}');
		const input = select.getByRole('combobox', { name: 'Search people' }).element();
		await expect.element(input).toHaveFocus();
		expect(input.matches(':focus-visible')).toBe(true);
		expect(getComputedStyle(input).boxShadow).toBe('none');
		const box = input.closest('.sk-select__search')!;
		expect(getComputedStyle(box).boxShadow).not.toBe('none');
	});
});
