import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import YouPanel from './YouPanel.svelte';

const props = () => ({
	name: 'Rin Tan',
	handle: 'rin_tan',
	hue: 220,
	onClose: vi.fn(),
	onSignOut: vi.fn()
});

describe('YouPanel', () => {
	it('heads with your mark, name and handle', async () => {
		const screen = await render(YouPanel, props());
		await expect.element(screen.getByRole('region', { name: 'You' })).toBeVisible();
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Rin Tan' }))
			.toHaveClass('sk-name');
		await expect.element(screen.getByText('@rin_tan')).toBeVisible();
		const avatar = document.querySelector('.sk-avatar') as HTMLElement;
		expect(avatar.classList).toContain('sk-avatar--lg');
		expect(avatar.classList).toContain('sk-avatar--me');
		expect(avatar.textContent?.trim()).toBe('R');
		expect(avatar.style.getPropertyValue('--h')).toBe('220');
	});

	it('signs out and closes', async () => {
		const p = props();
		const screen = await render(YouPanel, p);
		await screen.getByRole('button', { name: 'Sign out' }).click();
		expect(p.onSignOut).toHaveBeenCalledOnce();
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(p.onClose).toHaveBeenCalledOnce();
	});

	it('is busy while signing out and says when it did not finish', async () => {
		const p = props();
		const screen = await render(YouPanel, {
			...p,
			signingOut: true,
			error: 'Signing out did not finish. Try again.'
		});
		const button = screen.getByRole('button', { name: 'Sign out' });
		await expect.element(button).toHaveAttribute('aria-busy', 'true');
		(button.element() as HTMLElement).click();
		expect(p.onSignOut).not.toHaveBeenCalled();
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('Signing out did not finish. Try again.');
	});
});
