import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Loader from './Loader.svelte';
import { messages } from '#lib/i18n/messages.ts';

describe('Loader', () => {
	it('is a busy status with every step listed', async () => {
		const screen = await render(Loader, { step: 2, progress: 0.58, onRetry: () => {} });
		const status = screen.getByRole('status');
		await expect.element(status).toHaveAttribute('aria-busy', 'true');
		expect(screen.getByRole('listitem').elements()).toHaveLength(messages.loaderSteps.length);
	});

	it('marks steps before the current one done and the current one now', async () => {
		const screen = await render(Loader, { step: 2, progress: 0.58, onRetry: () => {} });
		const items = screen.getByRole('listitem');
		await expect.element(items.nth(0)).toHaveClass('sk-loader__step--done');
		await expect.element(items.nth(1)).toHaveClass('sk-loader__step--done');
		await expect.element(items.nth(2)).toHaveClass('sk-loader__step--now');
		await expect.element(items.nth(2)).toHaveAttribute('aria-current', 'step');
		await expect.element(items.nth(3)).not.toHaveClass('sk-loader__step--done');
		await expect.element(items.nth(3)).not.toHaveClass('sk-loader__step--now');
	});

	it('takes its own step labels', async () => {
		const steps: string[] = [...messages.loaderSteps];
		steps[2] = messages.placingNotes(4812);
		const screen = await render(Loader, { steps, step: 2, progress: 0.5, onRetry: () => {} });
		await expect.element(screen.getByText('Placing 4,812 notes')).toBeVisible();
	});

	it('shows no percentage', async () => {
		const screen = await render(Loader, { step: 2, progress: 0.58, onRetry: () => {} });
		expect(screen.container.textContent).not.toMatch(/%/);
	});

	it('gives way to one line and Try again when loading fails', async () => {
		const onRetry = vi.fn();
		const screen = await render(Loader, { step: 2, progress: 0.58, failed: true, onRetry });
		await expect.element(screen.getByText('The sky did not load.')).toBeVisible();
		expect(screen.getByRole('listitem').elements()).toHaveLength(0);
		await expect.element(screen.getByRole('status')).toHaveAttribute('aria-busy', 'false');
		await screen.getByRole('button', { name: 'Try again' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});
});
