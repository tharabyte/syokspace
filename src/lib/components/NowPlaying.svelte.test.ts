import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import NowPlaying from './NowPlaying.svelte';

describe('NowPlaying', () => {
	it('names the track and who made it, and Next skips', async () => {
		const onNext = vi.fn();
		const screen = await render(NowPlaying, { title: 'Somnium', author: 'Adiutorium', onNext });
		const playing = screen.getByRole('group', { name: 'Now playing' });
		await expect.element(playing).toHaveClass('sk-playing');
		expect(playing.element().querySelector('.sk-playing__track')?.textContent).toBe(
			'Somnium · Adiutorium'
		);
		await expect.element(screen.getByText('Somnium')).toHaveProperty('tagName', 'B');
		const next = screen.getByRole('button', { name: 'Next' });
		await expect.element(next).toHaveClass('sk-btn--quiet');
		await next.click();
		expect(onNext).toHaveBeenCalledOnce();
	});
});
