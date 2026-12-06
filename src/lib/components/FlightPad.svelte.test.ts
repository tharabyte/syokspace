import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import FlightPad from './FlightPad.svelte';
import '#lib/styles/app.css';

const base = { mode: 'cruising', reading: '0.6 ly a second', throttle: 0.6 } as const;

describe('FlightPad', () => {
	it('reads the mode in words and the reading under it', async () => {
		const screen = await render(FlightPad, { ...base, onStop: () => {}, onThrottle: () => {} });
		await expect.element(screen.getByText('Cruising')).toBeVisible();
		await expect.element(screen.getByText('0.6 ly a second')).toBeVisible();
	});

	it('words autopilot', async () => {
		const screen = await render(FlightPad, {
			mode: 'autopilot',
			reading: 'to Altair',
			throttle: 1,
			onStop: () => {},
			onThrottle: () => {}
		});
		await expect.element(screen.getByText('Autopilot')).toBeVisible();
	});

	it('shows the throttle as a slider with its value', async () => {
		const screen = await render(FlightPad, { ...base, onStop: () => {}, onThrottle: () => {} });
		const slider = screen.getByRole('slider', { name: 'Throttle' });
		await expect.element(slider).toHaveAttribute('aria-valuenow', '60');
	});

	it('stops', async () => {
		const onStop = vi.fn();
		const screen = await render(FlightPad, { ...base, onStop, onThrottle: () => {} });
		await screen.getByRole('button', { name: 'Stop' }).click();
		expect(onStop).toHaveBeenCalledOnce();
	});

	it('changes throttle with the arrow keys, within 0 to 1', async () => {
		const onThrottle = vi.fn();
		const screen = await render(FlightPad, {
			...base,
			throttle: 0.95,
			onStop: () => {},
			onThrottle
		});
		(screen.getByRole('slider').element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowUp}');
		expect(onThrottle).toHaveBeenLastCalledWith(1);
		await userEvent.keyboard('{ArrowDown}');
		expect(onThrottle.mock.lastCall![0]).toBeCloseTo(0.85, 5);
		await userEvent.keyboard('{Home}');
		expect(onThrottle).toHaveBeenLastCalledWith(0);
	});
});
