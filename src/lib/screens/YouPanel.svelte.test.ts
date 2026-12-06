import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import YouPanel from './YouPanel.svelte';

const updates = [
	{
		id: 'reply:r1',
		kind: 'reply' as const,
		title: 'Mei replied on Vega',
		sub: '\u201cTry Cameron Highlands.\u201d',
		end: '40m'
	},
	{
		id: 'note:n1',
		kind: 'note' as const,
		title: 'Aina wrote on Vega',
		sub: '\u201cSaw this one.\u201d',
		end: '2h'
	},
	{
		id: 'link:l1',
		kind: 'link' as const,
		title: 'Daniel linked your note',
		sub: 'From a note on Altair',
		end: '5h'
	}
];

const props = (over: Record<string, unknown> = {}) => ({
	name: 'Rin Tan',
	handle: 'rin_tan',
	hue: 220,
	tab: 'updates' as const,
	updates: { loading: false, error: null, rows: updates },
	notes: { loading: false, error: null, rows: [] },
	music: false,
	onTab: vi.fn(),
	onOpenUpdate: vi.fn(),
	onOpenNote: vi.fn(),
	onMoreNotes: vi.fn(),
	onRetry: vi.fn(),
	onMusic: vi.fn(),
	onClose: vi.fn(),
	onSignOut: vi.fn(),
	...over
});

describe('YouPanel', () => {
	it('heads with your mark, name and handle', async () => {
		const screen = await render(YouPanel, props());
		await expect.element(screen.getByRole('region', { name: 'You' })).toBeVisible();
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Rin Tan' }))
			.toHaveClass('sk-name');
		await expect.element(screen.getByText('@rin_tan')).toBeVisible();
		const avatar = document.querySelector('.sk-avatar') as HTMLElement;
		expect(avatar.classList).toContain('sk-avatar--lg');
		expect(avatar.classList).toContain('sk-avatar--me');
		expect(avatar.textContent?.trim()).toBe('R');
		expect(avatar.style.getPropertyValue('--h')).toBe('220');
	});

	it('signs out and closes', async () => {
		const p = props();
		const screen = await render(YouPanel, p);
		await screen.getByRole('button', { name: 'Sign out' }).click();
		expect(p.onSignOut).toHaveBeenCalledOnce();
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(p.onClose).toHaveBeenCalledOnce();
	});

	it('is busy while signing out and says when it did not finish', async () => {
		const p = props();
		const screen = await render(YouPanel, {
			...p,
			signingOut: true,
			error: 'Signing out did not finish. Try again.'
		});
		const button = screen.getByRole('button', { name: 'Sign out' });
		await expect.element(button).toHaveAttribute('aria-busy', 'true');
		(button.element() as HTMLElement).click();
		expect(p.onSignOut).not.toHaveBeenCalled();
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('Signing out did not finish. Try again.');
	});

	it('lists updates under the Updates tab, each opening what it is about', async () => {
		const p = props();
		const screen = await render(YouPanel, p);
		await expect
			.element(screen.getByRole('tab', { name: 'Updates' }))
			.toHaveAttribute('aria-selected', 'true');
		const list = screen.getByRole('tabpanel', { name: 'Updates' });
		const rows = list.getByRole('button').all();
		expect(
			rows.map((r) => (r.element() as HTMLElement).querySelector('.sk-row__title')?.textContent)
		).toEqual(['Mei replied on Vega', 'Aina wrote on Vega', 'Daniel linked your note']);
		const marks = [...document.querySelectorAll('.sk-row__mark')].map((m) => m.className);
		expect(marks[0]).toContain('sk-row__mark--reply');
		expect(marks[1]).toContain('sk-row__mark--star');
		expect(marks[2]).toContain('sk-row__mark--link');
		await rows[1].click();
		expect(p.onOpenUpdate).toHaveBeenCalledWith('note:n1');
	});

	it('says what shows in Updates when there is nothing yet', async () => {
		const screen = await render(
			YouPanel,
			props({ updates: { loading: false, error: null, rows: [] } })
		);
		await expect.element(screen.getByText('Nothing new yet.')).toBeVisible();
	});

	it('shows your notes under Your notes, with more when there are more', async () => {
		const p = props({
			tab: 'notes',
			notes: {
				loading: false,
				error: null,
				rows: [{ id: 'n1', title: 'Vega', sub: '\u201cHello\u201d', end: '1d' }]
			},
			moreNotes: true
		});
		const screen = await render(YouPanel, p);
		const list = screen.getByRole('tabpanel', { name: 'Your notes' });
		await list.getByRole('button', { name: /Vega/ }).click();
		expect(p.onOpenNote).toHaveBeenCalledWith('n1');
		await screen.getByRole('button', { name: 'More notes' }).click();
		expect(p.onMoreNotes).toHaveBeenCalledOnce();
	});

	it('switches tabs', async () => {
		const p = props();
		const screen = await render(YouPanel, p);
		await screen.getByRole('tab', { name: 'Your notes' }).click();
		expect(p.onTab).toHaveBeenCalledWith('notes');
	});

	it('says when a list did not load, with Try again', async () => {
		const p = props({ updates: { loading: false, error: 'Updates did not load.', rows: [] } });
		const screen = await render(YouPanel, p);
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Updates did not load.');
		await screen.getByRole('button', { name: 'Try again' }).click();
		expect(p.onRetry).toHaveBeenCalledOnce();
	});

	it('has Music under Settings, on or off', async () => {
		const p = props({ music: true });
		const screen = await render(YouPanel, p);
		await expect.element(screen.getByText('Settings')).toHaveClass('sk-eyebrow');
		const music = screen.getByRole('switch', { name: 'Music' });
		await expect.element(music).toHaveAttribute('aria-checked', 'true');
		await music.click();
		expect(p.onMusic).toHaveBeenCalledWith(false);
	});
});
