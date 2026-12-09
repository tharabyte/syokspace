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

	it('links the licence to its text and says when we changed the work', async () => {
		const screen = await render(Credit, {
			what: 'Space Fighter',
			by: ['Comrade1280'],
			licence: 'CC BY 4.0',
			licenceHref: 'https://creativecommons.org/licenses/by/4.0/',
			changed: true
		});
		const licence = screen.getByRole('link', { name: 'CC BY 4.0' });
		await expect
			.element(licence)
			.toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
		await expect.element(licence).toHaveAttribute('target', '_blank');
		expect(licence.element().closest('.sk-credit__licence')).not.toBeNull();
		await expect
			.element(screen.getByText('Changed: converted for the web'))
			.toHaveClass('sk-quiet');
	});

	it('leaves a licence with no text to link as plain words, and says nothing of changes', async () => {
		const screen = await render(Credit, {
			what: 'Somnium',
			by: ['Adiutorium'],
			licence: 'Free to use'
		});
		await expect.element(screen.getByText('Free to use')).toHaveClass('sk-credit__licence');
		await expect.element(screen.getByRole('link')).not.toBeInTheDocument();
		await expect.element(screen.getByText(/^Changed/)).not.toBeInTheDocument();
	});
});
