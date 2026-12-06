import { expect, test, type Page } from '@playwright/test';

// Appwrite is stubbed at the network: the app's own data modules and the real
// SDK run, and every request to Appwrite's cloud is answered here or refused.
// Nothing reaches the real project.

const ENDPOINT = 'https://sgp.cloud.appwrite.io/v1';
const ORIGIN = 'http://localhost:4173';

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

/** A pretend Appwrite: a guest until a session is made, with no profile until one is saved. */
async function stubAppwrite(page: Page) {
	const state = {
		signedIn: false,
		profile: null as Record<string, unknown> | null,
		/** Handles someone else already has. */
		taken: [] as string[]
	};
	const calls: Call[] = [];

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
		const path = new URL(request.url()).pathname.replace(/^\/v1/, '');
		const body: unknown = request.postData() ? request.postDataJSON() : null;
		calls.push({ method, path, body });
		const json = (status: number, data: unknown) =>
			route.fulfill({
				status,
				headers: { ...cors, 'content-type': 'application/json' },
				body: JSON.stringify(data)
			});
		const refuse = (status: number, type: string) =>
			json(status, { message: type, code: status, type, version: '1.8.0' });

		if (method === 'GET' && path === '/account')
			return state.signedIn ? json(200, user) : refuse(401, 'general_unauthorized_scope');

		if (method === 'POST' && path === '/account/tokens/magic-url')
			return json(201, {
				$id: 't1',
				$createdAt: user.$createdAt,
				userId: 'u1',
				secret: '',
				expire: '2026-12-06T01:00:00.000+00:00',
				phrase: ''
			});

		if (method === 'POST' && path === '/account/sessions/token') {
			const { userId, secret } = body as { userId: string; secret: string };
			if (state.signedIn) return refuse(401, 'user_session_already_exists');
			if (userId !== 'u1' || secret !== 's1') return refuse(401, 'user_invalid_token');
			state.signedIn = true;
			return json(201, { $id: 'sess1', userId: 'u1', current: true });
		}

		if (method === 'DELETE' && path === '/account/sessions/current') {
			state.signedIn = false;
			return route.fulfill({ status: 204, headers: cors });
		}

		if (method === 'GET' && /^\/tablesdb\/[^/]+\/tables\/[^/]+\/rows\/u1$/.test(path))
			return state.profile ? json(200, state.profile) : refuse(404, 'row_not_found');

		if (method === 'POST' && /^\/functions\/[^/]+\/executions$/.test(path)) {
			const input = JSON.parse((body as { body: string }).body) as Record<string, unknown>;
			if (state.taken.includes(String(input.handle)))
				return json(201, {
					$id: 'run1',
					status: 'completed',
					responseStatusCode: 409,
					responseBody: JSON.stringify({ error: 'handle-taken' })
				});
			state.profile = { $id: 'u1', ...input, ship: 'default', showPath: true };
			return json(201, {
				$id: 'run1',
				status: 'completed',
				responseStatusCode: 200,
				responseBody: JSON.stringify({ profile: state.profile })
			});
		}

		return refuse(501, `not stubbed: ${method} ${path}`);
	});

	return { state, calls };
}

test('a guest asks for a sign-in link and is told to check their email', async ({ page }) => {
	const appwrite = await stubAppwrite(page);
	await page.goto('/');
	await page.getByRole('button', { name: 'Sign in' }).click({ timeout: 60_000 });

	const signIn = page.getByRole('dialog', { name: 'Sign in to leave notes' });
	await signIn.getByRole('textbox', { name: 'Email' }).fill('rin@example.com');
	await signIn.getByRole('button', { name: 'Send me a link' }).click();

	const sent = page.getByRole('dialog', { name: 'Check your email' });
	await expect(sent).toContainText(
		'We sent a sign-in link to rin@example.com. Open it on this device and you are in.'
	);
	await expect(sent.locator('strong')).toHaveText('rin@example.com');
	expect(appwrite.calls).toContainEqual({
		method: 'POST',
		path: '/account/tokens/magic-url',
		body: expect.objectContaining({ email: 'rin@example.com', url: `${ORIGIN}/auth` }) as unknown
	});

	await sent.getByRole('button', { name: 'Close' }).click();
	await expect(sent).toBeHidden();
	await expect(page.getByRole('button', { name: 'Start flying' })).toBeVisible();
});

