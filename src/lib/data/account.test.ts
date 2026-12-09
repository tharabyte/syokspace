import { AppwriteException, ExecutionMethod } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from './errors.ts';
import { DATABASE_ID, FUNCTIONS, TABLES } from './ids.ts';

// The one Appwrite client (./client.ts) is replaced by recording fakes.
const fake = vi.hoisted(() => ({ get: vi.fn(), createExecution: vi.fn(), getRow: vi.fn() }));
vi.mock('./client.ts', () => ({
	account: { get: fake.get },
	functions: { createExecution: fake.createExecution },
	tablesDB: { getRow: fake.getRow }
}));

const { DELETE_ROUNDS, deleteAccount } = await import('./account.ts');

const ran = (status: number, body: unknown) => ({
	status: 'completed',
	responseStatusCode: status,
	responseBody: JSON.stringify(body)
});
const refused = (code: number, type: string) => new AppwriteException('raw', code, type);

beforeEach(() => {
	vi.resetAllMocks();
	fake.get.mockResolvedValue({ $id: 'user-rin', name: 'Rin', email: 'rin@example.com' });
});

describe('deleteAccount', () => {
	it('runs Fn people at /account with the delete action, waiting for its answer', async () => {
		fake.createExecution.mockResolvedValue(ran(200, { deleted: true }));
		await expect(deleteAccount()).resolves.toBeUndefined();
		expect(fake.createExecution).toHaveBeenCalledExactlyOnceWith({
			functionId: FUNCTIONS.people,
			xpath: '/account',
			body: JSON.stringify({ action: 'delete' }),
			method: ExecutionMethod.POST,
			async: false
		});
	});

	// D-044 (2026-12-10): a station of yours someone else is in is handed over first.
	it('throws hand-over-first with the station ids when you built a station others are in, sending once', async () => {
		fake.createExecution.mockResolvedValue(
			ran(409, { error: 'hand-over-first', stationIds: ['st-1', 'st-2'] })
		);
		const error = await deleteAccount().catch((e: unknown) => e);
		expect(error).toBeInstanceOf(DataError);
		expect(error).toMatchObject({
			code: 'hand-over-first',
			stationIds: ['st-1', 'st-2'],
			outcomeUnknown: false
		});
		expect(fake.createExecution).toHaveBeenCalledOnce();
		expect(fake.getRow).not.toHaveBeenCalled();
	});

	it('sends it again while the function answers more, without asking the person', async () => {
		fake.createExecution
			.mockResolvedValueOnce(ran(200, { more: true }))
			.mockResolvedValueOnce(ran(200, { more: true }))
			.mockResolvedValueOnce(ran(200, { deleted: true }));
		await expect(deleteAccount()).resolves.toBeUndefined();
		expect(fake.createExecution).toHaveBeenCalledTimes(3);
	});

	it(`stops after ${DELETE_ROUNDS} rounds still answering more, as unknown so pressing again finishes`, async () => {
		fake.createExecution.mockResolvedValue(ran(200, { more: true }));
		const error = await deleteAccount().catch((e: unknown) => e);
		expect(error).toMatchObject({ code: 'unknown', outcomeUnknown: true });
		expect(fake.createExecution).toHaveBeenCalledTimes(DELETE_ROUNDS);
		expect(DELETE_ROUNDS).toBeLessThanOrEqual(5);
	});

	it.each([
		['a deleted user’s session (401 user_unauthorized)', refused(401, 'user_unauthorized')],
		['no session (401 general_unauthorized_scope)', refused(401, 'general_unauthorized_scope')],
		['403', refused(403, 'user_unauthorized')]
	])('refused with %s and your profile gone: the account went, done', async (_, e) => {
		fake.createExecution.mockRejectedValue(e);
		fake.getRow.mockRejectedValue(refused(404, 'row_not_found'));
		await expect(deleteAccount()).resolves.toBeUndefined();
		expect(fake.getRow).toHaveBeenCalledWith({
			databaseId: DATABASE_ID,
			tableId: TABLES.profiles,
			rowId: 'user-rin'
		});
	});

	it('refused with your profile still there: signed out, a definite answer to sign in again', async () => {
		fake.createExecution.mockRejectedValue(refused(401, 'user_unauthorized'));
		fake.getRow.mockResolvedValue({ $id: 'user-rin', handle: 'rin' });
		const error = await deleteAccount().catch((e: unknown) => e);
		expect(error).toBeInstanceOf(DataError);
		expect(error).toMatchObject({ code: 'signed-out', outcomeUnknown: false });
	});

	it('a later round refused after an earlier one ran is read the same way', async () => {
		fake.createExecution
			.mockResolvedValueOnce(ran(200, { more: true }))
			.mockRejectedValueOnce(refused(401, 'user_unauthorized'));
		fake.getRow.mockRejectedValue(refused(404, 'row_not_found'));
		await expect(deleteAccount()).resolves.toBeUndefined();
	});

	it('remembers who is deleting: a retry once the session is gone still checks your profile', async () => {
		fake.createExecution.mockResolvedValueOnce(ran(500, { error: 'unknown' }));
		await expect(deleteAccount()).rejects.toMatchObject({ code: 'unknown' });
		fake.get.mockRejectedValue(refused(401, 'general_unauthorized_scope'));
		fake.createExecution.mockRejectedValue(refused(401, 'user_unauthorized'));
		fake.getRow.mockRejectedValue(refused(404, 'row_not_found'));
		await expect(deleteAccount()).resolves.toBeUndefined();
	});

	it('throws a run that failed or was cut short as unknown, so the same request can be sent again', async () => {
		fake.createExecution.mockResolvedValue(ran(500, { error: 'unknown' }));
		await expect(deleteAccount()).rejects.toMatchObject({ code: 'unknown', outcomeUnknown: true });
	});

	it('words no connection as offline', async () => {
		fake.createExecution.mockRejectedValue(new TypeError('Failed to fetch'));
		await expect(deleteAccount()).rejects.toMatchObject({ code: 'offline' });
	});
});
