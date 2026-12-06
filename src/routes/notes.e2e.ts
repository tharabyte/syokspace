import { expect, test, type Page } from '@playwright/test';

// Notes on places, against a pretend Appwrite at the network: the app's own
// data modules and the real SDK run; every request to Appwrite's cloud is
// answered here from tables in memory, or refused. Live updates get a socket
// that never says anything. Nothing reaches the real project.

const ENDPOINT = 'https://sgp.cloud.appwrite.io/v1';
const ORIGIN = 'http://localhost:4173';
const SUN = 'star:0';
/** In view when you start flying, so a tap reaches it. */
const BETELGEUSE = 'star:27989';
const VEGA = 'star:91262';

/** A 1x1 png: small enough to shrink and upload in no time. */
const PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);

type Row = Record<string, unknown> & { $id: string; $createdAt: string };
type Query = { method: string; attribute?: string; values?: unknown[] };

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const row = (fields: Record<string, unknown> & { $id: string }, minutesAgo = 0): Row => ({
	$createdAt: ago(minutesAgo),
	$updatedAt: ago(minutesAgo),
	$permissions: [],
	...fields
});

const user = {
	$id: 'u1',
	$createdAt: '2026-12-06T00:00:00.000+00:00',
	$updatedAt: '2026-12-06T00:00:00.000+00:00',
	name: 'Rin Tan',
	email: 'rin@example.com',
	status: true,
	labels: [],
	prefs: {}
};

type Call = { method: string; path: string; body: unknown };

/** The sky's notes as the stub holds them: two at Betelgeuse, one at Vega linking to one of them. */
function tables(): Record<string, Row[]> {
	return {
		profiles: [
			row({
				$id: 'u1',
				name: 'Rin Tan',
				handle: 'rin_tan',
				hue: 40,
				ship: 'default',
				showPath: true
			}),
			row({ $id: 'aina', name: 'Aina', handle: 'aina', hue: 190, ship: 'default', showPath: true }),
			row({
				$id: 'daniel',
				name: 'Daniel',
				handle: 'daniel',
				hue: 330,
				ship: 'default',
				showPath: true
			})
		],
		notes: [
			row(
				{
					$id: 'n-aina',
					authorId: 'aina',
					place: BETELGEUSE,
					placeName: 'Betelgeuse',
					text: 'Orange, like a lamp left on.\nThe first star I ever flew to.',
					photoId: null,
					editedAt: null
				},
				120
			),
			row(
				{
					$id: 'n-daniel',
					authorId: 'daniel',
					place: BETELGEUSE,
					placeName: 'Betelgeuse',
					text: 'Start here, then fly to Vega.',
					photoId: null,
					editedAt: null
				},
				300
			),
			row(
				{
					$id: 'n-far',
					authorId: 'daniel',
					place: VEGA,
					placeName: 'Vega',
					text: 'The other end of the river.',
					photoId: null,
					editedAt: null
				},
				60
			)
		],
		replies: [
			row({ $id: 'r1', noteId: 'n-aina', authorId: 'daniel', text: 'Same light, every time.' }, 90),
			row({ $id: 'r2', noteId: 'n-aina', authorId: 'aina', text: 'It never gets old.' }, 30)
		],
		links: [
			row(
				{ $id: 'l1', fromNoteId: 'n-daniel', toNoteId: null, toPlace: VEGA, authorId: 'daniel' },
				300
			),
			row(
				{ $id: 'l2', fromNoteId: 'n-far', toNoteId: 'n-aina', toPlace: null, authorId: 'daniel' },
				60
			)
		]
	};
}

function select(rows: Row[], queries: Query[]): { total: number; rows: Row[] } {
	let out = [...rows];
	for (const q of queries) {
		if (q.method === 'equal') {
			const values = q.values ?? [];
			out = out.filter((r) => values.includes(r[q.attribute!]));
		}
		if (q.method === 'orderDesc') out.sort((a, b) => b.$createdAt.localeCompare(a.$createdAt));
		if (q.method === 'orderAsc') out.sort((a, b) => a.$createdAt.localeCompare(b.$createdAt));
	}
	const total = out.length;
	const after = queries.find((q) => q.method === 'cursorAfter')?.values?.[0];
	if (after) out = out.slice(out.findIndex((r) => r.$id === after) + 1);
	const limit = queries.find((q) => q.method === 'limit')?.values?.[0];
	if (typeof limit === 'number') out = out.slice(0, limit);
	return { total, rows: out };
}

