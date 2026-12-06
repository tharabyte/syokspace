import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import ChoiceCards from './ChoiceCards.svelte';

const items = [
	{ value: 'a', name: 'Ancient colony ship', src: '/models/stations/a.webp' },
	{ value: 'b', name: 'Gangut hub', src: '/models/stations/b.webp' },
	{ value: 'c', name: 'Round station', src: '/models/stations/c.webp' }
];

describe('ChoiceCards', () => {
	it('is a named radio group of pictures, the chosen one checked', async () => {
		const screen = await render(ChoiceCards, {
			label: 'Model',
			items,
			value: 'b',
			onChange: vi.fn()
		});
		const group = screen.getByRole('radiogroup', { name: 'Model' });
		await expect.element(group).toHaveClass('sk-picks');
		const chosen = screen.getByRole('radio', { name: 'Gangut hub' });
		await expect.element(chosen).toHaveAttribute('aria-checked', 'true');
		await expect.element(chosen).toHaveClass('sk-pick');
		await expect
			.element(screen.getByRole('radio', { name: 'Round station' }))
			.toHaveAttribute('aria-checked', 'false');
		expect(chosen.element().querySelector('img.sk-pick__img')!.getAttribute('src')).toBe(
			'/models/stations/b.webp'
		);
	});

	it('has one tab stop, the chosen card', async () => {
		const screen = await render(ChoiceCards, {
			label: 'Model',
			items,
			value: 'b',
			onChange: vi.fn()
		});
		const radios = screen.getByRole('radio').elements();
		expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
	});

	it('picks with a click and moves with the arrow keys', async () => {
		const onChange = vi.fn();
		const screen = await render(ChoiceCards, { label: 'Model', items, value: 'a', onChange });
		await screen.getByRole('radio', { name: 'Round station' }).click();
		expect(onChange).toHaveBeenLastCalledWith('c');
		(screen.getByRole('radio', { name: 'Ancient colony ship' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(onChange).toHaveBeenLastCalledWith('b');
		await expect.element(screen.getByRole('radio', { name: 'Gangut hub' })).toHaveFocus();
		await userEvent.keyboard('{ArrowLeft}');
		expect(onChange).toHaveBeenLastCalledWith('a');
	});
});
