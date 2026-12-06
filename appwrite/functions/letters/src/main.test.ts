import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import main from './main.ts';

// The wiring only: the runtime's request goes in, the answer goes out through
// res.json with its status. These paths answer before any Appwrite call.
function run(method: string, headers: Record<string, string>, body = '{}') {
	const sent: { body: unknown; status?: number }[] = [];
	const errors: string[] = [];
	const context = {
		req: { method, headers, bodyText: body },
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

const send = {
	action: 'send',
	letterId: 'draft-1',
	stationId: 'st-1',
	toId: 'user-ana',
	text: 'Hello.',
	opensAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
};

describe('Fn letters entry', () => {
	beforeEach(() => {
		vi.stubEnv('APPWRITE_FUNCTION_API_ENDPOINT', 'https://sgp.cloud.appwrite.io/v1');
		vi.stubEnv('APPWRITE_FUNCTION_PROJECT_ID', 'test-project');
	});
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it('answers through res.json with the status the handler gives', async () => {
		const { result, sent } = run('GET', { 'x-appwrite-user-id': 'user-rin' });
		expect(await result).toBe('sent');
		expect(sent).toEqual([{ body: { error: 'method' }, status: 405 }]);
	});

	it('takes the caller from x-appwrite-user-id only, never the body', async () => {
		const { result, sent } = run('POST', {}, JSON.stringify({ ...send, fromId: 'user-ana' }));
		await result;
		expect(sent).toEqual([{ body: { error: 'not-signed-in' }, status: 401 }]);
	});

	it('reads the body text and answers 400 with the problems', async () => {
		const { result, sent } = run(
			'POST',
			{ 'x-appwrite-user-id': 'user-rin' },
			JSON.stringify({ ...send, text: '' })
		);
		await result;
		expect(sent).toEqual([
			{ body: { error: 'invalid', problems: { text: 'text-empty' } }, status: 400 }
		]);
	});

	it('answers 500 unknown and logs why when the runtime gives no endpoint', async () => {
		vi.stubEnv('APPWRITE_FUNCTION_API_ENDPOINT', '');
		const { result, sent, errors } = run(
			'POST',
			{ 'x-appwrite-user-id': 'user-rin' },
			JSON.stringify(send)
		);
		await result;
		expect(sent).toEqual([{ body: { error: 'unknown' }, status: 500 }]);
		expect(errors.join('\n')).toMatch(/endpoint/i);
	});
});
