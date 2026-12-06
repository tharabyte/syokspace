import { DataError, type DataErrorCode } from './errors.ts';

// Reads the answer of an Appwrite Function run in this app's shape: 200 with a
// JSON body, or a status and `{ error }` that becomes a DataError code.

/** The parts of a Models.Execution this reads. */
export type ExecutionResult = {
	status: string;
	responseStatusCode: number;
	responseBody: string;
};

const BY_STATUS: Record<number, DataErrorCode> = {
	400: 'invalid',
	401: 'not-signed-in',
	403: 'not-allowed',
	404: 'not-found',
	409: 'taken',
	429: 'too-many'
};

export function readExecution(run: ExecutionResult): unknown {
	if (run.status !== 'completed') throw new DataError('unknown', { cause: run });
	const code = run.responseStatusCode;
	if (code !== 200) throw new DataError(BY_STATUS[code] ?? 'unknown', { cause: run });
	try {
		return JSON.parse(run.responseBody) as unknown;
	} catch (e) {
		throw new DataError('unknown', { cause: e });
	}
}
