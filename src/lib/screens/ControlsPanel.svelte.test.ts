import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ControlsPanel from './ControlsPanel.svelte';

describe('ControlsPanel', () => {
	it('is a step of Settings with Back, opening on the tab given', async () => {
		const onBack = vi.fn();
		const screen = await render(ControlsPanel, { tab: 'keys', onTab: vi.fn(), onBack });
		const panel = screen.getByRole('region', { name: 'Controls' });
		await expect.element(panel.getByText('Settings')).toHaveClass('sk-eyebrow');
		await expect
			.element(screen.getByRole('tab', { name: 'Keyboard and mouse' }))
			.toHaveAttribute('aria-selected', 'true');
		await screen.getByRole('button', { name: 'Back' }).click();
		expect(onBack).toHaveBeenCalledOnce();
	});

	it('lists the keys and the mouse, F, H and M among them', async () => {
		const screen = await render(ControlsPanel, { tab: 'keys', onTab: vi.fn(), onBack: vi.fn() });
		const keys = screen.getByRole('region', { name: 'Keyboard' });
		const rows = [...keys.element().querySelectorAll('.sk-keys__row')].map((r) =>
			[r.querySelector('dt')?.textContent, r.querySelector('dd')?.textContent].join(': ')
		);
		expect(rows).toContain('Fly to the open place: F');
		expect(rows).toContain('Home to the Sun: H');
		expect(rows).toContain('Mute all sound: M');
		expect(rows).toContain('Search: /orCtrl+K');
		await expect.element(screen.getByRole('region', { name: 'Mouse' })).toBeVisible();
		await expect.element(screen.getByText('Right-drag')).toHaveClass('sk-keys__gesture');
	});

	it('shows touch on its tab, and asks for the other', async () => {
		const onTab = vi.fn();
		const screen = await render(ControlsPanel, { tab: 'touch', onTab, onBack: vi.fn() });
		await expect.element(screen.getByText('Thumb stick')).toBeVisible();
		await expect.element(screen.getByText('Opens on the one you are using.')).toBeVisible();
		await expect.element(screen.getByRole('region', { name: 'Keyboard' })).not.toBeInTheDocument();
		await screen.getByRole('tab', { name: 'Keyboard and mouse' }).click();
		expect(onTab).toHaveBeenCalledWith('keys');
	});
});
