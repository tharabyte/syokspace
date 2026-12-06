import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import SignInDialog from './SignInDialog.svelte';

const handlers = () => ({
	onGoogle: vi.fn(),
	onSend: vi.fn(),
	onDifferentEmail: vi.fn(),
	onClose: vi.fn()
});

describe('SignInDialog, asking how', () => {
	it('offers Google, an email link, or flying on as a guest', async () => {
		const h = handlers();
		const screen = await render(SignInDialog, h);
		await expect
			.element(screen.getByRole('dialog', { name: 'Sign in to leave notes' }))
			.toBeVisible();
		await expect
			.element(
				screen.getByText(
					'Anyone can fly. Sign in to write, reply, and keep your path between visits.'
				)
			)
			.toBeVisible();
		const email = screen.getByRole('textbox', { name: 'Email' });
		await expect.element(email).toHaveAttribute('type', 'email');
		await expect.element(email).toHaveAttribute('placeholder', 'you@example.com');
		await expect.element(email).toHaveAccessibleDescription('We send a sign-in link. No password.');
		await expect.element(screen.getByText('or', { exact: true })).toBeVisible();

		await screen.getByRole('button', { name: 'Continue with Google' }).click();
		expect(h.onGoogle).toHaveBeenCalledOnce();
		await screen.getByRole('button', { name: 'Keep flying as a guest' }).click();
		expect(h.onClose).toHaveBeenCalledOnce();
	});

	it('sends the link to the address typed, from the button or Enter', async () => {
		const h = handlers();
		const screen = await render(SignInDialog, h);
		const email = screen.getByRole('textbox', { name: 'Email' });
		await email.fill(' rin@example.com ');
		await screen.getByRole('button', { name: 'Send me a link' }).click();
		expect(h.onSend).toHaveBeenLastCalledWith('rin@example.com');
		await email.click();
		await userEvent.keyboard('{Enter}');
		expect(h.onSend).toHaveBeenCalledTimes(2);
	});

	it('says so on the field when the address is not one, and sends nothing', async () => {
		const h = handlers();
		const screen = await render(SignInDialog, h);
		const email = screen.getByRole('textbox', { name: 'Email' });
		await email.fill('rin@example');
		await screen.getByRole('button', { name: 'Send me a link' }).click();
		expect(h.onSend).not.toHaveBeenCalled();
		await expect.element(email).toHaveAttribute('aria-invalid', 'true');
		await expect
			.element(email)
			.toHaveAccessibleDescription('That is not an email address. Check it, like you@example.com.');
	});

	it('is busy while the link goes out', async () => {
		const screen = await render(SignInDialog, { ...handlers(), busy: true });
		const send = screen.getByRole('button', { name: 'Sending' });
		await expect.element(send).toHaveAttribute('aria-disabled', 'true');
		await expect.element(send).toHaveAttribute('aria-busy', 'true');
	});

	it('shows what went wrong', async () => {
		const screen = await render(SignInDialog, {
			...handlers(),
			error: 'You are offline. Check your connection and try again.'
		});
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('You are offline. Check your connection and try again.');
	});

	it('closes on its close button', async () => {
		const h = handlers();
		const screen = await render(SignInDialog, h);
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(h.onClose).toHaveBeenCalledOnce();
	});
});

describe('SignInDialog, once the link is sent', () => {
	it('says where it went, in bold, and what to do', async () => {
		const screen = await render(SignInDialog, { ...handlers(), sentTo: 'rin@example.com' });
		await expect.element(screen.getByRole('dialog', { name: 'Check your email' })).toBeVisible();
		await expect.element(screen.getByText('rin@example.com')).toHaveProperty('tagName', 'STRONG');
		await expect
			.element(screen.getByText(/We sent a sign-in link to/))
			.toHaveTextContent(
				'We sent a sign-in link to rin@example.com. Open it on this device and you are in.'
			);
		await expect
			.element(screen.getByText('Nothing yet? It can take a minute, and it may be in spam.'))
			.toBeVisible();
		await expect.element(screen.getByRole('textbox')).not.toBeInTheDocument();
	});

	it('sends it again, or goes back for another address', async () => {
		const h = handlers();
		const screen = await render(SignInDialog, { ...h, sentTo: 'rin@example.com' });
		await screen.getByRole('button', { name: 'Send it again' }).click();
		expect(h.onSend).toHaveBeenLastCalledWith('rin@example.com');
		await screen.getByRole('button', { name: 'Use a different email' }).click();
		expect(h.onDifferentEmail).toHaveBeenCalledOnce();
	});

	it('says another link went out', async () => {
		const screen = await render(SignInDialog, {
			...handlers(),
			sentTo: 'rin@example.com',
			resent: true
		});
		await expect
			.element(screen.getByRole('status'))
			.toHaveTextContent('We sent another link. It can take a minute, and it may be in spam.');
	});
});
