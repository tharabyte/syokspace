import { expect, test, type Page } from '@playwright/test';
import { VEGA, row, stubAppwrite } from './appwrite-stub.ts';

// Stations and letters (M6), against the pretend Appwrite in appwrite-stub.ts.

test.use({ viewport: { width: 390, height: 844 } });

async function startFlying(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'Start flying' }).click({ timeout: 60_000 });
	await expect(page.getByText('Near the Sun')).toBeVisible();
}

/** You, on its Stations tab. */
async function openStations(page: Page) {
	await page.getByRole('button', { name: /^You/ }).click();
	const you = page.getByRole('region', { name: 'You' });
	await you.getByRole('tab', { name: 'Stations' }).click();
	return you;
}

/** Rooftop watchers beside Vega, founded by Aina, with you in it as `role`. */
function roof(tables: Record<string, ReturnType<typeof row>[]>, role: string) {
	tables.stations.push(
		row(
			{
				$id: 'roof',
				name: 'Rooftop watchers',
				place: VEGA,
				model: 'rotor-nexus',
				hue: 190,
				visibility: 'private',
				founderId: 'aina'
			},
			600
		)
	);
	tables.station_members.push(
		row(
			{ $id: 'roof-aina', stationId: 'roof', userId: 'aina', role: 'founder', joinedAt: null },
			600
		),
		row(
			{
				$id: 'roof-u1',
				stationId: 'roof',
				userId: 'u1',
				role,
				joinedAt: role === 'invited' ? null : new Date().toISOString()
			},
			30
		)
	);
}

test('you found a station beside the star you are nearest, and its panel opens', async ({
	page
}) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	await startFlying(page);
	const you = await openStations(page);
	await expect(you.getByText('No stations yet.')).toBeVisible();
	await you.getByRole('button', { name: 'Found a station' }).click();

	const dialog = page.getByRole('dialog', { name: 'Found a station' });
	await expect(
		dialog.getByText(/^It will sit beside .+, the star you are nearest\.$/)
	).toBeVisible();
	await expect(dialog.getByRole('radio', { name: /Private/ })).toHaveAttribute(
		'aria-checked',
		'true'
	);
	await dialog.getByRole('textbox', { name: 'Name' }).fill('Balcony club');
	await dialog.getByRole('radio', { name: 'Rotor nexus' }).click();
	await dialog.getByRole('button', { name: 'Found it' }).click();

	const station = page.getByRole('region', { name: 'Balcony club' });
	await expect(station.getByRole('heading', { level: 2, name: 'Balcony club' })).toBeVisible();
	await expect(station.getByText(/^Station beside /)).toBeVisible();
	await expect(station.getByText('You keep it')).toBeVisible();
	expect(appwrite.state.tables.stations.map((s) => [s.name, s.model, s.visibility])).toEqual([
		['Balcony club', 'rotor-nexus', 'private']
	]);
});

test('you invite someone to your station, and accept an invitation to another', async ({
	page
}) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	roof(appwrite.state.tables, 'invited');
	await startFlying(page);

	// the invitation lights You, and waits in Stations
	const you = await openStations(page);
	const invitation = you.getByRole('group', { name: 'Invitation' });
	await expect(invitation).toContainText('Aina invited you');
	await expect(invitation).toContainText('Rooftop watchers');
	await invitation.getByRole('button', { name: 'Accept' }).click();
	await expect(you.getByRole('group', { name: 'Invitation' })).toHaveCount(0);
	const row = you.getByRole('button', { name: /Rooftop watchers/ });
	await expect(row).toBeVisible();
	expect(appwrite.state.tables.station_members.find((m) => m.$id === 'roof-u1')?.role).toBe(
		'member'
	);

	// found one of your own, and invite Daniel to it from People
	await you.getByRole('button', { name: 'Found a station' }).click();
	const dialog = page.getByRole('dialog', { name: 'Found a station' });
	await dialog.getByRole('textbox', { name: 'Name' }).fill('Night shift');
	await dialog.getByRole('button', { name: 'Found it' }).click();
	const station = page.getByRole('region', { name: 'Night shift' });
	await station.getByRole('button', { name: 'Invite' }).click();
	const people = station.getByRole('tabpanel', { name: 'People' });
	await expect(people.getByRole('button', { name: /Rin Tan/ })).toContainText('Keeps it');
	await people.getByRole('button', { name: /^Invite/ }).click();
	await people.getByRole('combobox', { name: 'Search people' }).fill('dan');
	await people.getByRole('option', { name: /Daniel/ }).click();
	await expect(people.getByRole('button', { name: /Daniel/ })).toContainText('Invited');
	expect(
		appwrite.state.tables.station_members.filter((m) => m.userId === 'daniel').map((m) => m.role)
	).toEqual(['invited']);
});

