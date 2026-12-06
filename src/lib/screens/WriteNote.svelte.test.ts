import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import WriteNote from './WriteNote.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	placeName: 'Vega',
	left: 280,
	canPost: true,
	onClose: vi.fn(),
	onLink: vi.fn(),
	onRemoveLink: vi.fn(),
	onPickPhoto: vi.fn(),
	onRemovePhoto: vi.fn(),
	onPost: vi.fn(),
	...over
});

describe('WriteNote', () => {
	it('heads with where the note goes, and says who can read it without promising removal', async () => {
		const screen = await render(WriteNote, props());
		await expect
			.element(screen.getByRole('region', { name: 'Write a note' }))
			.toHaveClass('sk-panel--full');
		await expect.element(screen.getByText('On Vega')).toHaveClass('sk-eyebrow--gold');
		await expect
			.element(screen.getByText('Everyone who flies past Vega can read it.'))
			.toBeVisible();
		await expect.element(screen.getByText('One photo, up to 10 MB')).toBeVisible();
		expect(document.body.textContent).not.toMatch(/remove/i);
	});

	it('counts what is left, gold near the limit and past it', async () => {
		const screen = await render(WriteNote, props({ left: 12 }));
		await expect.element(screen.getByText('12 left')).toHaveClass('sk-composer__count--near');
		await screen.unmount();
		const over = await render(WriteNote, props({ left: -4, canPost: false }));
		await expect.element(over.getByText('4 over')).toHaveClass('sk-composer__count--near');
		await expect.element(over.getByRole('button', { name: 'Post note' })).toBeDisabled();
	});

	it('picks a photo from a file of the kinds it takes', async () => {
		const p = props();
		const screen = await render(WriteNote, p);
		const input = document.querySelector('input[type="file"]') as HTMLInputElement;
		expect(input.accept).toBe('.jpg,.jpeg,.png,.webp,.heic');
		await userEvent.upload(input, new File(['x'], 'IMG_2041.jpg', { type: 'image/jpeg' }));
		expect((p.onPickPhoto.mock.calls[0][0] as File).name).toBe('IMG_2041.jpg');
		await screen.getByRole('button', { name: 'Post note' }).click();
		expect(p.onPost).toHaveBeenCalledOnce();
	});

	it('shows a photo it cannot take, in words, and will not post', async () => {
		const screen = await render(
			WriteNote,
			props({
				canPost: false,
				photo: {
					thumb: '',
					name: 'DSC_0193.heic',
					size: '14.2 MB',
					error: 'That photo is 14.2 MB. Photos can be up to 10 MB.'
				}
			})
		);
		expect(document.querySelector('.sk-attach--error')).not.toBeNull();
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('That photo is 14.2 MB. Photos can be up to 10 MB.');
		await expect.element(screen.getByRole('button', { name: 'Post note' })).toBeDisabled();
	});

	it('shows its link with a way to take it off, and opens Link', async () => {
		const p = props({ link: 'Altair' });
		const screen = await render(WriteNote, p);
		expect(document.querySelector('.sk-linkref')?.textContent).toBe('Links to Altair');
		await screen.getByRole('button', { name: 'Take the link off' }).click();
		await screen.getByRole('button', { name: 'Link', exact: true }).click();
		expect([p.onRemoveLink.mock.calls.length, p.onLink.mock.calls.length]).toEqual([1, 1]);
	});

	it('is busy while posting, and says why a note did not post', async () => {
		const p = props({
			posting: true,
			error: 'You can leave 5 notes a day. The next one can go up at 9:00 AM.'
		});
		const screen = await render(WriteNote, p);
		const post = screen.getByRole('button', { name: 'Posting' });
		await expect.element(post).toHaveAttribute('aria-busy', 'true');
		(post.element() as HTMLElement).click();
		expect(p.onPost).not.toHaveBeenCalled();
		await expect.element(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
		expect(screen.getByRole('alert').element().textContent).toContain(
			'The next one can go up at 9:00 AM.'
		);
	});
});
