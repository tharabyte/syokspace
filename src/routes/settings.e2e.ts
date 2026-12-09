import { expect, test, type Page } from '@playwright/test';
import { VEGA, row, stubAppwrite } from './appwrite-stub.ts';

// Settings, its keys and its steps (M6.5 part A), against the pretend Appwrite
// in appwrite-stub.ts.

test.use({ viewport: { width: 390, height: 844 } });

async function startFlying(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'Start flying' }).click({ timeout: 60_000 });
	await expect(page.getByText('Near the Sun')).toBeVisible();
}

async function openSettings(page: Page) {
	await page.getByRole('button', { name: 'Settings' }).click();
	const settings = page.getByRole('region', { name: 'Settings' });
	await expect(settings).toBeVisible();
	return settings;
}

/** Taps Betelgeuse where the sky draws it: the dot of its label. */
async function tapBetelgeuse(page: Page) {
	const dot = page
		.locator('.sk-starlabel', { hasText: /^Betelgeuse$/ })
		.locator('.sk-starlabel__dot');
	await expect(dot).toBeVisible();
	const box = (await dot.boundingBox())!;
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test('a guest opens Settings: Sound, Display, Help and Credits, and Sign in', async ({ page }) => {
	await stubAppwrite(page);
	await startFlying(page);
	const settings = await openSettings(page);
	await expect(settings.getByRole('region', { name: 'Sound' })).toBeVisible();
	await expect(settings.getByRole('region', { name: 'Display' })).toBeVisible();
	await expect(settings.getByRole('region', { name: 'Help' })).toBeVisible();
	await expect(settings.getByRole('region', { name: 'You' })).toHaveCount(0);
	await expect(settings.getByRole('button', { name: /Sign in/ })).toBeVisible();
	await expect(settings.getByRole('switch', { name: 'Mine on when you arrive' })).toHaveCount(0);

	await settings.getByRole('button', { name: /Credits/ }).click();
	const credits = page.getByRole('region', { name: 'Credits' });
	await expect(credits.getByRole('heading', { name: 'Music' })).toBeVisible();
	await expect(credits.getByText('Somnium')).toBeVisible();
	await credits.getByRole('button', { name: 'Back' }).click();
	await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible();
});

test('Next changes the track', async ({ page }) => {
	await stubAppwrite(page);
	await startFlying(page);
	const settings = await openSettings(page);
	await settings.getByRole('switch', { name: 'Music' }).click();
	const track = settings.locator('.sk-playing__track b');
	await expect(track).toBeVisible();
	const first = await track.textContent();
	await settings.getByRole('button', { name: 'Next' }).click();
	await expect(track).not.toHaveText(first!);
});

test('signed in, you change your name from Settings', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	await startFlying(page);
	const settings = await openSettings(page);
	const you = settings.getByRole('region', { name: 'You' });
	await expect(you.getByText('@rin_tan')).toBeVisible();
	await you.getByRole('button', { name: 'Edit' }).click();

	const dialog = page.getByRole('dialog', { name: 'Your profile' });
	await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Rin Tan');
	await dialog.getByRole('textbox', { name: 'Name' }).fill('Rin');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toBeHidden();
	await expect(
		page.getByRole('status').filter({ hasText: 'Your profile is saved.' })
	).toBeVisible();
	await expect(you.getByText('Rin', { exact: true }).first()).toBeVisible();
	expect(appwrite.state.tables.profiles.find((p) => p.$id === 'u1')?.name).toBe('Rin');
});

test('F flies to the open place, H and the brand fly home, M mutes', async ({ page }) => {
	// keys are for a keyboard: a desktop, where the banner shows beside the panel
	await page.setViewportSize({ width: 1280, height: 800 });
	await stubAppwrite(page);
	await startFlying(page);
	await tapBetelgeuse(page);
	const star = page.getByRole('region', { name: 'Betelgeuse' });
	await expect(star.getByRole('button', { name: 'Fly here' })).toBeVisible();

	const banner = page.getByRole('status').filter({ hasText: 'Autopilot engaged' });
	// not with Shift held
	await page.keyboard.press('Shift+F');
	await expect(banner).toHaveCount(0);
	await page.keyboard.press('f');
	await expect(banner).toHaveText('Autopilot engaged. Heading to Betelgeuse. Stop');
	// home turns back only once you have left it (at the Sun, you are already there)
	await expect(page.getByText('Near the Sun')).toBeHidden({ timeout: 20_000 });

	await page.keyboard.press('h');
	await expect(banner).toHaveText('Autopilot engaged. Heading to the Sun. Stop');

	await page.keyboard.press('f');
	await expect(banner).toHaveText('Autopilot engaged. Heading to Betelgeuse. Stop');
	// home turns back only once you have left it (at the Sun, you are already there)
	await expect(page.getByText('Near the Sun')).toBeHidden({ timeout: 20_000 });
	await page.getByRole('link', { name: 'syokspace, fly home' }).click();
	await expect(banner).toHaveText('Autopilot engaged. Heading to the Sun. Stop');
	await expect(page).toHaveURL(/\/$/);

	// M mutes all sound, but not while typing in a field
	await page.keyboard.press('m');
	await expect(page.getByRole('status').filter({ hasText: 'Sound muted.' })).toBeVisible();
	await page.keyboard.press('/');
	await page.keyboard.type('m');
	await expect(page.getByRole('combobox', { name: 'Search' })).toHaveValue('m');
	await expect(page.getByRole('status').filter({ hasText: 'Sound on.' })).toHaveCount(0);
});

