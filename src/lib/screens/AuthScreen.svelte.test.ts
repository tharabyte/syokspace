import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import AuthScreen from './AuthScreen.svelte';

describe('AuthScreen', () => {
	it('says it is signing you in, with no way back yet', async () => {
		const screen = await render(AuthScreen, { failed: null, onBack: () => {} });
		await expect.element(screen.getByRole('status')).toHaveTextContent('Signing you in');
		await expect.element(screen.getByRole('button')).not.toBeInTheDocument();
	});

	it('says plainly when the link did not work and goes back to the sky', async () => {
		const onBack = vi.fn();
		const screen = await render(AuthScreen, { failed: 'link', onBack });
		await expect
			.element(screen.getByRole('heading', { level: 1 }))
			.toHaveTextContent('Sign-in did not finish.');
		await expect
			.element(
				screen.getByText(
					'The link may have expired or been used already. Sign in again from the sky.'
				)
			)
			.toBeVisible();
		await screen.getByRole('button', { name: 'Back to the sky' }).click();
		expect(onBack).toHaveBeenCalledOnce();
	});

	it('says when Google did not finish', async () => {
		const screen = await render(AuthScreen, { failed: 'google', onBack: () => {} });
		await expect
			.element(screen.getByRole('heading', { level: 1 }))
			.toHaveTextContent('Google sign-in did not finish.');
		await expect
			.element(screen.getByText('You can try again from the sky, or sign in with an email link.'))
			.toBeVisible();
	});
});
