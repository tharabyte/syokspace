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

	it('treats a failed run, a 500 or a body that is not JSON as unknown', () => {
		expect(codeOf(() => readExecution(run(0, '', 'failed')))).toBe('unknown');
		expect(codeOf(() => readExecution(run(500, { error: 'boom' })))).toBe('unknown');
		expect(codeOf(() => readExecution(run(200, '<html>')))).toBe('unknown');
	});
});
