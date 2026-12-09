import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import NoteThread from './NoteThread.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	placeName: 'Vega',
	card: {
		id: 'a',
		who: 'Aina',
		hue: 200,
		mine: false,
		meta: '@aina · 2h',
		text: 'Saw this one from a rooftop in Ipoh.',
		photo: null,
		links: [],
		replies: 2,
		arrived: false
	},
	replies: [
		{
			id: 'r1',
			who: 'Daniel',
			hue: 330,
			mine: false,
			when: '1h',
			text: 'Ipoh rooftops are the best.'
		},
		{ id: 'r2', who: 'You', hue: 40, mine: true, when: 'just now', text: 'Same here.' }
	],
	linkedFrom: [
		{
			id: 'note:far',
			title: "Daniel's note on Altair",
			sub: '“The other end.”',
			mark: 'link' as const,
			icon: 'link' as const
		}
	],
	onBack: vi.fn(),
	onLink: vi.fn(),
	onOpenLink: vi.fn(),
	onMoreReplies: vi.fn(),
	onOpenLinked: vi.fn(),
	onSend: vi.fn(),
	...over
});

describe('NoteThread', () => {
	it('shows the note, its replies oldest first, and the notes that link to it', async () => {
		const screen = await render(NoteThread, props());
		await expect.element(screen.getByRole('region', { name: 'A note on Vega' })).toBeVisible();
		await expect.element(screen.getByText('Note on Vega')).toHaveClass('sk-eyebrow');
		await expect.element(screen.getByRole('heading', { level: 2, name: 'Aina' })).toBeVisible();
		const replies = [...document.querySelectorAll('.sk-reply__text')].map((n) => n.textContent);
		expect(replies).toEqual(['Ipoh rooftops are the best.', 'Same here.']);
		// the reply box is the way to reply here: the card has Link only
		await expect
			.element(screen.getByRole('button', { name: 'Reply', exact: true }))
			.toHaveAttribute('type', 'submit');
		await screen.getByRole('button', { name: /Daniel's note on Altair/ }).click();
		expect(screen.getByText('Linked from').element()).toBeTruthy();
	});

	it('goes back, and opens a note that links here', async () => {
		const p = props();
		const screen = await render(NoteThread, p);
		await screen.getByRole('button', { name: 'Back' }).click();
		await screen.getByRole('button', { name: /Daniel's note on Altair/ }).click();
		expect(p.onBack).toHaveBeenCalledOnce();
		expect(p.onOpenLinked).toHaveBeenCalledWith('note:far');
	});

	it('sends a reply with Enter or Reply, and says what went wrong', async () => {
		const p = props({ sendError: 'That reply is 281 characters. Replies can be up to 280.' });
		const screen = await render(NoteThread, p);
		const box = screen.getByRole('textbox', { name: 'Reply to Aina' });
		await userEvent.type(box, 'Same here{Enter}');
		expect(p.onSend).toHaveBeenCalledOnce();
		await expect.element(box).toHaveAttribute('aria-invalid', 'true');
		expect(screen.getByRole('alert').element().textContent).toContain('Replies can be up to 280.');
	});
});

describe('NoteThread on a removed note (3.10)', () => {
	const removed = {
		id: 'a',
		who: '',
		hue: 0,
		mine: false,
		meta: '',
		text: '',
		photo: null,
		links: [],
		replies: 2,
		arrived: false,
		removed: true
	};

	it('titles it Note on the place, shows its replies, and says replies are closed', async () => {
		const screen = await render(NoteThread, props({ card: removed }));
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Note on Vega' }))
			.toBeVisible();
		expect(document.querySelector('.sk-panel__titles .sk-eyebrow')).toBeNull();
		await expect.element(screen.getByRole('article', { name: 'Removed note' })).toBeVisible();
		expect(document.querySelectorAll('.sk-reply')).toHaveLength(2);
		await expect.element(screen.getByText('Replies are closed.')).toHaveClass('sk-panel__closed');
		expect(screen.container.querySelector('form')).toBeNull();
		expect(screen.container.querySelector('input')).toBeNull();
		expect(document.querySelector('.sk-note__act--link')).toBeNull();
		expect(document.querySelector('.sk-note__more')).toBeNull();
	});
});

describe('NoteThread on your note', () => {
	it('has More, which asks to delete it', async () => {
		const onMore = vi.fn();
		const screen = await render(
			NoteThread,
			props({ card: { ...props().card, who: 'You', mine: true }, onMore })
		);
		await screen.getByRole('button', { name: 'More' }).click();
		expect(onMore).toHaveBeenCalledOnce();
	});
});
