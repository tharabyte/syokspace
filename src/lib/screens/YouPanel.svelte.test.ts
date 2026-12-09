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
	stations: { loading: false, error: null, invitations: [], rows: [] },
	found: { line: 'Beside Vega, the star you are nearest', disabled: false },
	onTab: vi.fn(),
	onAccept: vi.fn(),
	onDecline: vi.fn(),
	onOpenStation: vi.fn(),
	onLetters: vi.fn(),
	onFound: vi.fn(),
	onOpenUpdate: vi.fn(),
	onOpenNote: vi.fn(),
	onMoreNotes: vi.fn(),
	onRetry: vi.fn(),
	onClose: vi.fn(),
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

	it('closes', async () => {
		const p = props();
		const screen = await render(YouPanel, p);
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(p.onClose).toHaveBeenCalledOnce();
	});

	// Fails if Settings, Music or Sign out come back under every tab: they live in Settings (9.1).
	it('has no Settings, Music or Sign out of its own', async () => {
		for (const tab of ['updates', 'notes', 'stations'] as const) {
			const screen = await render(YouPanel, props({ tab }));
			const you = screen.getByRole('region', { name: 'You' });
			await expect.element(you.getByRole('switch', { name: 'Music' })).not.toBeInTheDocument();
			await expect.element(you.getByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
			await expect.element(you.getByText('Settings', { exact: true })).not.toBeInTheDocument();
			await screen.unmount();
		}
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

	it('lists your replies among your notes, each opening the note it is on (3.12)', async () => {
		const p = props({
			tab: 'notes',
			notes: {
				loading: false,
				error: null,
				rows: [
					{
						id: 'reply:r1',
						mark: 'reply',
						icon: 'reply',
						title: 'Your reply to a removed note on Vega',
						sub: '\u201cIt\u2019s the bright one.\u201d',
						end: '20m'
					},
					{
						id: 'note:n1',
						mark: 'star',
						icon: 'place',
						title: 'Your note on Deneb',
						sub: '\u201cNight shift view.\u201d',
						end: '2d'
					}
				]
			}
		});
		const screen = await render(YouPanel, p);
		const list = screen.getByRole('tabpanel', { name: 'Your notes' });
		const reply = list.getByRole('button', { name: /Your reply to a removed note on Vega/ });
		expect(reply.element().querySelector('.sk-row__mark--reply')).not.toBeNull();
		expect(
			list
				.getByRole('button', { name: /Your note on Deneb/ })
				.element()
				.querySelector('.sk-row__mark--star')
		).not.toBeNull();
		await reply.click();
		expect(p.onOpenNote).toHaveBeenCalledWith('reply:r1');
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

	it('marks an invitation and a letter in Updates in their colours', async () => {
		const screen = await render(
			YouPanel,
			props({
				updates: {
					loading: false,
					error: null,
					rows: [
						{
							id: 'invite:roof',
							kind: 'invite',
							title: 'Siti invited you to Rooftop watchers',
							sub: 'Station beside Vega',
							end: '10m'
						},
						{
							id: 'letter:l1',
							kind: 'letter',
							title: 'A letter from Daniel at Rooftop watchers',
							sub: 'Its day has come. Open it there.',
							end: '30m'
						}
					]
				}
			})
		);
		const marks = [...document.querySelectorAll('.sk-row__mark')].map((m) => m.className);
		expect(marks[0]).toContain('sk-row__mark--station');
		expect(marks[1]).toContain('sk-row__mark--letter');
		await expect.element(screen.getByText('Its day has come. Open it there.')).toBeVisible();
	});

	describe('Stations', () => {
		const stations = {
			loading: false,
			error: null,
			invitations: [
				{
					id: 'roof',
					from: 'Siti',
					fromHue: 270,
					name: 'Rooftop watchers',
					sub: 'Beside Vega',
					faces: [{ name: 'Aina', hue: 190 }],
					busy: false
				}
			],
			rows: [
				{ id: 'night', name: 'Night shift', sub: 'Beside Deneb', keeps: true },
				{ id: 'haze', name: 'Haze watch', sub: 'Beside Sheliak', keeps: false }
			]
		};

		it('shows invitations first, to accept or decline', async () => {
			const p = props({ tab: 'stations', stations });
			const screen = await render(YouPanel, p);
			const invitation = screen.getByRole('group', { name: 'Invitation' });
			await expect.element(invitation).toHaveClass('sk-station');
			await expect.element(invitation.getByText('Rooftop watchers')).toBeVisible();
			await expect.element(invitation.getByText('Siti invited you')).toBeVisible();
			await invitation.getByRole('button', { name: 'Accept' }).click();
			expect(p.onAccept).toHaveBeenCalledWith('roof');
			await invitation.getByRole('button', { name: 'Decline' }).click();
			expect(p.onDecline).toHaveBeenCalledWith('roof');
		});

		it('lists your stations, the ones you keep marked, each opening its station', async () => {
			const p = props({ tab: 'stations', stations });
			const screen = await render(YouPanel, p);
			const night = screen.getByRole('button', { name: /Night shift/ });
			await expect.element(night.getByText('Keeps it')).toHaveClass('sk-role');
			expect(
				screen
					.getByRole('button', { name: /Haze watch/ })
					.element()
					.querySelector('.sk-role')
			).toBeNull();
			await night.click();
			expect(p.onOpenStation).toHaveBeenCalledWith('night');
		});

		it('opens Letters, and founds a station beside the star you are nearest', async () => {
			const p = props({ tab: 'stations', stations });
			const screen = await render(YouPanel, p);
			await screen.getByRole('button', { name: /Letters/ }).click();
			expect(p.onLetters).toHaveBeenCalledOnce();
			await expect.element(screen.getByText('Beside Vega, the star you are nearest')).toBeVisible();
			await screen.getByRole('button', { name: 'Found a station' }).click();
			expect(p.onFound).toHaveBeenCalledOnce();
		});

		it('says why a station cannot be founded here, and does not found one', async () => {
			const p = props({
				tab: 'stations',
				stations,
				found: { line: 'Fly close to a star to found a station beside it.', disabled: true }
			});
			const screen = await render(YouPanel, p);
			const button = screen.getByRole('button', { name: 'Found a station' });
			await expect.element(button).toHaveAttribute('aria-disabled', 'true');
			(button.element() as HTMLElement).click();
			expect(p.onFound).not.toHaveBeenCalled();
			await expect
				.element(screen.getByText('Fly close to a star to found a station beside it.'))
				.toBeVisible();
		});

		it('says when you have no stations yet', async () => {
			const screen = await render(
				YouPanel,
				props({
					tab: 'stations',
					stations: { loading: false, error: null, invitations: [], rows: [] }
				})
			);
			await expect.element(screen.getByText('No stations yet.')).toBeVisible();
		});
	});
});
