import { AppwriteException } from 'appwrite';
import { describe, expect, it } from 'vitest';
import { DataError, toDataError, type DataErrorCode } from './errors.ts';

const aw = (code: number, type: string) => new AppwriteException('raw server text', code, type);

describe('toDataError', () => {
	it.each<[string, AppwriteException, DataErrorCode]>([
		['a guest without a session', aw(401, 'general_unauthorized_scope'), 'not-signed-in'],
		['an expired session', aw(404, 'user_session_not_found'), 'not-signed-in'],
		['a bad token', aw(401, 'user_invalid_token'), 'not-signed-in'],
		['a signed-in person without the right', aw(401, 'user_unauthorized'), 'not-allowed'],
		['a blocked person', aw(401, 'user_blocked'), 'not-allowed'],
		['a forbidden request', aw(403, 'general_access_forbidden'), 'not-allowed'],
		['a missing row', aw(404, 'row_not_found'), 'not-found'],
		['a missing file', aw(404, 'storage_file_not_found'), 'not-found'],
		['the rate limit', aw(429, 'general_rate_limit_exceeded'), 'too-many'],
		['a bad row', aw(400, 'row_invalid_structure'), 'invalid'],
		['a taken handle', aw(409, 'row_already_exists'), 'invalid'],
		['a file too large', aw(400, 'storage_invalid_file_size'), 'invalid'],
		['a payload too large', aw(413, 'general_argument_invalid'), 'invalid'],
		['a server fault', aw(500, 'general_server_error'), 'unknown'],
		['an overloaded server', aw(503, 'general_service_disabled'), 'unknown']
	])('maps %s', (_, error, code) => {
		expect(toDataError(error).code).toBe(code);
	});

	it('maps a failed fetch to offline', () => {
		expect(toDataError(new TypeError('Failed to fetch')).code).toBe('offline');
	});

	it('maps anything else to unknown', () => {
		expect(toDataError(new Error('boom')).code).toBe('unknown');
		expect(toDataError('a string').code).toBe('unknown');
	});

	it('holds when to try again and what was wrong, when given', () => {
		const e = new DataError('too-many', { nextAt: '2026-12-07T09:00:00.000Z' });
		expect(e.nextAt).toBe('2026-12-07T09:00:00.000Z');
		expect(new DataError('invalid', { problems: { text: 'text-empty' } }).problems).toEqual({
			text: 'text-empty'
		});
		expect(new DataError('unknown').nextAt).toBeUndefined();
	});

	it('marks offline and unknown as an outcome nobody can know, every other code as a definite answer', () => {
		const codes: DataErrorCode[] = [
			'offline',
			'unknown',
			'not-signed-in',
			'not-allowed',
			'not-found',
			'too-many',
			'invalid',
			'taken',
			'linked',
			'photo-unreadable'
		];
		expect(codes.filter((code) => new DataError(code).outcomeUnknown)).toEqual([
			'offline',
			'unknown'
		]);
		expect(toDataError(new TypeError('Failed to fetch')).outcomeUnknown).toBe(true);
		expect(toDataError(aw(503, 'general_service_disabled')).outcomeUnknown).toBe(true);
		expect(toDataError(aw(403, 'general_access_forbidden')).outcomeUnknown).toBe(false);
	});

	it('passes a DataError through unchanged', () => {
		const e = new DataError('too-many');
		expect(toDataError(e)).toBe(e);
	});

	it('never carries the raw server text in its message', () => {
		const e = toDataError(aw(400, 'row_invalid_structure'));
		expect(e).toBeInstanceOf(DataError);
		expect(e.message).not.toContain('raw server text');
		expect(e.cause).toBeInstanceOf(AppwriteException);
	});
});
