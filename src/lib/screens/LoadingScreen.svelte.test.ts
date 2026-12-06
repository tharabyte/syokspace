import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LoadingScreen from './LoadingScreen.svelte';

describe('LoadingScreen', () => {
	it('shows the loader and retries on failure', async () => {
		const onRetry = vi.fn();
		const screen = await render(LoadingScreen, { step: 1, progress: 0.3, failed: true, onRetry });
		await screen.getByRole('button', { name: 'Try again' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});
});