/** A pretend Appwrite with the notes tables, Fn notes, Fn profiles and the photos bucket. */
async function stubAppwrite(page: Page, options: { signedIn?: boolean } = {}) {
	const state = {
		signedIn: options.signedIn ?? false,
		tables: tables(),
		photos: new Set<string>()
	};
	const calls: Call[] = [];
	let made = 0;

	// live updates: a socket that opens and stays quiet
	await page.routeWebSocket(/\/realtime/, () => {});
	// anything on Appwrite's cloud the stub below does not answer is refused
	await page.route(/^https:\/\/([^/]+\.)?appwrite\.io\//, (route) => route.abort());

	await page.route(`${ENDPOINT}/**`, async (route) => {
		const request = route.request();
		const cors = {
			'access-control-allow-origin': ORIGIN,
			'access-control-allow-credentials': 'true',
			'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
			'access-control-allow-headers':
				(await request.headerValue('access-control-request-headers')) ?? '*'
		};
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });

		const method = request.method();
		const url = new URL(request.url());
		const path = url.pathname.replace(/^\/v1/, '');
		const isJson = (request.headers()['content-type'] ?? '').includes('application/json');
		const body: unknown = isJson && request.postData() ? request.postDataJSON() : null;
		calls.push({ method, path, body });
		const json = (status: number, data: unknown) =>
			route.fulfill({
				status,
				headers: { ...cors, 'content-type': 'application/json' },
				body: JSON.stringify(data)
			});
		const refuse = (status: number, type: string) =>
			json(status, { message: type, code: status, type, version: '1.8.0' });
		const ran = (status: number, data: unknown) =>
			json(201, {
				$id: `run${calls.length}`,
				status: 'completed',
				responseStatusCode: status,
				responseBody: JSON.stringify(data)
			});

		if (method === 'GET' && path === '/account')
			return state.signedIn ? json(200, user) : refuse(401, 'general_unauthorized_scope');

		const list = path.match(/^\/tablesdb\/[^/]+\/tables\/([^/]+)\/rows$/);
		if (method === 'GET' && list) {
			const queries = [...url.searchParams.entries()]
				.filter(([key]) => key.startsWith('queries'))
				.map(([, value]) => JSON.parse(value) as Query);
			return json(200, select(state.tables[list[1]] ?? [], queries));
		}
		const one = path.match(/^\/tablesdb\/[^/]+\/tables\/([^/]+)\/rows\/([^/]+)$/);
		if (method === 'GET' && one) {
			const found = (state.tables[one[1]] ?? []).find((r) => r.$id === one[2]);
			return found ? json(200, found) : refuse(404, 'row_not_found');
		}

		if (method === 'POST' && path === '/storage/buckets/photos/files') {
			const id = `pic${state.photos.size + 1}`;
			state.photos.add(id);
			return json(201, { $id: id, bucketId: 'photos', name: 'photo.jpg', sizeOriginal: 100 });
		}
		const file = path.match(/^\/storage\/buckets\/photos\/files\/([^/]+)(\/view)?$/);
		if (method === 'DELETE' && file) {
			state.photos.delete(file[1]);
			return route.fulfill({ status: 204, headers: cors });
		}
		if (method === 'GET' && file?.[2])
			return route.fulfill({
				status: 200,
				headers: { ...cors, 'content-type': 'image/png' },
				body: PIXEL
			});

		if (method === 'POST' && path === '/functions/notes/executions') {
			if (!state.signedIn) return ran(401, { error: 'not-signed-in' });
			const input = JSON.parse((body as { body: string }).body) as Record<string, unknown>;
			const now = new Date().toISOString();
			if (input.action === 'note') {
				const today = state.tables.notes.filter((n) => n.authorId === 'u1');
				if (today.length >= 5)
					return ran(429, {
						error: 'too-many',
						nextAt: new Date(
							Date.parse(today[today.length - 1].$createdAt) + 86_400_000
						).toISOString()
					});
				made += 1;
				const note = row({
					$id: `mine-${made}`,
					authorId: 'u1',
					place: input.place,
					placeName: input.placeName,
					text: input.text,
					photoId: input.photoId ?? null,
					editedAt: null,
					$createdAt: now
				});
				state.tables.notes.push(note);
				const to = input.link as { toNoteId?: string; toPlace?: string } | undefined;
				const link = to
					? row({
							$id: `link-${made}`,
							fromNoteId: note.$id,
							toNoteId: to.toNoteId ?? null,
							toPlace: to.toPlace ?? null,
							authorId: 'u1'
						})
					: null;
				if (link) state.tables.links.push(link);
				return ran(200, link ? { note, link } : { note });
			}
			if (input.action === 'reply') {
				const reply = row({
					$id: `reply-${calls.length}`,
					noteId: input.noteId,
					authorId: 'u1',
					text: input.text
				});
				state.tables.replies.push(reply);
				return ran(200, { reply });
			}
			if (input.action === 'link') {
				const link = row({
					$id: `link-x${calls.length}`,
					fromNoteId: input.fromNoteId,
					toNoteId: input.toNoteId ?? null,
					toPlace: input.toPlace ?? null,
					authorId: 'u1'
				});
				state.tables.links.push(link);
				return ran(200, { link });
			}
		}

		return refuse(501, `not stubbed: ${method} ${path}`);
	});

	return { state, calls };
}

/** Posts made to Fn notes, as the function read them. */
function notesRuns(calls: Call[]): Record<string, unknown>[] {
	return calls
		.filter((c) => c.path === '/functions/notes/executions')
		.map((c) => JSON.parse((c.body as { body: string }).body) as Record<string, unknown>);
}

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
