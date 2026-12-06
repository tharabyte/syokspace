import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import HuePicker from './HuePicker.svelte';

describe('HuePicker', () => {
	it('is a radio group of the eight colours, named and tinted', async () => {
		const screen = await render(HuePicker, {
			label: 'Your colour',
			value: 220,
			onChange: () => {}
		});
		await expect
			.element(screen.getByRole('radiogroup', { name: 'Your colour' }))
			.toHaveClass('sk-hues');
		const radios = screen.getByRole('radio').elements();
		expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual([
			'Amber',
			'Coral',
			'Rose',
			'Violet',
			'Blue',
			'Sky',
			'Green',
			'Lime'
		]);
		const blue = screen.getByRole('radio', { name: 'Blue' });
		await expect.element(blue).toHaveAttribute('aria-checked', 'true');
		await expect.element(blue).toHaveClass('sk-hue');
		expect((blue.element() as HTMLElement).style.getPropertyValue('--h')).toBe('220');
		await expect
			.element(screen.getByRole('radio', { name: 'Amber' }))
			.toHaveAttribute('aria-checked', 'false');
	});

	it('is one tab stop, on the chosen colour', async () => {
		const screen = await render(HuePicker, {
			label: 'Your colour',
			value: 330,
			onChange: () => {}
		});
		const stops = screen
			.getByRole('radio')
			.elements()
			.filter((r) => r.getAttribute('tabindex') === '0');
		expect(stops.map((r) => r.getAttribute('aria-label'))).toEqual(['Rose']);
		window.focus();
		await userEvent.tab();
		await expect.element(screen.getByRole('radio', { name: 'Rose' })).toHaveFocus();
	});

	it('moves and picks with the arrow keys, wrapping at the ends', async () => {
		const onChange = vi.fn();
		const screen = await render(HuePicker, { label: 'Your colour', value: 40, onChange });
		(screen.getByRole('radio', { name: 'Amber' }).element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(onChange).toHaveBeenLastCalledWith(10);
		await expect.element(screen.getByRole('radio', { name: 'Coral' })).toHaveFocus();
		await expect
			.element(screen.getByRole('radio', { name: 'Coral' }))
			.toHaveAttribute('aria-checked', 'true');
		await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
		expect(onChange).toHaveBeenLastCalledWith(90);
		await expect.element(screen.getByRole('radio', { name: 'Lime' })).toHaveFocus();
		await userEvent.keyboard('{Home}');
		expect(onChange).toHaveBeenLastCalledWith(40);
		await userEvent.keyboard('{End}');
		expect(onChange).toHaveBeenLastCalledWith(90);
	});

	it('picks on click', async () => {
		const onChange = vi.fn();
		const screen = await render(HuePicker, { label: 'Your colour', value: 40, onChange });
		await screen.getByRole('radio', { name: 'Green' }).click();
		expect(onChange).toHaveBeenLastCalledWith(150);
		await expect
			.element(screen.getByRole('radio', { name: 'Green' }))
			.toHaveAttribute('aria-checked', 'true');
	});
});
