import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import WelcomeScreen from './WelcomeScreen.svelte';

describe('WelcomeScreen', () => {
	it('says where you are and what is out there', async () => {
		const screen = await render(WelcomeScreen, {
			stars: 109390,
			galaxies: 44052,
			onStart: () => {},
			onSignIn: () => {}
		});
		await expect
			.element(screen.getByRole('heading', { level: 1 }))
			.toHaveTextContent('The universe, as far as you want to fly.');
		await expect.element(screen.getByText('109,390')).toBeVisible();
		await expect.element(screen.getByText('44,052')).toBeVisible();
		await expect.element(screen.getByText('280', { exact: true })).toBeVisible();
	});

	it('starts flying and signs in', async () => {
		const onStart = vi.fn();
		const onSignIn = vi.fn();
		const screen = await render(WelcomeScreen, { stars: 1, galaxies: 1, onStart, onSignIn });
		await screen.getByRole('button', { name: 'Start flying' }).click();
		await screen.getByRole('button', { name: 'Sign in' }).click();
		expect(onStart).toHaveBeenCalledOnce();
		expect(onSignIn).toHaveBeenCalledOnce();
	});
});