test('you write in a station you are in, and it shows on its board', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	roof(appwrite.state.tables, 'member');
	await startFlying(page);
	const you = await openStations(page);
	await you.getByRole('button', { name: /Rooftop watchers/ }).click();

	const station = page.getByRole('region', { name: 'Rooftop watchers' });
	await expect(station.getByText('Station beside Vega')).toBeVisible();
	await station.getByRole('button', { name: 'Write in this station' }).click();
	const write = page.getByRole('region', { name: 'Write a note' });
	await expect(write.getByText('Only the people of Rooftop watchers can read it.')).toBeVisible();
	await write.getByRole('textbox', { name: 'Your note' }).fill('Clear skies over the rooftop.');
	await write.getByRole('button', { name: 'Post' }).click();

	await expect(
		station.getByRole('tabpanel', { name: 'Notes' }).getByRole('article').first()
	).toContainText('Clear skies over the rooftop.');
	expect(appwrite.state.tables.notes.at(-1)?.place).toBe('st:roof');
});

test('you write a letter and see it sealed in Sent', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	roof(appwrite.state.tables, 'member');
	await startFlying(page);
	const you = await openStations(page);
	await you.getByRole('button', { name: /^Letters/ }).click();

	const letters = page.getByRole('region', { name: 'Letters' });
	await letters.getByRole('button', { name: 'Write a letter' }).click();
	const write = page.getByRole('region', { name: 'Write a letter' });
	await write.getByRole('button', { name: /^To/ }).click();
	await write.getByRole('option', { name: /Aina/ }).click();
	// they share one station, so it goes there without asking
	await expect(write.getByRole('button', { name: /^At/ })).toHaveCount(0);
	await write.getByRole('textbox', { name: 'Letter' }).fill('Look up at ten tonight.');
	await write.getByLabel('Opens on').fill('2027-02-14');
	await write.getByRole('button', { name: 'Seal and leave it' }).click();

	const sent = page.getByRole('region', { name: 'Letters' }).getByRole('region', { name: 'Sent' });
	const letter = sent.getByRole('button', { name: /To Aina/ });
	await expect(letter).toContainText('Opens 14 Feb 2027');
	expect(appwrite.state.tables.letters.map((l) => [l.toId, l.stationId])).toEqual([
		['aina', 'roof']
	]);

	await letter.click();
	const view = page.getByRole('region', { name: 'A letter to Aina' });
	await expect(view.getByText('Look up at ten tonight.')).toBeVisible();
	await expect(view.getByRole('button', { name: 'Change the words' })).toBeVisible();
	await expect(view.getByRole('button', { name: 'Take it back' })).toBeVisible();
});

test('you open a letter at its station on its day', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	roof(appwrite.state.tables, 'member');
	const yesterday = new Date(Date.now() - 86_400_000).toISOString();
	appwrite.state.tables.letters.push(
		row(
			{
				$id: 'dear',
				stationId: 'roof',
				fromId: 'aina',
				toId: 'u1',
				opensAt: yesterday,
				openedAt: null
			},
			60 * 24 * 90
		)
	);
	appwrite.state.tables.letter_bodies.push(
		row({ $id: 'dear', letterId: 'dear', text: 'Three months since the rooftop.', photoId: null })
	);
	await startFlying(page);

	// its update says its day has come, and Letters sends you there
	const you = await openStations(page);
	await you.getByRole('button', { name: /^Letters/ }).click();
	const letters = page.getByRole('region', { name: 'Letters' });
	const waiting = letters.getByRole('article', { name: 'From Aina' });
	await expect(waiting).toContainText('Its day has come');
	await waiting.getByRole('button', { name: 'Fly to Rooftop watchers' }).click();

	const station = page.getByRole('region', { name: 'Rooftop watchers' });
	const here = station.getByRole('article', { name: 'A letter for you from Aina' });
	// it opens only beside its station: on the way it says so
	await expect(here.getByText('Opens when you arrive')).toBeVisible();
	await here.getByRole('button', { name: 'Open it' }).click({ timeout: 60_000 });
	await expect(station.getByText('Three months since the rooftop.')).toBeVisible();
	await expect(station.getByRole('button', { name: 'Write back' })).toBeVisible();
	expect(appwrite.state.tables.letters[0].openedAt).not.toBeNull();
});

