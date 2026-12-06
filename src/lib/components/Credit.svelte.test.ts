import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Credit from './Credit.svelte';

describe('Credit', () => {
	it('says what, who and where from (a plain link), and the licence', async () => {
		const screen = await render(Credit, {
			what: 'Space Fighter',
			by: [
				'Comrade1280',
				{ href: 'https://sketchfab.com/x', label: 'Sketchfab' },
				'flown as the Kestrel'
			],
			licence: 'CC BY 4.0'
		});
		const credit = screen.container.querySelector('.sk-credit')!;
		await expect.element(screen.getByText('Space Fighter')).toHaveClass('sk-credit__what');
		expect(credit.querySelector('.sk-credit__by')?.textContent).toBe(
			'Comrade1280 · Sketchfab · flown as the Kestrel'
		);
		const link = screen.getByRole('link', { name: 'Sketchfab' });
		await expect.element(link).toHaveAttribute('href', 'https://sketchfab.com/x');
		await expect.element(link).toHaveAttribute('target', '_blank');
		await expect.element(screen.getByText('CC BY 4.0')).toHaveClass('sk-credit__licence');
	});
});
