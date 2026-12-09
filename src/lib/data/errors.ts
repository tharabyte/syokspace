import { AppwriteException } from 'appwrite';

// Every failure leaving src/lib/data/ is a DataError with a code the UI can
// word. The raw Appwrite text stays in `cause` and is never shown to people.
// 'offline' and 'unknown' are the codes whose outcome nobody can know (no
// answer, a timeout, a 5xx, a failed function run): the write may or may not
// have happened, so `outcomeUnknown` is true. Every other code is a definite
// answer: the request was refused and the server kept nothing of it.

export type DataErrorCode =
	| 'offline'
	| 'not-signed-in'
	| 'not-allowed'
	| 'not-found'
	| 'too-many'
	| 'invalid'
	/** Someone already has it: a handle. */
	| 'taken'
	/** That link is already there, one way or the other. */
	| 'linked'
	/** That person is already in the station, or already invited. */
	| 'already-in'
	/** The founder cannot leave their station: they hand it over first. */
	| 'founder-stays'
	/** The note is a removed note (D-045): it takes no new reply or link. */
	| 'removed'
	/** That member already founded STATIONS_FOUNDED_MAX stations, so cannot be handed another. */
	| 'over-limit'
	/** You built a station others are in: hand it over before deleting your account (`stationIds`). */
	| 'hand-over-first'
	/** The letter is open: it can no longer be changed or taken back. */
	| 'opened'
	/** The letter's day has not come; `nextAt` says when it opens. */
	| 'not-yet'
	/** Your session ended before your account was deleted: sign in again to finish. */
	| 'signed-out'
	/** The browser cannot open this photo (heic in Chromium, a broken file). */
	| 'photo-unreadable'
	| 'unknown';

export type DataErrorOptions = {
	cause?: unknown;
	/** With 'too-many' (notes or letters a day): when the next is allowed; with 'not-yet': when the letter opens (ISO time). */
	nextAt?: string;
	/** With 'invalid' from a function: each field it refused and why, e.g. { text: 'text-empty' }. */
	problems?: Readonly<Record<string, string>>;
	/** With 'hand-over-first': the stations you built that others are in. */
	stationIds?: readonly string[];
};

/** Codes that mean no definite answer came back. */
const OUTCOME_UNKNOWN: ReadonlySet<DataErrorCode> = new Set(['offline', 'unknown']);

export class DataError extends Error {
	readonly code: DataErrorCode;
	/**
	 * True when the write may have happened anyway (offline, timeout, 5xx,
	 * failed run): keep what it used and send the same request again. False
	 * for a definite refusal (4xx), after which nothing of it was kept.
	 */
	readonly outcomeUnknown: boolean;
	readonly nextAt?: string;
	readonly problems?: Readonly<Record<string, string>>;
	readonly stationIds?: readonly string[];

	constructor(code: DataErrorCode, options: DataErrorOptions = {}) {
		super(`data: ${code}`, { cause: options.cause });
		this.name = 'DataError';
		this.code = code;
		this.outcomeUnknown = OUTCOME_UNKNOWN.has(code);
		if (options.nextAt !== undefined) this.nextAt = options.nextAt;
		if (options.problems !== undefined) this.problems = options.problems;
		if (options.stationIds !== undefined) this.stationIds = options.stationIds;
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
