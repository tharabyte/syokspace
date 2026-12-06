import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Dock from './Dock.svelte';

describe('Dock', () => {
	it('is a navigation landmark with three actions that call back', async () => {
		const onNotes = vi.fn();
		const onSomewhere = vi.fn();
		const onWrite = vi.fn();
		const screen = await render(Dock, { onNotes, onSomewhere, onWrite });
		await expect.element(screen.getByRole('navigation', { name: 'Actions' })).toBeVisible();
		expect(screen.getByRole('button').elements()).toHaveLength(3);
		await screen.getByRole('button', { name: 'Notes' }).click();
		await screen.getByRole('button', { name: 'Somewhere' }).click();
		await screen.getByRole('button', { name: 'Write' }).click();
		expect(onNotes).toHaveBeenCalledOnce();
		expect(onSomewhere).toHaveBeenCalledOnce();
		expect(onWrite).toHaveBeenCalledOnce();
	});

	it('marks the active item pressed', async () => {
		const screen = await render(Dock, {
			active: 'somewhere',
			onNotes: () => {},
			onSomewhere: () => {},
			onWrite: () => {}
		});
		await expect
			.element(screen.getByRole('button', { name: 'Somewhere' }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(screen.getByRole('button', { name: 'Notes' }))
			.toHaveAttribute('aria-pressed', 'false');
	});
});
