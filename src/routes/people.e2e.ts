import { expect, test, type Page } from '@playwright/test';
import { stubAppwrite } from './appwrite-stub.ts';

// Watching a place and You (M5), against the pretend Appwrite in appwrite-stub.ts.

test.use({ viewport: { width: 390, height: 844 } });

async function startFlying(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'Start flying' }).click({ timeout: 60_000 });
	await expect(page.getByText('Near the Sun')).toBeVisible();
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

test('you watch a place from its notes, and stop watching it', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	await startFlying(page);
	await tapBetelgeuse(page);
	const star = page.getByRole('region', { name: 'Betelgeuse' });
	const bell = star.getByRole('button', { name: 'Watch Betelgeuse' });
	await expect(bell).toHaveAttribute('aria-pressed', 'false');

	await bell.click();
	await expect(bell).toHaveAttribute('aria-pressed', 'true');
	await expect
		.poll(() => appwrite.state.tables.watches?.map((w) => w.place))
		.toEqual([expect.stringMatching(/^star:/)]);

	await bell.click();
	await expect(bell).toHaveAttribute('aria-pressed', 'false');
	await expect.poll(() => appwrite.state.tables.watches?.length ?? 0).toBe(0);
});

test('You shows Updates and your notes; Music is in Settings', async ({ page }) => {
	await stubAppwrite(page, { signedIn: true });
	await startFlying(page);
	await page.getByRole('button', { name: /^You/ }).click();
	const you = page.getByRole('region', { name: 'You' });
	await expect(you.getByRole('tab', { name: 'Updates' })).toHaveAttribute('aria-selected', 'true');
	await expect(you.getByText('Nothing new yet.')).toBeVisible();
	await you.getByRole('tab', { name: 'Your notes' }).click();
	await expect(you.getByRole('tabpanel', { name: 'Your notes' })).toBeVisible();

	await expect(you.getByRole('switch', { name: 'Music' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Settings' }).click();
	const music = page
		.getByRole('region', { name: 'Settings' })
		.getByRole('switch', { name: 'Music' });
	await expect(music).toHaveAttribute('aria-checked', 'false');
	await music.click();
	await expect(music).toHaveAttribute('aria-checked', 'true');
});
