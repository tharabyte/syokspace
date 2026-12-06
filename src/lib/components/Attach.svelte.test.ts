import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Attach from './Attach.svelte';

describe('Attach', () => {
	it('shows the picked photo, its size, and takes it off', async () => {
		const onRemove = vi.fn();
		const screen = await render(Attach, {
			thumb: '',
			name: 'IMG_2041.jpg',
			size: '2.1 MB',
			removeLabel: 'Take the photo off',
			onRemove
		});
		await expect.element(screen.getByText('IMG_2041.jpg')).toHaveClass('sk-attach__name');
		await expect.element(screen.getByText('2.1 MB')).toHaveClass('sk-attach__size');
		expect(screen.container.querySelector('.sk-attach--error')).toBeNull();
		await screen.getByRole('button', { name: 'Take the photo off' }).click();
		expect(onRemove).toHaveBeenCalledOnce();
	});

	it('shows an empty thumbnail for a file this browser cannot draw', async () => {
		const screen = await render(Attach, {
			thumb: 'data:image/heic;base64,AAAA',
			name: 'DSC_0193.heic',
			size: '14.2 MB',
			removeLabel: 'Take the photo off',
			onRemove: () => {}
		});
		await expect.poll(() => screen.container.querySelector('img')).toBeNull();
		expect(screen.container.querySelector('span.sk-attach__thumb')).not.toBeNull();
	});

	it('is tinted when the photo cannot go on the note', async () => {
		const screen = await render(Attach, {
			thumb: '',
			name: 'DSC_0193.heic',
			size: '14.2 MB',
			error: true,
			removeLabel: 'Take the photo off',
			onRemove: () => {}
		});
		expect(screen.container.querySelector('.sk-attach')!.classList).toContain('sk-attach--error');
	});
});
