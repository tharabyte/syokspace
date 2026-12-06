import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import main from './main.ts';

// The wiring only: the runtime's request goes in at a path, the answer goes out
// through res.json with its status. These paths answer before any Appwrite call.
function run(path: string, method: string, headers: Record<string, string>, body = '{}') {
	const sent: { body: unknown; status?: number }[] = [];
	const errors: string[] = [];
	const context = {
		req: { method, path, headers, bodyText: body },
		res: {
			json: (b: unknown, status?: number) => {
				sent.push({ body: b, status });
				return 'sent';
			}
		},
		log: () => {},
		error: (m: string) => errors.push(m)
	};
	return { result: main(context), sent, errors };
}

const rin = { 'x-appwrite-user-id': 'user-rin', 'x-appwrite-user-jwt': 'jwt-of-rin' };

const profile = { name: 'Rin', handle: 'rin', hue: 220 };

const found = {
	action: 'found',
	stationId: 'draft-1',
	name: 'Harbour',
	place: 'star:0',
	model: 'rotor-nexus',
	visibility: 'public'
};

const send = {
	action: 'send',
	letterId: 'draft-1',
	stationId: 'st-1',
	toId: 'user-ana',
	text: 'Hello.',
	opensAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
};

describe('Fn people entry', () => {
	beforeEach(() => {
		vi.stubEnv('APPWRITE_FUNCTION_API_ENDPOINT', 'https://sgp.cloud.appwrite.io/v1');
		vi.stubEnv('APPWRITE_FUNCTION_PROJECT_ID', 'test-project');
	});
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it.each(['/', '', '/notes', '/profiles/', '/Profiles', '/stations/x'])(
		'answers 404 not-found at the unknown path %j',
		async (path) => {
			const { result, sent } = run(path, 'POST', rin, JSON.stringify(profile));
			expect(await result).toBe('sent');
			expect(sent).toEqual([{ body: { error: 'not-found' }, status: 404 }]);
		}
	);

	// Each area's own refusal shows the request reached that area's handler.
	it.each([
		['/profiles', { ...profile, name: '' }, { name: 'name-empty' }],
		['/stations', { ...found, place: 'st:other' }, { place: 'place' }],
		['/letters', { ...send, text: '' }, { text: 'text-empty' }],
		['/account', { action: 'remove' }, { action: 'action' }]
	])('sends %s to its own handler, which reads the body text', async (path, body, problems) => {
		const { result, sent } = run(path, 'POST', rin, JSON.stringify(body));
		await result;
		expect(sent).toEqual([{ body: { error: 'invalid', problems }, status: 400 }]);
	});

	it.each(['/profiles', '/stations', '/letters', '/account'])(
		'%s answers through res.json with the status the handler gives',
		async (path) => {
			const { result, sent } = run(path, 'GET', rin);
			expect(await result).toBe('sent');
			expect(sent).toEqual([{ body: { error: 'method' }, status: 405 }]);
		}
	);

	it.each([
		['/profiles', { ...profile, userId: 'user-ana' }],
		['/stations', { ...found, founderId: 'user-ana' }],
		['/letters', { ...send, fromId: 'user-ana' }],
		['/account', { action: 'delete', userId: 'user-ana' }]
	])('%s takes the caller from x-appwrite-user-id only, never the body', async (path, body) => {
		const { result, sent } = run(path, 'POST', {}, JSON.stringify(body));
		await result;
		expect(sent).toEqual([{ body: { error: 'not-signed-in' }, status: 401 }]);
	});

	it('/account refuses a run without the caller session to act as', async () => {
		const { result, sent } = run(
			'/account',
			'POST',
			{ 'x-appwrite-user-id': 'user-rin' },
			JSON.stringify({ action: 'delete' })
		);
		await result;
		expect(sent).toEqual([{ body: { error: 'not-signed-in' }, status: 401 }]);
	});

	it('answers 500 unknown and logs why when the runtime gives no endpoint', async () => {
		vi.stubEnv('APPWRITE_FUNCTION_API_ENDPOINT', '');
		const { result, sent, errors } = run('/profiles', 'POST', rin, JSON.stringify(profile));
		await result;
		expect(sent).toEqual([{ body: { error: 'unknown' }, status: 500 }]);
		expect(errors.join('\n')).toMatch(/endpoint/i);
	});
});