test('Delete my account takes two steps and your handle, then you fly as a guest', async ({
	page
}) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	await startFlying(page);
	const settings = await openSettings(page);
	await settings.getByRole('button', { name: 'Delete my account' }).click();

	const first = page.getByRole('dialog', { name: 'Delete your account?' });
	await expect(first.getByText('Step 1 of 2')).toBeVisible();
	await first.getByRole('button', { name: 'Continue' }).click();

	const second = page.getByRole('dialog', { name: 'Type your handle to delete' });
	const del = second.getByRole('button', { name: 'Delete my account' });
	await expect(del).toHaveAttribute('aria-disabled', 'true');
	await second.getByRole('textbox', { name: 'Your handle' }).fill('@rin_tan');
	await expect(del).toHaveAttribute('aria-disabled', 'false');
	await del.click();

	await expect(second).toBeHidden();
	await expect(
		page.getByRole('status').filter({ hasText: 'Your account is deleted.' })
	).toBeVisible();
	expect(appwrite.state.signedIn).toBe(false);
	expect(appwrite.state.tables.profiles.some((p) => p.$id === 'u1')).toBe(false);

	// a guest again: Settings offers Sign in
	const again = await openSettings(page);
	await expect(again.getByRole('button', { name: /Sign in/ })).toBeVisible();
});

test('muted shows in the top bar and in Settings, and either unmutes', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await stubAppwrite(page);
	await startFlying(page);
	await page.keyboard.press('m');
	const unmute = page.getByRole('button', { name: 'Sound muted, unmute' });
	await expect(unmute).toBeVisible();
	await unmute.click();
	await expect(page.getByRole('status').filter({ hasText: 'Sound on.' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Sound', exact: true })).toBeVisible();

	await page.keyboard.press('m');
	const sound = (await openSettings(page)).getByRole('region', { name: 'Sound' });
	await expect(sound.getByText('Music and sound effects are silent.')).toBeVisible();
	await sound.getByRole('button', { name: 'Unmute' }).click();
	await expect(sound.getByText('Music and sound effects are silent.')).toBeHidden();
	await expect(unmute).toBeHidden();
});

test('a delete cut short after the profile went is finished, not named', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	// the last run stopped after your profile went
	appwrite.state.tables.profiles = appwrite.state.tables.profiles.filter((p) => p.$id !== 'u1');
	await page.addInitScript(() => localStorage.setItem('syokspace:deleting:u1', 'on'));
	await page.goto('/');

	// signed in with no profile: this asks in place of Who is flying?
	const dialog = page.getByRole('dialog', { name: 'Finish deleting your account' });
	await expect(dialog).toBeVisible({ timeout: 60_000 });
	await expect(page.getByRole('dialog', { name: 'Who is flying?' })).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Finish deleting' }).click();
	await expect(dialog).toBeHidden();
	// a guest at the start, as anyone signed out
	await expect(page.getByRole('button', { name: 'Start flying' })).toBeVisible();
	expect(appwrite.state.signedIn).toBe(false);
	expect(await page.evaluate(() => localStorage.getItem('syokspace:deleting:u1'))).toBe('');
});

test('Delete my account waits until a station others are in is handed over', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	const t = appwrite.state.tables;
	const station = (id: string, name: string) =>
		row(
			{
				$id: id,
				name,
				place: VEGA,
				model: 'rotor-nexus',
				hue: 190,
				visibility: 'private',
				founderId: 'u1'
			},
			600
		);
	const member = (stationId: string, userId: string, role: string) =>
		row({ $id: `${stationId}-${userId}`, stationId, userId, role, joinedAt: null }, 300);
	t.stations.push(station('night', 'Night shift'), station('diary', 'Sky diary'));
	t.station_members.push(
		member('night', 'u1', 'founder'),
		member('night', 'aina', 'member'),
		member('diary', 'u1', 'founder'),
		member('diary', 'daniel', 'invited')
	);
	await startFlying(page);
	let settings = await openSettings(page);
	await settings.getByRole('button', { name: 'Delete my account' }).click();

	const first = page.getByRole('dialog', { name: 'Delete your account?' });
	await expect(first.getByText('Hand over first')).toBeVisible();
	await expect(first.getByText('Beside Vega · only you are in it')).toBeVisible();
	const go = first.getByRole('button', { name: 'Continue' });
	await expect(go).toHaveAttribute('aria-disabled', 'true');
	await expect(go).toHaveAccessibleDescription('Continue opens once Night shift is handed over.');
	// pressed anyway, it stays on step 1
	await go.dispatchEvent('click');
	await expect(page.getByRole('dialog', { name: 'Type your handle to delete' })).toHaveCount(0);

	// its row opens that station's hand over
	await first.getByRole('button', { name: /Night shift/ }).click();
	await expect(first).toBeHidden();
	const pick = page.getByRole('region', { name: 'Hand over Night shift' });
	await pick.getByRole('button', { name: /Aina/ }).click();
	await page
		.getByRole('dialog', { name: 'Give Night shift to Aina?' })
		.getByRole('button', { name: 'Hand over' })
		.click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Aina keeps Night shift now.' })
	).toBeVisible();

	// handed over: Continue opens, and the account goes
	settings = await openSettings(page);
	await settings.getByRole('button', { name: 'Delete my account' }).click();
	const again = page.getByRole('dialog', { name: 'Delete your account?' });
	await expect(again.getByText('Hand over first')).toHaveCount(0);
	await again.getByRole('button', { name: 'Continue' }).click();
	const second = page.getByRole('dialog', { name: 'Type your handle to delete' });
	await second.getByRole('textbox', { name: 'Your handle' }).fill('@rin_tan');
	await second.getByRole('button', { name: 'Delete my account' }).click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Your account is deleted.' })
	).toBeVisible();
	expect(appwrite.state.tables.stations.find((s) => s.$id === 'night')?.founderId).toBe('aina');
	expect(appwrite.state.tables.stations.some((s) => s.$id === 'diary')).toBe(false);
});
