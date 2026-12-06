import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LetterCard from './LetterCard.svelte';

describe('LetterCard', () => {
	it('shows a sealed letter: the lock seal, who, and when it opens', async () => {
		const screen = await render(LetterCard, {
			seal: 'sealed',
			title: 'From Siti',
			when: 'Opens 1 Jan 2027'
		});
		const card = screen.getByRole('article', { name: 'From Siti' });
		await expect.element(card).toHaveClass('sk-letter');
		await expect.element(screen.getByText('Opens 1 Jan 2027')).toHaveClass('sk-letter__when');
		expect(card.element().querySelector('.sk-letter__seal svg')).not.toBeNull();
		expect(card.element().querySelector('.sk-letter__text')).toBeNull();
	});

	it('shows an opened letter with its words, photo and actions', async () => {
		const screen = await render(LetterCard, {
			seal: 'opened',
			title: 'From Daniel',
			when: 'Sealed 6 Sep 2026 · opened today',
			text: 'Three months since we parked at Altair.\nStill there?',
			photo: { src: '/pic.png', alt: 'Photo by Daniel' },
			children: createRawSnippet(() => ({ render: () => '<button>Write back</button>' }))
		});
		await expect.element(screen.getByText(/Three months/)).toHaveClass('sk-letter__text');
		await expect
			.element(screen.getByRole('img', { name: 'Photo by Daniel' }))
			.toHaveClass('sk-note__photo');
		await expect.element(screen.getByRole('button', { name: 'Write back' })).toBeVisible();
	});
});
