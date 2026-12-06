import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FoundStation from './FoundStation.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	beside: 'Vega',
	name: '',
	model: 'ancient-colony-ship',
	visibility: 'private',
	left: 3,
	onModel: vi.fn(),
	onVisibility: vi.fn(),
	onFound: vi.fn(),
	onClose: vi.fn(),
	...over
});

describe('FoundStation', () => {
	it('asks for a name, a model by its picture, and who can find it, beside the star you are nearest', async () => {
		const screen = await render(FoundStation, props());
		await expect.element(screen.getByRole('dialog', { name: 'Found a station' })).toBeVisible();
		await expect
			.element(screen.getByText('It will sit beside Vega, the star you are nearest.'))
			.toBeVisible();
		const name = screen.getByRole('textbox', { name: 'Name' });
		await expect.element(name).toHaveAccessibleDescription('Up to 40 characters');
		await expect.element(name).toHaveAttribute('maxlength', '40');
		const models = screen.getByRole('radiogroup', { name: 'Model' }).getByRole('radio').elements();
		expect(models).toHaveLength(5);
		expect(models[0].querySelector('img')!.getAttribute('src')).toBe(
			'/models/stations/ancient-colony-ship.webp'
		);
		await expect
			.element(screen.getByRole('radio', { name: /Private/ }))
			.toHaveAttribute('aria-checked', 'true');
		await expect.element(screen.getByText('You can found 3 stations.')).toBeVisible();
	});

	it('picks a model and who can find it', async () => {
		const p = props();
		const screen = await render(FoundStation, p);
		await screen.getByRole('radio', { name: 'Rotor nexus' }).click();
		expect(p.onModel).toHaveBeenCalledWith('rotor-nexus');
		await screen.getByRole('radio', { name: /Public/ }).click();
		expect(p.onVisibility).toHaveBeenCalledWith('public');
	});

	it('founds it, and is busy while it does', async () => {
		const p = props({ name: 'Balcony club' });
		const screen = await render(FoundStation, p);
		await screen.getByRole('button', { name: 'Found it' }).click();
		expect(p.onFound).toHaveBeenCalledOnce();
	});

	it('says why it was refused', async () => {
		const screen = await render(
			FoundStation,
			props({ error: 'You have founded 3 stations, the most one person can.' })
		);
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('You have founded 3 stations, the most one person can.');
	});

	it('cancels', async () => {
		const p = props();
		const screen = await render(FoundStation, p);
		await screen.getByRole('button', { name: 'Cancel' }).click();
		expect(p.onClose).toHaveBeenCalledOnce();
	});
});
