import { AppwriteException, ExecutionMethod } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from './errors.ts';
import { FUNCTIONS, PEOPLE_PATHS } from './ids.ts';

// The one Appwrite client (./client.ts) is replaced by a recording fake.
const fake = vi.hoisted(() => ({ createExecution: vi.fn() }));
vi.mock('./client.ts', () => ({
	account: {},
	functions: { createExecution: fake.createExecution }
}));

const { deleteAccount } = await import('./account.ts');

const ran = (status: number, body: unknown) => ({
	status: 'completed',
	responseStatusCode: status,
	responseBody: JSON.stringify(body)
});

beforeEach(() => {
	vi.resetAllMocks();
});

describe('deleteAccount', () => {
	it('runs Fn people at /account with the delete action, waiting for its answer', async () => {
		fake.createExecution.mockResolvedValue(ran(200, { deleted: true }));
		await expect(deleteAccount()).resolves.toBeUndefined();
		expect(PEOPLE_PATHS.account).toBe('/account');
		expect(fake.createExecution).toHaveBeenCalledExactlyOnceWith({
			functionId: FUNCTIONS.people,
			xpath: '/account',
			body: JSON.stringify({ action: 'delete' }),
			method: ExecutionMethod.POST,
			async: false
		});
	});

	it('sends no user id: the function deletes only the caller', async () => {
		fake.createExecution.mockResolvedValue(ran(200, { deleted: true }));
		await deleteAccount();
		const call = fake.createExecution.mock.calls[0][0] as { body: string };
		expect(JSON.parse(call.body)).toEqual({ action: 'delete' });
	});

	it('counts an account already gone as done: a retry after the answer was lost is refused as signed out', async () => {
		fake.createExecution.mockRejectedValue(
			new AppwriteException('no session', 401, 'general_unauthorized_scope')
		);
		await expect(deleteAccount()).resolves.toBeUndefined();
	});

	it('throws a run that failed or was cut short as unknown, so the same request can be sent again', async () => {
		fake.createExecution.mockResolvedValue(ran(500, { error: 'unknown' }));
		const error = await deleteAccount().catch((e: unknown) => e);
		expect(error).toBeInstanceOf(DataError);
		expect(error).toMatchObject({ code: 'unknown', outcomeUnknown: true });
	});

	it('words no connection as offline', async () => {
		fake.createExecution.mockRejectedValue(new TypeError('Failed to fetch'));
		await expect(deleteAccount()).rejects.toMatchObject({ code: 'offline' });
	});
});
