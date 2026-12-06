import { expect, test } from '@playwright/test';

test('the home page says what syokspace is', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'The universe, as far as you want to fly.'
	);
});
