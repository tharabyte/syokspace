import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import LettersPanel from './LettersPanel.svelte';

const received = [
	{
		id: 'l1',
		seal: 'sealed' as const,
		state: 'sealed' as const,
		title: 'From Siti',
		when: 'Opens 1 Jan 2027',
		station: 'Rooftop watchers'
	},
	{
		id: 'l2',
		seal: 'sealed' as const,
		state: 'ready' as const,
		title: 'From Mei',
		when: 'Its day has come',
		station: 'Rooftop watchers'
	},
	{
		id: 'l3',
		seal: 'opened' as const,
		state: 'opened' as const,
		title: 'From Daniel',
		when: 'Sealed 6 Sep 2026 · opened today',
		text: 'Three months since we parked at Altair.',
		photo: { src: '/p.png', alt: 'Photo by Daniel' },
		station: 'Ipoh nights'
	}
];

const props = (over: Record<string, unknown> = {}) => ({
	received: { loading: false, error: null, letters: received },
	sent: [{ id: 's1', title: 'To Mei', sub: 'Opens 14 Feb 2027' }],
	onFlyTo: vi.fn(),
	onOpen: vi.fn(),
	onWriteBack: vi.fn(),
	onOpenSent: vi.fn(),
	onWrite: vi.fn(),
	onRetry: vi.fn(),
	onClose: vi.fn(),
	...over
});

describe('LettersPanel', () => {
	it('heads with who can open letters', async () => {
		const screen = await render(LettersPanel, props());
		await expect.element(screen.getByRole('region', { name: 'Letters' })).toBeVisible();
		await expect.element(screen.getByRole('heading', { level: 2, name: 'Letters' })).toBeVisible();
		await expect
			.element(screen.getByText('Only the person they are for can open them.'))
			.toBeVisible();
	});

	it('shows a sealed letter with no button, and one whose day has come with Fly to its station', async () => {
		const p = props();
		const screen = await render(LettersPanel, p);
		const sealed = screen.getByRole('article', { name: 'From Siti' });
		await expect.element(sealed.getByText('Opens 1 Jan 2027')).toBeVisible();
		expect(sealed.getByRole('button').elements()).toHaveLength(0);
		const ready = screen.getByRole('article', { name: 'From Mei' });
		await ready.getByRole('button', { name: 'Fly to Rooftop watchers' }).click();
		expect(p.onFlyTo).toHaveBeenCalledWith('l2');
	});

	it('opens a letter here when its station is one you can no longer reach', async () => {
		const p = props({
			received: {
				loading: false,
				error: null,
				letters: [
					{
						id: 'l4',
						seal: 'sealed',
						state: 'ready',
						title: 'From Siti',
						when: 'At a station you left · its day has come',
						station: 'a station you left',
						away: true,
						opening: false,
						error: null
					}
				]
			}
		});
		const screen = await render(LettersPanel, p);
		const letter = screen.getByRole('article', { name: 'From Siti' });
		expect(letter.getByRole('button', { name: /^Fly to/ }).elements()).toHaveLength(0);
		await letter.getByRole('button', { name: 'Open it' }).click();
		expect(p.onOpen).toHaveBeenCalledWith('l4');
	});

	it('shows an opened letter with its words, photo and Write back', async () => {
		const p = props();
		const screen = await render(LettersPanel, p);
		const opened = screen.getByRole('article', { name: 'From Daniel' });
		await expect.element(opened.getByText('Three months since we parked at Altair.')).toBeVisible();
		await expect.element(opened.getByRole('img', { name: 'Photo by Daniel' })).toBeVisible();
		await opened.getByRole('button', { name: 'Write back' }).click();
		expect(p.onWriteBack).toHaveBeenCalledWith('l3');
	});

	it('lists what you sent, each opening it', async () => {
		const p = props();
		const screen = await render(LettersPanel, p);
		const sent = screen.getByRole('region', { name: 'Sent' });
		const row = sent.getByRole('button', { name: /To Mei/ });
		await expect.element(row.getByText('Opens 14 Feb 2027')).toBeVisible();
		expect(row.element().querySelector('.sk-row__mark--letter')).not.toBeNull();
		await row.click();
		expect(p.onOpenSent).toHaveBeenCalledWith('s1');
	});

	it('writes a letter from its foot', async () => {
		const p = props();
		const screen = await render(LettersPanel, p);
		await screen.getByRole('button', { name: 'Write a letter' }).click();
		expect(p.onWrite).toHaveBeenCalledOnce();
	});

	it('says when there are none yet', async () => {
		const screen = await render(
			LettersPanel,
			props({ received: { loading: false, error: null, letters: [] }, sent: [] })
		);
		await expect.element(screen.getByText('No letters yet.')).toBeVisible();
	});
});
