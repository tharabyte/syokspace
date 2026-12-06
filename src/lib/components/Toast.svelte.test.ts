import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Toast from './Toast.svelte';

describe('Toast', () => {
	it('is a status with its text', async () => {
		const screen = await render(Toast, { text: 'Note posted on Vega' });
		await expect.element(screen.getByRole('status')).toHaveTextContent('Note posted on Vega');
		await expect.element(screen.getByRole('button')).not.toBeInTheDocument();
	});

	it('has at most one action, which calls back', async () => {
		const onAction = vi.fn();
		const screen = await render(Toast, {
			text: 'Autopilot engaged. Heading to Altair.',
			action: 'Stop',
			onAction
		});
		await screen.getByRole('button', { name: 'Stop' }).click();
		expect(onAction).toHaveBeenCalledOnce();
	});
});
