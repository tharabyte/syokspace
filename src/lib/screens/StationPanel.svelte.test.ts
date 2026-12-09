import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import StationPanel from './StationPanel.svelte';
import type { CardModel } from './types.ts';

const card = (id: string): CardModel => ({
	id,
	who: 'Mei',
	hue: 150,
	mine: false,
	meta: '@mei · 20m',
	text: `Note ${id}`,
	photo: null,
	links: [],
	replies: 0,
	arrived: false
});

const people = [
	{ id: 'rin', name: 'Rin', handle: 'rin', hue: 40, me: true, role: 'founder' as const },
	{ id: 'siti', name: 'Siti', handle: 'siti', hue: 270, me: false, role: 'member' as const },
	{ id: 'kairi', name: 'Kairi', handle: 'kairi', hue: 90, me: false, role: 'invited' as const }
];

const props = (over: Record<string, unknown> = {}) => ({
	name: 'Rooftop watchers',
	eyebrow: 'Station beside Vega',
	faces: [
		{ name: 'Rin', hue: 40 },
		{ name: 'Siti', hue: 270 }
	],
	youKeepIt: true,
	tab: 'notes' as const,
	letters: [],
	board: { loading: false, error: null, cards: [card('a'), card('b')] },
	people: { loading: false, error: null, rows: people },
	invite: { options: [], error: null, busy: false },
	canWrite: true,
	canLeave: false,
	onTab: vi.fn(),
	onInviteQuery: vi.fn(),
	onInvitePick: vi.fn(),
	onOpenLetter: vi.fn(),
	onWriteBack: vi.fn(),
	onMore: vi.fn(),
	onRetry: vi.fn(),
	onClose: vi.fn(),
	onWrite: vi.fn(),
	onReply: vi.fn(),
	onLink: vi.fn(),
	onOpenLink: vi.fn(),
	onOpenPerson: vi.fn(),
	onLeave: vi.fn(),
	...over
});

