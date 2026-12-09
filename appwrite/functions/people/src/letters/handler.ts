// Fn people /letters, as pure logic: what to answer and what to write for one call.
// main.ts wires it to the runtime, TablesDB and Storage; tests pass a fake
// store and a clock. The caller is only ever the user id the runtime sets
// (x-appwrite-user-id), never anything in the body.
//
// Actions (POST, JSON body with `action`):
//   send     { letterId, stationId, toId, text, opensAt, photoId? }
//   change   { letterId, text }
//   takeBack { letterId }
//   open     { letterId }
// Answers: 200 with what was written; 400 invalid with problems; 401; 403
// not-allowed (you are not in the station, not your letter or photo, a
// letter id someone else wrote under) or not-yet (with nextAt, when it
// opens); 400 with problems.toId 'not-member' when the recipient is not (or
// no longer) in the station; 404 not-found; 405; 409 opened (no change or take back after opening); 429
// too-many (with nextAt, letters a day); 500 unknown, the cause only in the log.
//
// A letter is an envelope (`letters`, read by writer and recipient) and a
// body (`letter_bodies`, under the same id, read by the writer until the
// recipient opens it). Nothing grants update or delete to people. Letters stay
// readable by both if either leaves the station: Fn people /stations never touches them.
import { LETTERS_PER_DAY } from '../shared/limits.ts';
import { canOpen, checkLetter, checkLetterText } from '../shared/letter.ts';
import { isAppwriteId } from '../shared/note.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Letters read when counting a day again after writing: far more than parallel runs can add. */
const RECOUNT_READ = 100;

/** A read for one person, as Appwrite writes it. */
export const readFor = (userId: string) => `read("user:${userId}")`;

/** The right a signed-in person's own upload carries, and nobody else's does. */
export const ownerDelete = (userId: string) => `delete("user:${userId}")`;

/** The name a photo takes when it goes on a letter: which draft and whose. */
export const attachedPhotoName = (letterId: string, userId: string) =>
	`letter-${letterId}-by-${userId}.jpg`;

export type LettersRequest = {
	method: string;
	/** From the x-appwrite-user-id header; empty for a guest. */
	userId: string;
	bodyText: string;
};

export type Answer = { status: number; body: Record<string, unknown> };

/** A row as the store hands it back. */
export type StoredRow = { $id: string; $createdAt: string; $permissions?: string[] } & Record<
	string,
	unknown
>;
/** A photo file: its id, name and permissions. */
export type StoredFile = { $id: string; name: string; $permissions: string[] };

export type LetterData = {
	stationId: string;
	fromId: string;
	toId: string;
	opensAt: string;
	openedAt: string | null;
};
export type BodyData = { letterId: string; text: string; photoId: string | null };

export type PostData = { writerId: string; kind: 'letter' };

export type LettersStore = {
	/** Every member row of a station. */
	membersOf(stationId: string): Promise<StoredRow[]>;
	/** Up to `limit` of this writer's letters made after `since`, newest first. */
	recentLettersBy(fromId: string, since: string, limit: number): Promise<StoredRow[]>;
	/** Up to `limit` of this writer's letter records (posts) made after `since`, newest first. */
	recentPostsBy(writerId: string, since: string, limit: number): Promise<StoredRow[]>;
	/** The record of a letter sent, by the letter's id, or null. */
	getPost(id: string): Promise<StoredRow | null>;
	/** Writes the record of a letter under its id, readable by no client; null when the id is taken. */
	createPost(id: string, data: PostData): Promise<StoredRow | null>;
	/** Deletes a record; one already gone counts as done. */
	deletePost(id: string): Promise<void>;
	/** Deletes this writer's letter records made at or before `before` (a page of them). */
	prunePosts(writerId: string, before: string): Promise<void>;
	getLetter(id: string): Promise<StoredRow | null>;
	/** Writes an envelope under this id; null when the id is taken. */
	createLetter(id: string, data: LetterData, permissions: string[]): Promise<StoredRow | null>;
	updateLetter(id: string, data: Partial<LetterData>): Promise<StoredRow>;
	deleteLetter(id: string): Promise<void>;
	/** The body of a letter (its row id is the letter's), or null. */
	getBody(id: string): Promise<StoredRow | null>;
	/** Writes a body under this id; null when the id is taken. */
	createBody(id: string, data: BodyData, permissions: string[]): Promise<StoredRow | null>;
	updateBody(
		id: string,
		change: { data?: Partial<BodyData>; permissions?: string[] }
	): Promise<StoredRow>;
	deleteBody(id: string): Promise<void>;
	getPhoto(id: string): Promise<StoredFile | null>;
	/** Replaces the photo's name and permissions with these. */
	updatePhoto(id: string, change: { name: string; permissions: string[] }): Promise<void>;
	/** Deletes the photo; one already gone counts as done. */
	deletePhoto(id: string): Promise<void>;
};

