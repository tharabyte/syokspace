import { describe, expect, it } from 'vitest';
import { readExecution } from './execution.ts';
import { DataError } from './errors.ts';

const run = (responseStatusCode: number, body: unknown, status = 'completed') => ({
	status,
	responseStatusCode,
	responseBody: typeof body === 'string' ? body : JSON.stringify(body)
});

function codeOf(fn: () => unknown): string {
	try {
		fn();
	} catch (e) {
		if (e instanceof DataError) return e.code;
		throw e;
	}
	throw new Error('expected a DataError');
}

function errorOf(fn: () => unknown): DataError {
	try {
		fn();
	} catch (e) {
		if (e instanceof DataError) return e;
		throw e;
	}
	throw new Error('expected a DataError');
}

describe('readExecution', () => {
	it('hands back the body of a 200 answer', () => {
		expect(readExecution(run(200, { profile: { handle: 'rin' } }))).toEqual({
			profile: { handle: 'rin' }
		});
	});

	it('words each refusal the function can give as a DataError code', () => {
		expect(codeOf(() => readExecution(run(401, { error: 'not-signed-in' })))).toBe('not-signed-in');
		expect(codeOf(() => readExecution(run(400, { error: 'invalid', problems: {} })))).toBe(
			'invalid'
		);
		expect(codeOf(() => readExecution(run(409, { error: 'handle-taken' })))).toBe('taken');
		expect(codeOf(() => readExecution(run(429, { error: 'too-many' })))).toBe('too-many');
	});

	it('words a link that is already there as linked, and a taken handle still as taken', () => {
		expect(codeOf(() => readExecution(run(409, { error: 'linked' })))).toBe('linked');
		expect(codeOf(() => readExecution(run(409, { error: 'handle-taken' })))).toBe('taken');
	});

	it('words the station and letter refusals by their own names', () => {
		expect(codeOf(() => readExecution(run(409, { error: 'already-in' })))).toBe('already-in');
		expect(codeOf(() => readExecution(run(403, { error: 'founder-stays' })))).toBe('founder-stays');
		expect(codeOf(() => readExecution(run(409, { error: 'opened' })))).toBe('opened');
		const notYet = errorOf(() =>
			readExecution(run(403, { error: 'not-yet', nextAt: '2026-12-07T12:00:00.000Z' }))
		);
		expect([notYet.code, notYet.nextAt, notYet.outcomeUnknown]).toEqual([
			'not-yet',
			'2026-12-07T12:00:00.000Z',
			false
		]);
	});

	// D-045: removed notes, hand-over and Delete my account refusals each have a name.
	it('words a removed note, a builder past the limit and a station to hand over first by name', () => {
		expect(codeOf(() => readExecution(run(409, { error: 'removed' })))).toBe('removed');
		expect(codeOf(() => readExecution(run(409, { error: 'over-limit' })))).toBe('over-limit');
		const e = errorOf(() =>
			readExecution(run(409, { error: 'hand-over-first', stationIds: ['st-1', 'st-2', 7] }))
		);
		expect([e.code, e.stationIds, e.outcomeUnknown]).toEqual([
			'hand-over-first',
			['st-1', 'st-2'],
			false
		]);
		expect(errorOf(() => readExecution(run(409, { error: 'removed' }))).stationIds).toBeUndefined();
	});

	it('carries when the next note is allowed on too-many', () => {
		const e = errorOf(() =>
			readExecution(run(429, { error: 'too-many', nextAt: '2026-12-07T09:00:00.000Z' }))
		);
		expect(e.code).toBe('too-many');
		expect(e.nextAt).toBe('2026-12-07T09:00:00.000Z');
		expect(errorOf(() => readExecution(run(429, { error: 'too-many' }))).nextAt).toBeUndefined();
	});

	it('carries the problems of an invalid request, and nothing else from the body', () => {
		const e = errorOf(() =>
			readExecution(
				run(400, { error: 'invalid', problems: { text: 'text-empty' }, detail: 'raw server text' })
			)
		);
		expect(e.code).toBe('invalid');
		expect(e.problems).toEqual({ text: 'text-empty' });
		expect(e.message).not.toContain('raw server text');
	});

	it('reads a refusal whose body is not JSON by its status alone', () => {
		expect(codeOf(() => readExecution(run(404, 'Not Found')))).toBe('not-found');
		expect(codeOf(() => readExecution(run(409, '')))).toBe('taken');
		expect(codeOf(() => readExecution(run(400, { error: 'constructor' })))).toBe('invalid');
	});

	it('treats a failed run, a 500 or a body that is not JSON as unknown', () => {
		expect(codeOf(() => readExecution(run(0, '', 'failed')))).toBe('unknown');
		expect(codeOf(() => readExecution(run(500, { error: 'boom' })))).toBe('unknown');
		expect(codeOf(() => readExecution(run(200, '<html>')))).toBe('unknown');
	});

	it('says whether the run’s outcome is known: a refusal is, a failed run or a 500 is not', () => {
		expect(errorOf(() => readExecution(run(0, '', 'failed'))).outcomeUnknown).toBe(true);
		expect(errorOf(() => readExecution(run(500, { error: 'unknown' }))).outcomeUnknown).toBe(true);
		for (const status of [400, 401, 403, 404, 409, 429])
			expect(errorOf(() => readExecution(run(status, {}))).outcomeUnknown).toBe(false);
	});
});
