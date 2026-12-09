import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SettingsPanel from './SettingsPanel.svelte';

const me = {
	name: 'Rin',
	handle: 'rin',
	hue: 40,
	ship: 'Kestrel',
	watched: 'Vega, Altair, Rooftop watchers'
};

const props = (over: Record<string, unknown> = {}) => ({
	music: { on: true, title: 'Somnium', author: 'Adiutorium' },
	effects: false,
	muted: false,
	me,
	detail: 'auto' as const,
	software: false,
	linksOnArrive: true,
	mineOnArrive: false,
	onMusic: vi.fn(),
	onNext: vi.fn(),
	onEffects: vi.fn(),
	onUnmute: vi.fn(),
	onEdit: vi.fn(),
	onWatched: vi.fn(),
	onSignOut: vi.fn(),
	onDelete: vi.fn(),
	onSignIn: vi.fn(),
	onDetail: vi.fn(),
	onLinks: vi.fn(),
	onMine: vi.fn(),
	onControls: vi.fn(),
	onCredits: vi.fn(),
	onClose: vi.fn(),
	...over
});

describe('SettingsPanel', () => {
	it('is the Settings panel with Sound, You, Display and Help, in that order', async () => {
		const screen = await render(SettingsPanel, props());
		const panel = screen.getByRole('region', { name: 'Settings' });
		await expect.element(panel.getByRole('heading', { level: 2, name: 'Settings' })).toBeVisible();
		expect(
			panel
				.getByRole('heading', { level: 3 })
				.elements()
				.map((h) => h.textContent)
		).toEqual(['Sound', 'You', 'Display', 'Help']);
	});

	it('plays music with the track and Next under it, and switches the sound effects', async () => {
		const p = props();
		const screen = await render(SettingsPanel, p);
		const sound = screen.getByRole('region', { name: 'Sound' });
		await expect
			.element(sound.getByRole('switch', { name: 'Music' }))
			.toHaveAttribute('aria-checked', 'true');
		await expect.element(sound.getByRole('group', { name: 'Now playing' })).toBeVisible();
		await sound.getByRole('button', { name: 'Next' }).click();
		expect(p.onNext).toHaveBeenCalledOnce();
		await sound.getByRole('switch', { name: 'Sound effects' }).click();
		expect(p.onEffects).toHaveBeenCalledWith(true);
		await sound.getByRole('switch', { name: 'Music' }).click();
		expect(p.onMusic).toHaveBeenCalledWith(false);
		const hint = sound.element().querySelector('.sk-set__hint')!;
		expect(hint.classList.contains('sk-desktop-only')).toBe(true);
		expect(hint.textContent?.trim()).toBe('M mutes all sound.');
		expect(hint.querySelector('.sk-kbd')?.textContent).toBe('M');
	});

	it('says when all sound is muted, first in Sound, with Unmute', async () => {
		const p = props({ muted: true });
		const screen = await render(SettingsPanel, p);
		const sound = screen.getByRole('region', { name: 'Sound' });
		const first = sound.element().querySelector('.sk-set__list > *');
		expect(first?.textContent).toContain('Muted');
		await expect.element(sound.getByText('Music and sound effects are silent.')).toBeVisible();
		await sound.getByRole('button', { name: 'Unmute' }).click();
		expect(p.onUnmute).toHaveBeenCalledOnce();
	});

	it('has no Muted line while sound plays', async () => {
		const screen = await render(SettingsPanel, props());
		await expect.element(screen.getByText('Muted', { exact: true })).not.toBeInTheDocument();
		await expect.element(screen.getByRole('button', { name: 'Unmute' })).not.toBeInTheDocument();
	});

	it('shows no track while music is off', async () => {
		const screen = await render(
			SettingsPanel,
			props({ music: { on: false, title: 'Somnium', author: 'Adiutorium' } })
		);
		await expect
			.element(screen.getByRole('group', { name: 'Now playing' }))
			.not.toBeInTheDocument();
	});

	it('shows you, your ship, the places you watch, Sign out and Delete my account', async () => {
		const p = props();
		const screen = await render(SettingsPanel, p);
		const you = screen.getByRole('region', { name: 'You' });
		await expect.element(you.getByText('@rin')).toBeVisible();
		await you.getByRole('button', { name: 'Edit' }).click();
		expect(p.onEdit).toHaveBeenCalledOnce();
		await expect.element(you.getByText('Kestrel')).toBeVisible();
		// Your ship opens nothing until the hangar
		await expect.element(you.getByRole('button', { name: /Your ship/ })).not.toBeInTheDocument();
		await you.getByRole('button', { name: /Watched places/ }).click();
		expect(p.onWatched).toHaveBeenCalledOnce();
		await expect.element(you.getByText('Vega, Altair, Rooftop watchers')).toBeVisible();
		await you.getByRole('button', { name: 'Sign out' }).click();
		expect(p.onSignOut).toHaveBeenCalledOnce();
		const del = you.getByRole('button', { name: 'Delete my account' });
		await expect.element(del).toHaveClass('sk-btn--quiet-danger');
		await del.click();
		expect(p.onDelete).toHaveBeenCalledOnce();
	});

	it('gives a guest a Sign in row in place of You, and no Mine switch', async () => {
		const p = props({ me: null });
		const screen = await render(SettingsPanel, p);
		await expect.element(screen.getByRole('region', { name: 'You' })).not.toBeInTheDocument();
		await screen.getByRole('button', { name: /Sign in/ }).click();
		expect(p.onSignIn).toHaveBeenCalledOnce();
		await expect
			.element(screen.getByRole('switch', { name: 'Mine on when you arrive' }))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole('switch', { name: 'Links on when you arrive' }))
			.toBeVisible();
	});

	it('picks the detail and remembers the switches on arrival', async () => {
		const p = props();
		const screen = await render(SettingsPanel, p);
		const detail = screen.getByRole('radiogroup', { name: 'Detail' });
		await expect
			.element(detail.getByRole('radio', { name: 'Auto' }))
			.toHaveAttribute('aria-checked', 'true');
		await detail.getByRole('radio', { name: 'High' }).click();
		expect(p.onDetail).toHaveBeenCalledWith('high');
		await expect
			.element(screen.getByText('Auto lowers detail when the sky runs slow.'))
			.toBeVisible();
		await screen.getByRole('switch', { name: 'Links on when you arrive' }).click();
		expect(p.onLinks).toHaveBeenCalledWith(false);
		await screen.getByRole('switch', { name: 'Mine on when you arrive' }).click();
		expect(p.onMine).toHaveBeenCalledWith(true);
	});

	it('says why Auto keeps detail low on a device with no graphics chip', async () => {
		const screen = await render(SettingsPanel, props({ software: true }));
		await expect
			.element(screen.getByText(/without a graphics chip, so Auto keeps detail low/))
			.toBeVisible();
	});

	it('opens Controls and Credits, and closes', async () => {
		const p = props({ me: null });
		const screen = await render(SettingsPanel, p);
		await screen.getByRole('button', { name: /Controls/ }).click();
		await screen.getByRole('button', { name: /Credits/ }).click();
		await screen.getByRole('button', { name: 'Close' }).click();
		expect(p.onControls).toHaveBeenCalledOnce();
		expect(p.onCredits).toHaveBeenCalledOnce();
		expect(p.onClose).toHaveBeenCalledOnce();
	});

	it('says when signing out did not finish', async () => {
		const screen = await render(
			SettingsPanel,
			props({ error: 'Signing out did not finish. Try again.' })
		);
		await expect
			.element(screen.getByRole('alert'))
			.toHaveTextContent('Signing out did not finish. Try again.');
	});
});
