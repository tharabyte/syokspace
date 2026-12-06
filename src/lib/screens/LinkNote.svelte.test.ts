import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LinkNote from './LinkNote.svelte';

const props = (over: Record<string, unknown> = {}) => ({
	targetName: "Aina's note",
	card: {
		id: 'a',
		who: 'Aina',
		hue: 200,
		mine: false,
		meta: 'on Vega · 2h',
		text: 'Saw this one from a rooftop in Ipoh.',
		photo: null,
		links: [],
		replies: 0,
		arrived: false
	},
	rows: [
		{
			id: 'note:m1',
			title: 'Your note on Deneb',
			sub: '“The swan’s tail.”',
			end: '3d',
			mark: 'star' as const,
			icon: 'place' as const
		}
	],
	onBack: vi.fn(),
	onCarry: vi.fn(),
	onPick: vi.fn(),
	...over
});

describe('LinkNote', () => {
	it('quotes the note, carries it to your next note, or links one you wrote', async () => {
		const p = props();
		const screen = await render(LinkNote, p);
		await expect
			.element(screen.getByRole('heading', { level: 2, name: "Link to Aina's note" }))
			.toBeVisible();
		await expect.element(screen.getByText('on Vega · 2h')).toBeVisible();
		expect(document.querySelector('.sk-note__actions')).toBeNull();
		await screen.getByRole('button', { name: 'Link my next note' }).click();
		await screen.getByRole('button', { name: /Your note on Deneb/ }).click();
		expect(p.onCarry).toHaveBeenCalledOnce();
		expect(p.onPick).toHaveBeenCalledWith('note:m1');
		await expect
			.element(screen.getByRole('searchbox', { name: 'Search your notes' }))
			.toBeVisible();
	});

	it('says when a search finds nothing, and a link refused', async () => {
		const screen = await render(
			LinkNote,
			props({ rows: [], query: 'zzz', error: 'Those two notes are already linked.' })
		);
		await expect.element(screen.getByText('Nothing found for zzz.')).toBeVisible();
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('Those two notes are already linked.');
	});
});
