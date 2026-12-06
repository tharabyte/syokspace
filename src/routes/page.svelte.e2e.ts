import { expect, test } from '@playwright/test';

test('the sky loads and welcomes you', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'The universe, as far as you want to fly.',
		{ timeout: 60_000 }
	);
	await expect(page.getByRole('button', { name: 'Start flying' })).toBeVisible();
});

test('start flying shows where you are', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Start flying' }).click({ timeout: 60_000 });
	// you start just outside the solar system
	await expect(page.getByText('Near the Sun')).toBeVisible();
	await expect(page.getByText('The solar system')).toBeVisible();
});