describe('StationPanel', () => {
	it('has Fly here in its foot while you are away, for anyone who has it open', async () => {
		const onFlyHere = vi.fn();
		const screen = await render(
			StationPanel,
			props({ canWrite: false, invite: null, youKeepIt: false, onFlyHere })
		);
		await screen.getByRole('button', { name: 'Fly here' }).click();
		expect(onFlyHere).toHaveBeenCalledOnce();
		const there = await render(StationPanel, props());
		expect(there.container.querySelectorAll('[aria-label="Fly here"]')).toHaveLength(0);
		await expect
			.element(there.getByRole('button', { name: 'Write in this station' }))
			.toBeVisible();
	});

	it('heads with the place it sits beside and its name, a few faces, never a count', async () => {
		const screen = await render(StationPanel, props());
		const panel = screen.getByRole('region', { name: 'Rooftop watchers' });
		await expect.element(panel).toHaveClass('sk-panel--tall');
		await expect.element(screen.getByText('Station beside Vega')).toHaveClass('sk-eyebrow');
		await expect
			.element(screen.getByRole('heading', { level: 2, name: 'Rooftop watchers' }))
			.toHaveClass('sk-name');
		await expect
			.element(screen.getByRole('img', { name: 'People in Rooftop watchers' }))
			.toHaveClass('sk-faces');
		await expect.element(screen.getByText('You keep it')).toHaveClass('sk-role');
		expect(panel.element().querySelector('.sk-station__mark')).not.toBeNull();
		expect(screen.getByRole('button', { name: 'Share' }).elements()).toHaveLength(0);
	});

	it('shows its board under Notes, with Write in this station for its people', async () => {
		const p = props();
		const screen = await render(StationPanel, p);
		const board = screen.getByRole('tabpanel', { name: 'Notes' });
		expect(board.getByRole('article').all()).toHaveLength(2);
		await screen.getByRole('button', { name: 'Write in this station' }).click();
		expect(p.onWrite).toHaveBeenCalledOnce();
	});

	it('has no Write and no Invite for someone not in it', async () => {
		const screen = await render(
			StationPanel,
			props({ canWrite: false, invite: null, youKeepIt: false })
		);
		expect(screen.getByRole('button', { name: 'Write in this station' }).elements()).toHaveLength(
			0
		);
		expect(screen.getByRole('button', { name: 'Invite' }).elements()).toHaveLength(0);
		expect(screen.getByText('You keep it').elements()).toHaveLength(0);
	});

	it('Invite opens People', async () => {
		const p = props();
		const screen = await render(StationPanel, p);
		await screen.getByRole('button', { name: 'Invite' }).click();
		expect(p.onTab).toHaveBeenCalledWith('people');
	});

	it('lists its people under People: the founder keeps it, the invited marked', async () => {
		const p = props({ tab: 'people' });
		const screen = await render(StationPanel, p);
		const list = screen.getByRole('tabpanel', { name: 'People' });
		await expect
			.element(list.getByRole('button', { name: /Rin/ }).getByText('Keeps it'))
			.toHaveClass('sk-role');
		await expect
			.element(list.getByRole('button', { name: /Kairi/ }).getByText('Invited'))
			.toHaveClass('sk-row__end');
		await list.getByRole('button', { name: /Siti/ }).click();
		expect(p.onOpenPerson).toHaveBeenCalledWith('siti');
		expect(screen.getByText('You keep it').elements()).toHaveLength(0);
	});

	it('invites from a searchable picker, for the founder', async () => {
		const p = props({
			tab: 'people',
			invite: {
				options: [{ id: 'mei', title: 'Mei', sub: '@mei', person: { name: 'Mei', hue: 150 } }],
				error: null,
				busy: false
			}
		});
		const screen = await render(StationPanel, p);
		await screen.getByRole('button', { name: /^Invite/ }).click();
		await screen.getByRole('combobox', { name: 'Search people' }).fill('me');
		expect(p.onInviteQuery).toHaveBeenLastCalledWith('me');
		await screen.getByRole('option', { name: /Mei/ }).click();
		expect(p.onInvitePick).toHaveBeenCalledWith('mei');
	});

	it('lets a member leave, quietly', async () => {
		const p = props({ tab: 'people', canLeave: true, invite: null, youKeepIt: false });
		const screen = await render(StationPanel, p);
		await screen.getByRole('button', { name: 'Leave station' }).click();
		expect(p.onLeave).toHaveBeenCalledOnce();
	});

	it('shows a letter for you at the top of its board: sealed before its day, Open it on its day', async () => {
		const p = props({
			letters: [
				{
					id: 'l1',
					seal: 'sealed',
					title: 'A letter for you from Siti',
					when: 'Sealed 6 Dec 2026 · opens 1 Jan 2027',
					ready: false,
					here: true,
					opening: false,
					error: null
				},
				{
					id: 'l2',
					seal: 'sealed',
					title: 'A letter for you from Daniel',
					when: 'Sealed 6 Sep 2026 · opens today',
					ready: true,
					here: true,
					opening: false,
					error: null
				}
			]
		});
		const screen = await render(StationPanel, p);
		const sealed = screen.getByRole('article', { name: 'A letter for you from Siti' });
		expect(sealed.getByRole('button').elements()).toHaveLength(0);
		const ready = screen.getByRole('article', { name: 'A letter for you from Daniel' });
		const open = ready.getByRole('button', { name: 'Open it' });
		await expect.element(open).toHaveClass('sk-btn--primary');
		// one primary at a time: Write in this station steps back while Open it shows
		await expect
			.element(screen.getByRole('button', { name: 'Write in this station' }))
			.toHaveClass('sk-btn--ghost');
		await open.click();
		expect(p.onOpenLetter).toHaveBeenCalledWith('l2');
	});

	it('waits to open a letter until you are at the station', async () => {
		const screen = await render(
			StationPanel,
			props({
				letters: [
					{
						id: 'l2',
						seal: 'sealed',
						title: 'A letter for you from Daniel',
						when: 'Sealed 6 Sep 2026 · opens today',
						ready: true,
						here: false,
						opening: false,
						error: null
					}
				]
			})
		);
		const ready = screen.getByRole('article', { name: 'A letter for you from Daniel' });
		expect(ready.getByRole('button').elements()).toHaveLength(0);
		await expect.element(ready.getByText('Opens when you arrive')).toHaveClass('sk-quiet');
		await expect
			.element(screen.getByRole('button', { name: 'Write in this station' }))
			.toHaveClass('sk-btn--primary');
	});

	it('shows its board once its people are read too, so every name is known', async () => {
		const screen = await render(
			StationPanel,
			props({ people: { loading: true, error: null, rows: [] } })
		);
		expect(screen.getByRole('article').elements()).toHaveLength(0);
		await expect.element(screen.getByText('Finding the notes here')).toBeVisible();
	});

	it('shows an opened letter with its words and Write back', async () => {
		const p = props({
			letters: [
				{
					id: 'l2',
					seal: 'opened',
					title: 'From Daniel',
					when: 'Sealed 6 Sep 2026 · opened today',
					text: 'Still there? I am.',
					ready: true,
					opening: false,
					error: null
				}
			]
		});
		const screen = await render(StationPanel, p);
		await expect.element(screen.getByText('Still there? I am.')).toHaveClass('sk-letter__text');
		await screen.getByRole('button', { name: 'Write back' }).click();
		expect(p.onWriteBack).toHaveBeenCalledWith('l2');
	});
});

describe('StationPanel, Hand over this station (6.5)', () => {
	it('sits at the foot of People, after a divider, for its keeper', async () => {
		const onHandOver = vi.fn();
		const screen = await render(StationPanel, props({ tab: 'people', onHandOver }));
		const row = screen.getByRole('button', { name: /Hand over this station/ });
		await expect.element(row).toBeVisible();
		expect(row.element().querySelector('.sk-row__sub')?.textContent).toBe(
			'Give it to a member. You stay in it.'
		);
		expect(row.element().previousElementSibling?.classList.contains('sk-divider')).toBe(true);
		expect(row.element().querySelector('.sk-row__mark--station svg')).not.toBeNull();
		await row.click();
		expect(onHandOver).toHaveBeenCalledOnce();
	});

	it('is not there without onHandOver, nor on Notes', async () => {
		await render(StationPanel, props({ tab: 'people' }));
		const notes = await render(StationPanel, props({ tab: 'notes', onHandOver: vi.fn() }));
		expect(notes.getByRole('button', { name: /Hand over this station/ }).elements()).toHaveLength(
			0
		);
		expect(document.querySelectorAll('.sk-divider')).toHaveLength(0);
	});
});
