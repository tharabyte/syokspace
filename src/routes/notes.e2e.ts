import { expect, test, type Page } from '@playwright/test';
import { BETELGEUSE, PIXEL, SUN, VEGA, notesRuns, row, stubAppwrite } from './appwrite-stub.ts';

// Notes on places, against the pretend Appwrite in appwrite-stub.ts.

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

test('a guest reads the notes on a star and a note with its replies', async ({ page }) => {
	await stubAppwrite(page);
	await startFlying(page);
	await tapBetelgeuse(page);

	const star = page.getByRole('region', { name: 'Betelgeuse' });
	await expect(star.getByRole('heading', { level: 2, name: 'Betelgeuse' })).toBeVisible();
	await expect(star.getByText('Star in Orion')).toBeVisible();
	await expect(star.getByText(/ly from the Sun · 2 notes$/)).toBeVisible();
	const cards = star.getByRole('tabpanel', { name: 'Recent' }).getByRole('article');
	await expect(cards).toHaveCount(2);
	await expect(cards.first()).toContainText('Orange, like a lamp left on.');
	await expect(cards.first()).toContainText('@aina · 2h');
	await expect(cards.nth(1).locator('.sk-linkref')).toHaveText('Links to Vega');

	await star.getByRole('tab', { name: 'Linked here' }).click();
	await expect(star.getByRole('tabpanel', { name: 'Linked here' })).toContainText(
		'@daniel · on Vega · 1h'
	);
	await star.getByRole('tab', { name: 'Recent' }).click();

	await cards.first().getByRole('button', { name: '2 replies' }).click();
	const thread = page.getByRole('region', { name: 'A note on Betelgeuse' });
	await expect(thread.locator('.sk-reply__text')).toHaveText([
		'Same light, every time.',
		'It never gets old.'
	]);
	await expect(thread.getByRole('button', { name: /Daniel's note on Vega/ })).toBeVisible();

	// replying is for people signed in
	await thread.getByRole('textbox', { name: 'Reply to Aina' }).fill('Hello');
	await thread.getByRole('button', { name: 'Reply', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Sign in to leave notes' })).toBeVisible();
});

test('you write a note with a photo near the Sun, see it on top, and reply to it', async ({
	page
}) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	await startFlying(page);

	await page
		.getByRole('navigation', { name: 'Actions' })
		.getByRole('button', { name: 'Write' })
		.click();
	const write = page.getByRole('region', { name: 'Write a note' });
	await expect(write.getByText('On Sun')).toBeVisible();
	await write.getByRole('textbox', { name: 'Your note' }).fill('First clear night in weeks.');
	await expect(write.getByText('253 left')).toBeVisible();

	// a photo too big is refused at once, and nothing is uploaded
	const picker = write.locator('input[type="file"]');
	await picker.setInputFiles({
		name: 'DSC_0193.jpg',
		mimeType: 'image/jpeg',
		buffer: Buffer.alloc(14_900_000)
	});
	await expect(write.getByRole('alert')).toHaveText(
		'That photo is 14.2 MB. Photos can be up to 10 MB.'
	);
	await expect(write.getByRole('button', { name: 'Post note' })).toBeDisabled();
	await write.getByRole('button', { name: 'Take the photo off' }).click();

	await picker.setInputFiles({ name: 'sky.png', mimeType: 'image/png', buffer: PIXEL });
	await expect(write.getByText('sky.png')).toBeVisible();
	expect(appwrite.state.photos.size).toBe(0);
	await write.getByRole('button', { name: 'Post note' }).click();

	const sun = page.getByRole('region', { name: 'Sun' });
	const top = sun.getByRole('article').first();
	await expect(top).toContainText('First clear night in weeks.');
	await expect(top).toHaveClass(/sk-note--mine/);
	await expect(top).toHaveClass(/sk-note--arrived/);
	await expect(top.getByRole('img', { name: 'Photo by Rin Tan' })).toBeVisible();
	await expect(page.getByRole('status')).toHaveText('Note left on Sun.');
	expect(notesRuns(appwrite.calls)).toEqual([
		{
			action: 'note',
			noteId: expect.any(String),
			place: SUN,
			placeName: 'Sun',
			text: 'First clear night in weeks.',
			photoId: 'pic1'
		}
	]);

	await top.getByRole('button', { name: 'Reply' }).click();
	const thread = page.getByRole('region', { name: 'A note on Sun' });
	await thread.getByRole('textbox', { name: 'Add a reply' }).fill('Still here.');
	await thread.getByRole('textbox', { name: 'Add a reply' }).press('Enter');
	await expect(thread.locator('.sk-reply')).toHaveCount(1);
	await expect(thread.locator('.sk-reply')).toContainText('You');
	await expect(thread.locator('.sk-reply')).toContainText('Still here.');
	await thread.getByRole('button', { name: 'Back' }).click();
	await expect(
		sun.getByRole('article').first().getByRole('button', { name: '1 reply' })
	).toBeVisible();
});

test('you carry a link to your next note, and the note goes with it', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	await startFlying(page);
	await tapBetelgeuse(page);

	const star = page.getByRole('region', { name: 'Betelgeuse' });
	await star
		.getByRole('article')
		.first()
		.getByRole('button', { name: 'Link', exact: true })
		.click();
	const link = page.getByRole('region', { name: "Link to Aina's note" });
	await link.getByRole('button', { name: 'Link my next note' }).click();
	await expect(link).toBeHidden();
	const carry = page.locator('.sk-toast--link');
	await expect(carry).toHaveText("Your next note links to Aina's note on Betelgeuse Drop");

	await page
		.getByRole('navigation', { name: 'Actions' })
		.getByRole('button', { name: 'Write' })
		.click();
	const write = page.getByRole('region', { name: 'Write a note' });
	await expect(carry).toBeHidden();
	await expect(write.locator('.sk-linkref')).toHaveText("Links to Aina's note");
	await write.getByRole('textbox', { name: 'Your note' }).fill('Back to where it started.');
	await write.getByRole('button', { name: 'Post note' }).click();

	await expect(
		page.getByRole('region', { name: 'Sun' }).getByRole('article').first()
	).toContainText("Links to Aina's note");
	expect(notesRuns(appwrite.calls)[0]).toMatchObject({ link: { toNoteId: 'n-aina' } });
	await expect(carry).toBeHidden();
});

test('the sixth note of the day says when the next one can go up', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	for (let i = 0; i < 5; i++)
		appwrite.state.tables.notes.push(
			row(
				{
					$id: `old-${i}`,
					authorId: 'u1',
					place: VEGA,
					placeName: 'Vega',
					text: `Note ${i}`,
					photoId: null,
					editedAt: null
				},
				60 * (i + 1)
			)
		);
	await startFlying(page);
	await page
		.getByRole('navigation', { name: 'Actions' })
		.getByRole('button', { name: 'Write' })
		.click();
	const write = page.getByRole('region', { name: 'Write a note' });
	await write.getByRole('textbox', { name: 'Your note' }).fill('One more.');
	await write.getByRole('button', { name: 'Post note' }).click();
	await expect(write.getByRole('alert')).toContainText(
		/^You can leave 5 notes a day\. The next one can go up at .+\.$/
	);
});

test('a removed note keeps its place and its replies, and replying is closed', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	const note = appwrite.state.tables.notes.find((n) => n.$id === 'n-aina')!;
	Object.assign(note, { text: '', photoId: null, authorId: '_gone', removed: true });
	await startFlying(page);
	await tapBetelgeuse(page);

	const star = page.getByRole('region', { name: 'Betelgeuse' });
	const cards = star.getByRole('tabpanel', { name: 'Recent' }).getByRole('article');
	await expect(cards).toHaveCount(2);
	const removed = cards.first();
	await expect(removed).toHaveAccessibleName('Removed note');
	await expect(removed).toHaveText(/This note was removed\./);
	await expect(removed.getByRole('button', { name: 'Link' })).toHaveCount(0);
	await removed.getByRole('button', { name: '2 replies' }).click();

	const thread = page.getByRole('region', { name: 'A note on Betelgeuse' });
	await expect(thread.getByRole('heading', { level: 2, name: 'Note on Betelgeuse' })).toBeVisible();
	await expect(thread.locator('.sk-reply__text')).toHaveText([
		'Same light, every time.',
		'It never gets old.'
	]);
	await expect(thread.getByText('Replies are closed.')).toBeVisible();
	await expect(thread.getByRole('textbox')).toHaveCount(0);
});

test('you delete your notes: one with replies stays removed, one without goes', async ({
	page
}) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	const t = appwrite.state.tables;
	const mine = (id: string, text: string, minutesAgo: number) =>
		row(
			{
				$id: id,
				authorId: 'u1',
				place: BETELGEUSE,
				placeName: 'Betelgeuse',
				text,
				photoId: null,
				editedAt: null
			},
			minutesAgo
		);
	t.notes.push(mine('n-asked', 'Anyone else see it flicker?', 10), mine('n-quiet', 'Just me.', 5));
	t.replies.push(row({ $id: 'r9', noteId: 'n-asked', authorId: 'aina', text: 'Every night.' }, 8));
	await startFlying(page);
	await tapBetelgeuse(page);
	const star = page.getByRole('region', { name: 'Betelgeuse' });
	const recent = star.getByRole('tabpanel', { name: 'Recent' });

	// nobody replied: it goes for good
	await recent
		.getByRole('article')
		.filter({ hasText: 'Just me.' })
		.getByRole('button', { name: 'More' })
		.click();
	const quiet = page.getByRole('dialog', { name: 'Delete your note?' });
	await expect(quiet.getByText('Your note on Betelgeuse')).toBeVisible();
	await expect(quiet.getByText('It goes for good, with its photo and its links.')).toBeVisible();
	await quiet.getByRole('button', { name: 'Delete note' }).click();
	await expect(quiet).toBeHidden();
	await expect(page.getByRole('status').filter({ hasText: 'Your note is deleted.' })).toBeVisible();
	await expect(recent.getByText('Just me.')).toHaveCount(0);
	expect(t.notes.some((n) => n.$id === 'n-quiet')).toBe(false);

	// Aina replied: it stays as a removed note, with her reply
	await recent
		.getByRole('article')
		.filter({ hasText: 'Anyone else see it flicker?' })
		.getByRole('button', { name: 'More' })
		.click();
	const asked = page.getByRole('dialog', { name: 'Delete your note?' });
	await expect(asked.getByText(/It has replies, so they stay/)).toBeVisible();
	await expect(asked.getByRole('article', { name: 'How it will show' })).toHaveText(
		'This note was removed.'
	);
	await asked.getByRole('button', { name: 'Delete note' }).click();
	await expect(asked).toBeHidden();
	await expect(
		page.getByRole('status').filter({ hasText: 'Your note is removed. Its replies stay.' })
	).toBeVisible();
	await expect(recent.getByText('Anyone else see it flicker?')).toHaveCount(0);
	const removed = recent.getByRole('article', { name: 'Removed note' });
	await expect(removed).toHaveCount(1);
	await expect(removed.getByRole('button', { name: '1 reply' })).toBeVisible();
	expect(t.notes.find((n) => n.$id === 'n-asked')).toMatchObject({
		removed: true,
		authorId: '_gone',
		text: ''
	});
});

