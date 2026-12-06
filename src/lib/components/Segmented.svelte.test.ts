import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Segmented from './Segmented.svelte';

const items = [
	{ value: 'public', label: 'Public', sub: 'Anyone can read its board' },
	{ value: 'private', label: 'Private', sub: 'Only members find it' }
];

describe('Segmented', () => {
	it('is a named radio group, described when its options carry a line', async () => {
		const screen = await render(Segmented, {
			label: 'Who can find it',
			items,
			value: 'private',
			onChange: vi.fn()
		});
		const group = screen.getByRole('radiogroup', { name: 'Who can find it' });
		await expect.element(group).toHaveClass('sk-seg');
		await expect.element(group).toHaveClass('sk-seg--described');
		const on = screen.getByRole('radio', { name: /Private/ });
		await expect.element(on).toHaveAttribute('aria-checked', 'true');
		await expect.element(on).toHaveClass('sk-seg__item--on');
		await expect.element(screen.getByText('Only members find it')).toHaveClass('sk-seg__sub');
	});

	it('is plain with no lines', async () => {
		const screen = await render(Segmented, {
			label: 'Size',
			items: [
				{ value: 's', label: 'Small' },
				{ value: 'l', label: 'Large' }
			],
			value: 's',
			onChange: vi.fn()
		});
		await expect
			.element(screen.getByRole('radiogroup', { name: 'Size' }))
			.not.toHaveClass('sk-seg--described');
	});

	it('picks with a click and the arrow keys, one tab stop', async () => {
		const onChange = vi.fn();
		const screen = await render(Segmented, { label: 'Who', items, value: 'public', onChange });
		const radios = screen.getByRole('radio').elements();
		expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1']);
		await screen.getByRole('radio', { name: /Private/ }).click();
		expect(onChange).toHaveBeenLastCalledWith('private');
		(radios[0] as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(onChange).toHaveBeenLastCalledWith('private');
	});
});
