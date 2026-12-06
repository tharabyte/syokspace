import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Avatar from './Avatar.svelte';

describe('Avatar', () => {
	it('shows the first letter of the name in its colour, hidden from screen readers', async () => {
		const screen = await render(Avatar, { name: 'rin tan', hue: 220 });
		const avatar = screen.container.querySelector('.sk-avatar') as HTMLElement;
		expect(avatar.textContent?.trim()).toBe('R');
		expect(avatar.style.getPropertyValue('--h')).toBe('220');
		expect(avatar.getAttribute('aria-hidden')).toBe('true');
		expect(avatar.className).not.toMatch(/sk-avatar--(lg|sm|me)/);
	});

	it('is large and ringed for you', async () => {
		const screen = await render(Avatar, { name: 'Ásta', hue: 40, size: 'lg', me: true });
		const avatar = screen.container.querySelector('.sk-avatar') as HTMLElement;
		expect(avatar.classList).toContain('sk-avatar--lg');
		expect(avatar.classList).toContain('sk-avatar--me');
		expect(avatar.textContent?.trim()).toBe('Á');
	});
});