export type Deps = {
	store: LettersStore;
	now: () => Date;
	logError: (message: string) => void;
};

type Problems = Record<string, string>;

const invalid = (problems: Problems): Answer => ({
	status: 400,
	body: { error: 'invalid', problems }
});
const NOT_FOUND: Answer = { status: 404, body: { error: 'not-found' } };
const NOT_ALLOWED: Answer = { status: 403, body: { error: 'not-allowed' } };
const OPENED: Answer = { status: 409, body: { error: 'opened' } };

function parseBody(text: string): Record<string, unknown> {
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === 'object' && value !== null && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

const absent = (value: unknown) => value === undefined || value === null;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Oldest first, ties by id: the order in which rows count against a limit. */
const byAge = (a: StoredRow, b: StoredRow) =>
	a.$createdAt === b.$createdAt
		? a.$id.localeCompare(b.$id)
		: Date.parse(a.$createdAt) - Date.parse(b.$createdAt);

/**
 * The writer's letters in the day, newest first, up to `limit`: the records of
 * letters sent (which outlive a letter taken back, D-046) and the letters
 * still there (sent before records existed), each id once at its earliest time.
 */
async function lettersInDay(
	store: LettersStore,
	userId: string,
	since: string,
	limit: number
): Promise<StoredRow[]> {
	const [letters, posts] = await Promise.all([
		store.recentLettersBy(userId, since, limit),
		store.recentPostsBy(userId, since, limit)
	]);
	const byId = new Map<string, StoredRow>();
	for (const row of [...letters, ...posts]) {
		const there = byId.get(row.$id);
		if (!there || Date.parse(row.$createdAt) < Date.parse(there.$createdAt)) byId.set(row.$id, row);
	}
	return [...byId.values()].sort((a, b) => byAge(b, a)).slice(0, limit);
}

/** When the next letter is allowed, from the letters already in the day, newest first. */
function lettersFull(newestFirst: StoredRow[]): Answer {
	const nextAt = new Date(Date.parse(newestFirst[LETTERS_PER_DAY - 1].$createdAt) + DAY_MS);
	return { status: 429, body: { error: 'too-many', nextAt: nextAt.toISOString() } };
}

/** Whether someone may write and receive letters at a station: its founder or a member. */
const inStation = (rows: StoredRow[], userId: string) =>
	rows.some((r) => r.userId === userId && (r.role === 'founder' || r.role === 'member'));

/** One step of taking a half-sent letter back: tried once, logged if it fails, never thrown. */
async function undoAll(steps: { what: string; step: () => Promise<void> }[], deps: Deps) {
	for (const { what, step } of [...steps].reverse()) {
		try {
			await step();
		} catch (e) {
			deps.logError(`letters: could not ${what}: ${message(e)}`);
		}
	}
}

async function send(userId: string, body: Record<string, unknown>, deps: Deps): Promise<Answer> {
	const { store, now } = deps;
	const problems: Problems = {};
	const { letterId, stationId, toId } = body;
	if (!isAppwriteId(letterId)) problems.letterId = 'letter';
	if (!isAppwriteId(stationId)) problems.stationId = 'station';
	if (!isAppwriteId(toId)) problems.toId = 'user';
	const checked = checkLetter(body, now());
	if (!checked.ok) Object.assign(problems, checked.problems);
	const photoId = absent(body.photoId) ? null : body.photoId;
	if (photoId !== null && !isAppwriteId(photoId)) problems.photoId = 'photo';
	if (
		!checked.ok ||
		!isAppwriteId(letterId) ||
		!isAppwriteId(stationId) ||
		!isAppwriteId(toId) ||
		Object.keys(problems).length > 0
	)
		return invalid(problems);
	if (toId === userId) return invalid({ toId: 'to-self' });

	// The same draft sent again: hand back what is there, or refuse someone else's id.
	const existing = await store.getLetter(letterId);
	if (existing) {
		if (existing.fromId !== userId) return NOT_ALLOWED;
		return { status: 200, body: { letter: existing, body: await store.getBody(letterId) } };
	}

	const rows = await store.membersOf(stationId);
	if (!inStation(rows, userId)) return NOT_ALLOWED;
	// Someone not (or no longer) in the station: a problem with who it is to.
	if (!inStation(rows, toId)) return invalid({ toId: 'not-member' });

	const since = new Date(now().getTime() - DAY_MS).toISOString();
	// This draft's own record, left by a run cut short, is not another letter.
	const recent = (await lettersInDay(store, userId, since, LETTERS_PER_DAY + 1)).filter(
		(r) => r.$id !== letterId
	);
	if (recent.length >= LETTERS_PER_DAY) return lettersFull(recent);

	// Check the photo and a body left by an earlier try before the first write.
	const writerOnly = [readFor(userId)];
	const marked = attachedPhotoName(letterId, userId);
	let photo: StoredFile | null = null;
	let photoToChange = false;
	if (typeof photoId === 'string') {
		photo = await store.getPhoto(photoId);
		if (!photo) return NOT_FOUND;
		photoToChange = photo.$permissions.includes(ownerDelete(userId));
		const madeForThisDraft =
			photo.name === marked &&
			photo.$permissions.length === 1 &&
			photo.$permissions[0] === writerOnly[0];
		if (!photoToChange && !madeForThisDraft) return NOT_ALLOWED;
	}
	const left = await store.getBody(letterId);
	if (left && !(left.$permissions ?? []).includes(readFor(userId))) return NOT_ALLOWED;

	// The body, then the photo, then the envelope last: a run cut short leaves
	// nothing the recipient sees, and the same draft sent again finishes.
	const bodyData: BodyData = { letterId, text: checked.value.text, photoId: photo?.$id ?? null };
	const undos: { what: string; step: () => Promise<void> }[] = [];
	let letter: StoredRow | null = null;
	let written: StoredRow | null;
	try {
		// The record first, so a letter is never there uncounted; under the
		// letter's id, so a try of the same draft finds its own and counts it once.
		if (await store.createPost(letterId, { writerId: userId, kind: 'letter' })) {
			undos.push({ what: `delete post ${letterId}`, step: () => store.deletePost(letterId) });
		} else {
			const there = await store.getPost(letterId);
			if (!there || there.writerId !== userId) return NOT_ALLOWED;
		}
		if (left) {
			written = await store.updateBody(letterId, { data: bodyData });
		} else {
			const made = await store.createBody(letterId, bodyData, writerOnly);
			if (made) {
				written = made;
				undos.push({ what: `delete body ${letterId}`, step: () => store.deleteBody(letterId) });
			} else {
				// Taken meanwhile: a parallel try of this same draft is carried on;
				// anyone else's body is refused.
				written = await store.getBody(letterId);
				if (!written || !(written.$permissions ?? []).includes(readFor(userId))) {
					await undoAll(undos, deps);
					return NOT_ALLOWED;
				}
			}
		}
		if (photo && photoToChange) {
			const { $id, name, $permissions } = photo;
			await store.updatePhoto($id, { name: marked, permissions: writerOnly });
			undos.push({
				what: `restore photo ${$id}`,
				step: () => store.updatePhoto($id, { name, permissions: $permissions })
			});
		}
		const data: LetterData = {
			stationId,
			fromId: userId,
			toId,
			opensAt: checked.value.opensAt,
			openedAt: null
		};
		letter = await store.createLetter(letterId, data, [readFor(userId), readFor(toId)]);
		if (!letter) {
			const there = await store.getLetter(letterId);
			if (there?.fromId === userId) return { status: 200, body: { letter: there, body: written } };
			await undoAll(undos, deps);
			return NOT_ALLOWED;
		}
	} catch (e) {
		if (!letter) await undoAll(undos, deps);
		throw e;
	}

	// Count the day again: parallel runs may each have passed the first count.
	let day: StoredRow[] = [];
	try {
		day = await lettersInDay(store, userId, since, RECOUNT_READ);
	} catch (e) {
		deps.logError(`letters: kept letter ${letterId} without counting again: ${message(e)}`);
	}
	if (
		day.length > LETTERS_PER_DAY &&
		[...day].sort(byAge).findIndex((r) => r.$id === letterId) >= LETTERS_PER_DAY
	) {
		await store.deleteLetter(letterId);
		await store.deletePost(letterId);
		await undoAll(undos, deps);
		return lettersFull(day.filter((r) => r.$id !== letterId));
	}
	// Records older than a day count nothing any more.
	try {
		await store.prunePosts(userId, since);
	} catch (e) {
		deps.logError(`letters: kept old records of ${userId}: ${message(e)}`);
	}
	return { status: 200, body: { letter, body: written } };
}

/** The caller's own unopened letter, or the answer when it is not. */
async function ownUnopened(
	store: LettersStore,
	userId: string,
	letterId: string
): Promise<StoredRow | Answer> {
	const letter = await store.getLetter(letterId);
	if (!letter) return NOT_FOUND;
	if (letter.fromId !== userId) return NOT_ALLOWED;
	if (!absent(letter.openedAt)) return OPENED;
	return letter;
}

const isAnswer = (value: object): value is Answer => 'status' in value && !('$id' in value);

async function change(userId: string, body: Record<string, unknown>, { store }: Deps) {
	const problems: Problems = {};
	if (!isAppwriteId(body.letterId)) problems.letterId = 'letter';
	const text = checkLetterText(body.text);
	if (!text.ok) problems.text = text.problem;
	if (!text.ok || !isAppwriteId(body.letterId)) return invalid(problems);

	const letter = await ownUnopened(store, userId, body.letterId);
	if (isAnswer(letter)) return letter;
	if (!(await store.getBody(letter.$id))) return NOT_FOUND;
	const changed = await store.updateBody(letter.$id, { data: { text: text.value } });
	return { status: 200, body: { body: changed } };
}

async function takeBack(userId: string, body: Record<string, unknown>, { store }: Deps) {
	if (!isAppwriteId(body.letterId)) return invalid({ letterId: 'letter' });
	const letter = await ownUnopened(store, userId, body.letterId);
	if (isAnswer(letter)) return letter;
	// The photo, the body, then the envelope last: sent again, it finishes.
	const words = await store.getBody(letter.$id);
	if (words) {
		if (typeof words.photoId === 'string') await store.deletePhoto(words.photoId);
		await store.deleteBody(letter.$id);
	}
	await store.deleteLetter(letter.$id);
	return { status: 200, body: { letterId: letter.$id } };
}

async function open(userId: string, body: Record<string, unknown>, { store, now }: Deps) {
	if (!isAppwriteId(body.letterId)) return invalid({ letterId: 'letter' });
	const letter = await store.getLetter(body.letterId);
	if (!letter) return NOT_FOUND;
	if (letter.toId !== userId) return NOT_ALLOWED;
	const opensAt = letter.opensAt as string;
	if (!canOpen({ opensAt }, now()))
		return {
			status: 403,
			body: { error: 'not-yet', nextAt: new Date(Date.parse(opensAt)).toISOString() }
		};

	// The reads first, openedAt last: a run cut short is finished by opening again.
	let words = await store.getBody(letter.$id);
	if (!words) return NOT_FOUND;
	const both = [readFor(letter.fromId as string), readFor(userId)];
	if (!(words.$permissions ?? []).includes(readFor(userId)))
		words = await store.updateBody(letter.$id, { permissions: both });
	if (typeof words.photoId === 'string') {
		const photo = await store.getPhoto(words.photoId);
		if (photo && !photo.$permissions.includes(readFor(userId)))
			await store.updatePhoto(photo.$id, { name: photo.name, permissions: both });
	}
	const opened = absent(letter.openedAt)
		? await store.updateLetter(letter.$id, { openedAt: now().toISOString() })
		: letter;
	return { status: 200, body: { letter: opened, body: words } };
}

const ACTIONS = { send, change, takeBack, open } as const;

export async function handleLetters(req: LettersRequest, deps: Deps): Promise<Answer> {
	if (req.method !== 'POST') return { status: 405, body: { error: 'method' } };
	if (!req.userId) return { status: 401, body: { error: 'not-signed-in' } };

	const body = parseBody(req.bodyText);
	const action = typeof body.action === 'string' ? body.action : '';
	if (!Object.hasOwn(ACTIONS, action)) return invalid({ action: 'action' });

	try {
		return await ACTIONS[action as keyof typeof ACTIONS](req.userId, body, deps);
	} catch (e) {
		deps.logError(`letters: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
		return { status: 500, body: { error: 'unknown' } };
	}
}
