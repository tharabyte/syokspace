import { expect, test, type Page } from '@playwright/test';
import { stubAppwrite } from './appwrite-stub.ts';

// Finding things (M4): search, a traveller's page, the Notes feed and Take me
// somewhere, against the pretend Appwrite in appwrite-stub.ts. The stub holds
// notes on Betelgeuse (Aina's, Daniel's) and one on Vega (Daniel's).

async function startFlying(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'Start flying' }).click({ timeout: 60_000 });
	await expect(page.getByText('Near the Sun')).toBeVisible();
}

test.describe('on a desktop', () => {
	test.use({ viewport: { width: 1440, height: 900 } });

	test('search finds a star and a person; their page opens a note at its place', async ({
		page
	}) => {
		// two flights at desktop size: about 28 s of the 30 s budget with five browsers drawing at once
		test.slow();
		const appwrite = await stubAppwrite(page);
		const aina = appwrite.state.tables.profiles.find((p) => p.$id === 'aina')!;
		aina.$createdAt = '2026-11-14T08:00:00.000+00:00';
		await startFlying(page);

		const field = page.getByRole('combobox', { name: 'Search' });
		await page.keyboard.press('/');
		await expect(field).toBeFocused();
		await page.keyboard.type('vega');
		const results = page.getByRole('listbox', { name: 'Search results' });
		const vega = results.getByRole('option', { name: /^Vega/ });
		await expect(vega).toContainText(/Star in Lyra · \d+ ly/);
		await expect(vega).toContainText('1 note');
		await page.keyboard.press('Enter');

		const star = page.getByRole('region', { name: 'Vega' });
		await expect(star.getByRole('article')).toHaveCount(1);
		await expect(results).toBeHidden();
		await expect(field).toHaveValue('');
		const banner = page.getByRole('status').filter({ hasText: 'Autopilot engaged' });
		await expect(banner).toHaveText('Autopilot engaged. Heading to Vega. Stop');

		await field.fill('aina');
		await results.getByRole('option', { name: /@aina/ }).click();
		// one panel at a time: the star's notes gave way to her page
		await expect(star).toBeHidden();
		const her = page.getByRole('region', { name: 'Aina' });
		await expect(her.getByText('@aina · flying since Nov 2026')).toBeVisible();
		const notes = her.getByRole('region', { name: 'Notes by Aina' });
		await notes.getByRole('button', { name: /Betelgeuse/ }).click();

		const thread = page.getByRole('region', { name: 'A note on Betelgeuse' });
		await expect(thread).toContainText('Orange, like a lamp left on.');
		await expect(her).toBeHidden();
		await expect(banner).toHaveText('Autopilot engaged. Heading to Betelgeuse. Stop');
		await thread.getByRole('button', { name: 'Back' }).click();
		await expect(page.getByRole('region', { name: 'Betelgeuse' })).toBeVisible();
	});

	test('the Notes feed shows recent, near and your notes, and opens one', async ({ page }) => {
		await stubAppwrite(page);
		await startFlying(page);
		await page.getByRole('banner').getByRole('button', { name: 'Notes' }).click();

		const feed = page.getByRole('region', { name: 'Notes' });
		const recent = feed.getByRole('tabpanel', { name: 'Recent' }).getByRole('article');
		await expect(recent).toHaveCount(3);
		await expect(recent.first()).toContainText('on Vega · 1h');
		await expect(page.getByRole('banner').getByRole('button', { name: 'Notes' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		// Vega is 25 ly from the Sun; Betelgeuse is hundreds
		await feed.getByRole('tab', { name: 'Near you' }).click();
		const near = feed.getByRole('tabpanel', { name: 'Near you' }).getByRole('article');
		await expect(near).toHaveCount(1);
		await expect(near).toContainText('The other end of the river.');

		await feed.getByRole('tab', { name: 'Yours' }).click();
		await expect(feed.getByText('Sign in to see your notes.')).toBeVisible();

		await feed.getByRole('tab', { name: 'Recent' }).click();
		await recent
			.nth(1)
			.getByRole('button', { name: /Orange, like a lamp left on/ })
			.click();
		await expect(feed).toBeHidden();
		await expect(page.getByRole('region', { name: 'A note on Betelgeuse' })).toBeVisible();
		await expect(
			page.getByRole('region', { name: 'Betelgeuse', exact: true, includeHidden: true })
		).toBeAttached();
	});

	test('Take me somewhere starts the autopilot, and Stop ends it', async ({ page }) => {
		await stubAppwrite(page);
		await startFlying(page);
		await page.getByRole('button', { name: 'Take me somewhere' }).click();
		const banner = page.getByRole('status').filter({ hasText: 'Autopilot engaged' });
		await expect(banner).toHaveText(/Autopilot engaged\. Heading to .+\. Stop$/);
		await expect(page.getByText('Autopilot', { exact: true })).toBeVisible();
		await banner.getByRole('button', { name: 'Stop' }).click();
		await expect(banner).toBeHidden();
	});
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('search results open in a sheet; the feed opens from the dock', async ({ page }) => {
		await stubAppwrite(page);
		await startFlying(page);
		await page.getByRole('combobox', { name: 'Search' }).fill('dan');
		const sheet = page.getByRole('region', { name: 'Search results' });
		await expect(sheet.getByRole('option', { name: /Daniel/ })).toBeVisible();
		await expect(page.getByRole('navigation', { name: 'Actions' })).toBeHidden();
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();

		// a pick from the sheet: closing what it opened gives no focus back to the field
		const field = page.getByRole('combobox', { name: 'Search' });
		await field.fill('vega');
		await sheet.getByRole('option', { name: /^Vega/ }).click();
		const star = page.getByRole('region', { name: 'Vega' });
		await expect(star).toBeVisible();
		await star.getByRole('button', { name: 'Close' }).click();
		await expect(star).toBeHidden();
		await expect(field).not.toBeFocused();

		await page
			.getByRole('navigation', { name: 'Actions' })
			.getByRole('button', { name: 'Notes' })
			.click();
		await expect(page.getByRole('region', { name: 'Notes' }).getByRole('article')).toHaveCount(3);
	});

	test('a pick waits while a note is posting: the note stays and so does the search', async ({
		page
	}) => {
		const appwrite = await stubAppwrite(page, { signedIn: true });
		let release: () => void = () => {};
		appwrite.state.notesGate = new Promise((resolve) => (release = resolve));
		await startFlying(page);
		await page
			.getByRole('navigation', { name: 'Actions' })
			.getByRole('button', { name: 'Write' })
			.click();
		const write = page.getByRole('region', { name: 'Write a note' });
		await write.getByRole('textbox', { name: 'Your note' }).fill('Clear night.');
		await write.getByRole('button', { name: 'Post note' }).click();

		const field = page.getByRole('combobox', { name: 'Search' });
		await field.fill('vega');
		// no sheet over a note that is posting; Enter still picks the first place
		await expect(page.getByRole('region', { name: 'Search results' })).toHaveCount(0);
		await field.press('Enter');
		await expect(write).toBeVisible();
		await expect(field).toHaveValue('vega');
		await expect(page.getByRole('region', { name: 'Vega' })).toHaveCount(0);

		release();
		await expect(page.getByRole('region', { name: 'Sun' }).getByRole('article')).toContainText(
			'Clear night.'
		);
	});
});
