import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { CREDITS } from '#lib/credits.ts';
import CreditsPanel from './CreditsPanel.svelte';

describe('CreditsPanel', () => {
	it('credits the sky, ships, stations, music, type and icons, every one', async () => {
		const screen = await render(CreditsPanel, { onBack: vi.fn() });
		const panel = screen.getByRole('region', { name: 'Credits' });
		expect(
			panel
				.getByRole('heading', { level: 3 })
				.elements()
				.map((h) => h.textContent)
		).toEqual(['The sky', 'Ships', 'Stations', 'Music', 'Type and icons']);
		const all = Object.values(CREDITS).flat();
		expect(panel.element().querySelectorAll('.sk-credit')).toHaveLength(all.length);
		await expect.element(panel.getByText('Somnium')).toHaveClass('sk-credit__what');
		await expect
			.element(panel.getByRole('link', { name: 'Codeberg' }))
			.toHaveAttribute('href', 'https://codeberg.org/astronexus/hyg');
	});
});