test('the link signs you in, you say who is flying, fly, and sign out', async ({ page }) => {
	const appwrite = await stubAppwrite(page);
	await page.goto('/auth?userId=u1&secret=s1');

	const naming = page.getByRole('dialog', { name: 'Who is flying?' });
	await expect(naming).toBeVisible({ timeout: 60_000 });
	await expect(page).toHaveURL(`${ORIGIN}/`);
	await expect(naming.getByRole('textbox', { name: 'Name' })).toHaveValue('Rin Tan');
	await expect(naming.getByRole('textbox', { name: 'Handle' })).toHaveValue('@rin_tan');
	await naming.getByRole('radio', { name: 'Blue' }).click();
	await naming.getByRole('button', { name: 'Start flying' }).click();

	const you = page.getByRole('button', { name: 'You', exact: true });
	await expect(you).toBeVisible();
	await expect(naming).toBeHidden();
	const run = appwrite.calls.find((c) => c.path.endsWith('/executions'));
	expect(JSON.parse((run?.body as { body: string }).body)).toEqual({
		name: 'Rin Tan',
		handle: 'rin_tan',
		hue: 220
	});

	await you.click();
	const panel = page.getByRole('region', { name: 'You' });
	await expect(panel.getByRole('heading', { name: 'Rin Tan' })).toBeVisible();
	await expect(panel.getByText('@rin_tan')).toBeVisible();
	// Sign out is in Settings
	await page.getByRole('button', { name: 'Settings' }).click();
	const settings = page.getByRole('region', { name: 'Settings' });
	await settings.getByRole('button', { name: 'Sign out' }).click();
	await expect(settings).toBeHidden();
	expect(appwrite.state.signedIn).toBe(false);

	// a guest again: You asks you to sign in
	await you.click();
	await expect(page.getByRole('dialog', { name: 'Sign in to leave notes' })).toBeVisible();
});

test('a link that does not work says so and goes back to the sky', async ({ page }) => {
	await stubAppwrite(page);
	await page.goto('/auth?userId=u1&secret=spent');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign-in did not finish.');
	// the spent secret does not stay in the address bar or in history
	await expect(page).toHaveURL(`${ORIGIN}/auth`);
	await page.getByRole('button', { name: 'Back to the sky' }).click();
	await expect(page).toHaveURL(`${ORIGIN}/`);
});

test('Google coming back without a sign-in says so plainly', async ({ page }) => {
	await stubAppwrite(page);
	await page.goto('/auth?failed=google');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Google sign-in did not finish.'
	);
	await expect(page.getByRole('button', { name: 'Back to the sky' })).toBeVisible();
});

test('a handle someone else has is refused on the handle field, and another one works', async ({
	page
}) => {
	const appwrite = await stubAppwrite(page);
	appwrite.state.taken = ['rin_tan'];
	await page.goto('/auth?userId=u1&secret=s1');

	const naming = page.getByRole('dialog', { name: 'Who is flying?' });
	await expect(naming).toBeVisible({ timeout: 60_000 });
	await naming.getByRole('button', { name: 'Start flying' }).click();
	const handleBox = naming.getByRole('textbox', { name: 'Handle' });
	await expect(handleBox).toHaveAccessibleDescription('@rin_tan is taken. Try another.');
	await expect(handleBox).toHaveAttribute('aria-invalid', 'true');

	await handleBox.fill('@rin_t');
	await naming.getByRole('button', { name: 'Start flying' }).click();
	await expect(naming).toBeHidden();
	expect(appwrite.state.profile).toMatchObject({ handle: 'rin_t' });
});

test('opening a sign-in link while already signed in goes straight to the sky', async ({
	page
}) => {
	const appwrite = await stubAppwrite(page);
	appwrite.state.signedIn = true;
	appwrite.state.profile = { $id: 'u1', name: 'Rin Tan', handle: 'rin_tan', hue: 220 };
	await page.goto('/auth?userId=u1&secret=s1');
	await expect(page).toHaveURL(`${ORIGIN}/`, { timeout: 60_000 });
	// the sky's welcome is up (its heading appears only once the sky has loaded,
	// so wait on its button), and the failure never showed
	await expect(page.getByRole('button', { name: 'Start flying' })).toBeVisible({
		timeout: 60_000
	});
	await expect(page.getByRole('heading', { name: 'Sign-in did not finish.' })).toHaveCount(0);
});
