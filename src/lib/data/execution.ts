import { DataError, type DataErrorCode } from './errors.ts';

// Reads the answer of an Appwrite Function run in this app's shape: 200 with a
// JSON body, or a status and `{ error }` that becomes a DataError code. Only
// the fields the UI words are kept from a refusal: `nextAt` and `problems`.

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

/** Function errors that name more than their status does. */
const BY_ERROR: Record<string, DataErrorCode> = {
	linked: 'linked',
	'already-in': 'already-in',
	'founder-stays': 'founder-stays',
	opened: 'opened',
	'not-yet': 'not-yet'
};

type Refusal = { error?: unknown; nextAt?: unknown; problems?: unknown };

function refusalOf(body: string): Refusal {
	try {
		const value: unknown = JSON.parse(body);
		return typeof value === 'object' && value !== null ? value : {};
	} catch {
		return {};
	}
}

function problemsOf(value: unknown): Record<string, string> | undefined {
	if (typeof value !== 'object' || value === null) return undefined;
	const entries = Object.entries(value).filter(([, v]) => typeof v === 'string');
	return Object.fromEntries(entries);
}

export function readExecution(run: ExecutionResult): unknown {
	if (run.status !== 'completed') throw new DataError('unknown', { cause: run });
	const status = run.responseStatusCode;
	if (status !== 200) {
		const refusal = refusalOf(run.responseBody);
		const error = typeof refusal.error === 'string' ? refusal.error : '';
		const byError = Object.hasOwn(BY_ERROR, error) ? BY_ERROR[error] : undefined;
		throw new DataError(byError ?? BY_STATUS[status] ?? 'unknown', {
			cause: run,
			nextAt: typeof refusal.nextAt === 'string' ? refusal.nextAt : undefined,
			problems: problemsOf(refusal.problems)
		});
	}
	try {
		return JSON.parse(run.responseBody) as unknown;
	} catch (e) {
		throw new DataError('unknown', { cause: e });
	}
}
