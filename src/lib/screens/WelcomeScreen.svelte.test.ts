import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import WelcomeScreen from './WelcomeScreen.svelte';
import '#lib/styles/app.css';

/** A phone-sized box for the screen to fill, as the route's 100dvh would. */
function frame() {
	const box = document.createElement('div');
	box.style.cssText = 'width: 390px; height: 844px';
	document.body.append(box);
	return box;
}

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
		const screen = await render(WelcomeScreen, {
			target: frame(),
			props: { stars: 1, galaxies: 1, onStart, onSignIn }
		});
		await screen.getByRole('button', { name: 'Start flying' }).click();
		await screen.getByRole('button', { name: 'Sign in' }).click();
		expect(onStart).toHaveBeenCalledOnce();
		expect(onSignIn).toHaveBeenCalledOnce();
	});

	it('has no Sign in once you are signed in', async () => {
		const screen = await render(WelcomeScreen, { stars: 1, galaxies: 1, onStart: () => {} });
		await expect.element(screen.getByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
	});

	it('leaves Sign in reachable under the centred layer', async () => {
		const screen = await render(WelcomeScreen, {
			target: frame(),
			props: { stars: 1, galaxies: 1, onStart: () => {}, onSignIn: () => {} }
		});
		const button = screen.getByRole('button', { name: 'Sign in' }).element();
		const r = button.getBoundingClientRect();
		expect(button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))).toBe(
			true
		);
	});
});