test('a letter at a station you left opens in Letters', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	const yesterday = new Date(Date.now() - 86_400_000).toISOString();
	appwrite.state.tables.letters.push(
		row(
			{
				$id: 'old',
				stationId: 'gone',
				fromId: 'aina',
				toId: 'u1',
				opensAt: yesterday,
				openedAt: null
			},
			60 * 24 * 30
		)
	);
	appwrite.state.tables.letter_bodies.push(
		row({ $id: 'old', letterId: 'old', text: 'From the roof we used to share.', photoId: null })
	);
	await startFlying(page);
	const you = await openStations(page);
	await you.getByRole('button', { name: /^Letters/ }).click();
	const letter = page
		.getByRole('region', { name: 'Letters' })
		.getByRole('article', { name: 'From Aina' });
	await expect(letter).toContainText('At a station you left · its day has come');
	await letter.getByRole('button', { name: 'Open it' }).click();
	await expect(letter).toContainText('From the roof we used to share.');
});

/** Night shift beside Vega, kept by you, with Aina and Daniel as members. */
function nightShift(tables: Record<string, ReturnType<typeof row>[]>) {
	tables.stations.push(
		row(
			{
				$id: 'night',
				name: 'Night shift',
				place: VEGA,
				model: 'rotor-nexus',
				hue: 190,
				visibility: 'private',
				founderId: 'u1'
			},
			600
		)
	);
	for (const [userId, role] of [
		['u1', 'founder'],
		['aina', 'member'],
		['daniel', 'member']
	])
		tables.station_members.push(
			row(
				{
					$id: `night-${userId}`,
					stationId: 'night',
					userId,
					role,
					joinedAt: new Date().toISOString()
				},
				300
			)
		);
}

/** Opens a station you are in from You, on its People tab. */
async function openPeople(page: Page, name: string) {
	const you = await openStations(page);
	await you.getByRole('button', { name: new RegExp(name) }).click();
	const station = page.getByRole('region', { name });
	await station.getByRole('tab', { name: 'People' }).click();
	return station.getByRole('tabpanel', { name: 'People' });
}

test('you hand over your station to a member, and stay in it', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	nightShift(appwrite.state.tables);
	await startFlying(page);
	const people = await openPeople(page, 'Night shift');

	await people.getByRole('button', { name: /Hand over this station/ }).click();
	const pick = page.getByRole('region', { name: 'Hand over Night shift' });
	await pick.getByRole('searchbox', { name: 'Search members' }).fill('ain');
	await expect(pick.getByRole('group', { name: 'Members' }).getByRole('button')).toHaveCount(1);
	await pick.getByRole('button', { name: /Aina/ }).click();

	const ask = page.getByRole('dialog', { name: 'Give Night shift to Aina?' });
	await expect(ask.getByText('Aina will keep this station. You stay a member.')).toBeVisible();
	await ask.getByRole('button', { name: 'Hand over' }).click();
	await expect(ask).toBeHidden();
	await expect(
		page.getByRole('status').filter({ hasText: 'Aina keeps Night shift now.' })
	).toBeVisible();

	const station = page.getByRole('region', { name: 'Night shift' });
	const after = station.getByRole('tabpanel', { name: 'People' });
	await expect(after.getByRole('button', { name: /Aina/ })).toContainText('Keeps it');
	await expect(after.getByRole('button', { name: /Hand over this station/ })).toHaveCount(0);
	expect(appwrite.state.tables.stations.find((s) => s.$id === 'night')?.founderId).toBe('aina');
});

test('a member who keeps the most stations already cannot take yours: pick someone else', async ({
	page
}) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	const t = appwrite.state.tables;
	nightShift(t);
	for (const id of ['a1', 'a2', 'a3'])
		t.stations.push(
			row({
				$id: id,
				name: `Aina's ${id}`,
				place: VEGA,
				model: 'rotor-nexus',
				hue: 190,
				visibility: 'private',
				founderId: 'aina'
			})
		);
	await startFlying(page);
	const people = await openPeople(page, 'Night shift');
	await people.getByRole('button', { name: /Hand over this station/ }).click();
	const pick = page.getByRole('region', { name: 'Hand over Night shift' });
	await pick.getByRole('button', { name: /Aina/ }).click();
	await page
		.getByRole('dialog', { name: 'Give Night shift to Aina?' })
		.getByRole('button', { name: 'Hand over' })
		.click();

	const refused = page.getByRole('dialog', { name: "Aina can't take it" });
	await expect(
		refused.getByText('Aina already keeps 3 stations, the most anyone can.')
	).toBeVisible();
	await refused.getByRole('button', { name: 'Pick someone else' }).click();
	await expect(refused).toBeHidden();
	await pick.getByRole('button', { name: /Daniel/ }).click();
	await page
		.getByRole('dialog', { name: 'Give Night shift to Daniel?' })
		.getByRole('button', { name: 'Hand over' })
		.click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Daniel keeps Night shift now.' })
	).toBeVisible();
	expect(t.stations.find((s) => s.$id === 'night')?.founderId).toBe('daniel');
});
