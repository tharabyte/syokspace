import { AppwriteException } from 'appwrite';

// Every failure leaving src/lib/data/ is a DataError with a code the UI can
// word. The raw Appwrite text stays in `cause` and is never shown to people.

export type DataErrorCode =
	| 'offline'
	| 'not-signed-in'
	| 'not-allowed'
	| 'not-found'
	| 'too-many'
	| 'invalid'
	/** Someone already has it: a handle. */
	| 'taken'
	| 'unknown';

export class DataError extends Error {
	readonly code: DataErrorCode;

	constructor(code: DataErrorCode, options?: { cause?: unknown }) {
		super(`data: ${code}`, options);
		this.name = 'DataError';
		this.code = code;
	}
}

/** 401 types that mean someone is signed in but may not do this. */
const SIGNED_IN_BUT_REFUSED = new Set(['user_unauthorized', 'user_blocked']);
/** Types that mean there is no usable session, whatever the status. */
const NO_SESSION = new Set([
	'general_unauthorized_scope',
	'user_session_not_found',
	'user_invalid_token',
	'user_jwt_invalid'
]);

function codeFor(e: AppwriteException): DataErrorCode {
	if (NO_SESSION.has(e.type)) return 'not-signed-in';
	if (e.code === 401) return SIGNED_IN_BUT_REFUSED.has(e.type) ? 'not-allowed' : 'not-signed-in';
	if (e.code === 403) return 'not-allowed';
	if (e.code === 404) return 'not-found';
	if (e.code === 429) return 'too-many';
	if (e.code === 400 || e.code === 409 || e.code === 413 || e.code === 416) return 'invalid';
	return 'unknown';
}

/** Turns anything thrown by an Appwrite call into a DataError. */
export function toDataError(error: unknown): DataError {
	if (error instanceof DataError) return error;
	if (error instanceof AppwriteException) return new DataError(codeFor(error), { cause: error });
	// fetch rejects with a TypeError when the network is down or unreachable.
	if (error instanceof TypeError) return new DataError('offline', { cause: error });
	return new DataError('unknown', { cause: error });
}