test('Your notes lists your replies too, a reply to a removed note said so', async ({ page }) => {
	const appwrite = await stubAppwrite(page, { signedIn: true });
	const t = appwrite.state.tables;
	Object.assign(
		t.notes.find((n) => n.$id === 'n-aina')!,
		{
			text: '',
			photoId: null,
			authorId: '_gone',
			removed: true
		}
	);
	t.replies.push(
		row({ $id: 'r-u1a', noteId: 'n-aina', authorId: 'u1', text: 'Bright one, straight up.' }, 20),
		row({ $id: 'r-u1b', noteId: 'n-daniel', authorId: 'u1', text: 'Took the long way.' }, 40)
	);
	await startFlying(page);
	await page.getByRole('button', { name: /^You/ }).click();
	const you = page.getByRole('region', { name: 'You' });
	await you.getByRole('tab', { name: 'Your notes' }).click();
	const list = you.getByRole('tabpanel', { name: 'Your notes' });
	await expect(list.getByRole('button')).toHaveText([
		/Your reply to a removed note on Betelgeuse.*Bright one, straight up\./,
		/Your reply to Daniel on Betelgeuse.*Took the long way\./
	]);
	await list.getByRole('button', { name: /Your reply to Daniel on Betelgeuse/ }).click();
	await expect(page.getByRole('region', { name: 'A note on Betelgeuse' })).toContainText(
		'Took the long way.'
	);
});
