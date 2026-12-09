import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import NoteCard from './NoteCard.svelte';

const aina = () => ({
	who: 'Aina',
	hue: 200,
	meta: '@aina · 2h',
	text: 'Saw this one from a rooftop in Ipoh.\nDid not know it had a name.'
});

describe('NoteCard', () => {
	it('shows who wrote it in their colour, when, and the words with their line breaks', async () => {
		const screen = await render(NoteCard, aina());
		const card = screen.getByRole('article');
		await expect.element(card).toHaveClass('sk-note');
		await expect.element(card).not.toHaveClass('sk-note--mine');
		await expect.element(screen.getByText('Aina', { exact: true })).toHaveClass('sk-note__who');
		await expect.element(screen.getByText('@aina · 2h')).toHaveClass('sk-note__meta');
		const avatar = screen.container.querySelector('.sk-avatar') as HTMLElement;
		expect([avatar.textContent?.trim(), avatar.style.getPropertyValue('--h')]).toEqual([
			'A',
			'200'
		]);
		const text = screen.container.querySelector('.sk-note__text')!;
		expect(text.querySelectorAll('br')).toHaveLength(1);
		expect(text.textContent).toBe(
			'Saw this one from a rooftop in Ipoh.Did not know it had a name.'
		);
	});

	it('marks your own and one that just arrived', async () => {
		const screen = await render(NoteCard, { ...aina(), who: 'You', mine: true, arrived: true });
		const card = screen.getByRole('article');
		await expect.element(card).toHaveClass('sk-note--mine');
		await expect.element(card).toHaveClass('sk-note--arrived');
		expect(screen.container.querySelector('.sk-avatar')!.classList).toContain('sk-avatar--me');
	});

	it('shows its photo, named by who took it', async () => {
		const screen = await render(NoteCard, {
			...aina(),
			photo: { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', alt: 'Photo by Aina' }
		});
		await expect
			.element(screen.getByRole('img', { name: 'Photo by Aina' }))
			.toHaveClass('sk-note__photo');
	});

	it('names each link with its target in bold, and opens it', async () => {
		const onOpenLink = vi.fn();
		const screen = await render(NoteCard, {
			...aina(),
			links: ['Altair', "Daniel's note"],
			onOpenLink
		});
		const chip = screen.getByRole('button', { name: "Links to Daniel's note" });
		await expect.element(chip).toHaveClass('sk-linkref');
		expect(chip.element().querySelector('b')?.textContent).toBe("Daniel's note");
		await chip.click();
		expect(onOpenLink).toHaveBeenCalledWith(1);
	});

	it('replies, with how many there are when there are any, and links', async () => {
		const onReply = vi.fn();
		const onLink = vi.fn();
		const screen = await render(NoteCard, { ...aina(), replies: 3, onReply, onLink });
		const reply = screen.getByRole('button', { name: '3 replies' });
		await expect.element(reply).toHaveTextContent('3');
		await reply.click();
		await screen.getByRole('button', { name: 'Link', exact: true }).click();
		expect([onReply.mock.calls.length, onLink.mock.calls.length]).toEqual([1, 1]);
	});

	it('says Reply when there are none, and has no actions when given none', async () => {
		const withActions = await render(NoteCard, { ...aina(), replies: 0, onReply: () => {} });
		await expect
			.element(withActions.getByRole('button', { name: 'Reply' }))
			.toHaveTextContent('Reply');
		await withActions.unmount();
		const quoted = await render(NoteCard, aina());
		expect(quoted.container.querySelector('.sk-note__actions')).toBeNull();
	});

	it('opens the note from its words when it can be opened', async () => {
		const onOpen = vi.fn();
		const screen = await render(NoteCard, { ...aina(), onOpen });
		const words = screen.getByRole('button', { name: /Saw this one from a rooftop/ });
		const text = screen.container.querySelector('.sk-note__text')!;
		expect(text.querySelectorAll('br')).toHaveLength(1);
		await words.click();
		expect(onOpen).toHaveBeenCalledOnce();
	});

	it('shows a removed note with no writer, no time and no words but the line that says so', async () => {
		const screen = await render(NoteCard, { ...aina(), removed: true, onLink: vi.fn() });
		const card = screen.getByRole('article', { name: 'Removed note' });
		await expect.element(card).toHaveClass('sk-note', 'sk-note--removed');
		await expect.element(card).toHaveTextContent('This note was removed.');
		expect(screen.container.querySelector('.sk-note__head')).toBeNull();
		expect(screen.container.querySelector('.sk-avatar')).toBeNull();
		expect(screen.container.querySelector('.sk-note__photo')).toBeNull();
		await expect.element(screen.getByRole('button', { name: 'Link' })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'More' })).not.toBeInTheDocument();
	});

	it("keeps a removed note's reply count, and opens it from there", async () => {
		const onReply = vi.fn();
		const screen = await render(NoteCard, {
			...aina(),
			removed: true,
			replies: 2,
			onReply,
			onLink: vi.fn(),
			onMore: vi.fn()
		});
		await screen.getByRole('button', { name: '2 replies' }).click();
		expect(onReply).toHaveBeenCalledOnce();
		await expect.element(screen.getByRole('button', { name: 'More' })).not.toBeInTheDocument();
		await render(NoteCard, { removed: true, replies: 0, onReply });
		expect(document.querySelectorAll('.sk-note--removed .sk-note__actions')).toHaveLength(1);
	});

	it('has More at the end of its actions when given', async () => {
		const onMore = vi.fn();
		const screen = await render(NoteCard, { ...aina(), mine: true, onReply: vi.fn(), onMore });
		const more = screen.getByRole('button', { name: 'More' });
		await expect.element(more).toHaveClass('sk-note__act', 'sk-note__more');
		await more.click();
		expect(onMore).toHaveBeenCalledOnce();
	});
});

describe('NoteCard as a preview', () => {
	it('names a removed note as asked', async () => {
		const screen = await render(NoteCard, { removed: true, label: 'How it will show' });
		await expect.element(screen.getByRole('article', { name: 'How it will show' })).toBeVisible();
		expect(document.querySelector('.sk-note__actions')).toBeNull();
	});
});
