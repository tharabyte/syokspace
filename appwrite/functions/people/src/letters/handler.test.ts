import { describe, expect, it } from 'vitest';
import { LETTER_MAX_CHARS, LETTERS_PER_DAY } from '../shared/limits.ts';
import {
	attachedPhotoName,
	handleLetters,
	ownerDelete,
	readFor,
	type LettersRequest,
	type LettersStore,
	type StoredFile,
	type StoredRow
} from './handler.ts';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR).toISOString();

const ANA = 'user-ana'; // founder of st-1
const RIN = 'user-rin'; // a member of st-1
const CAI = 'user-cai'; // invited to st-1
const DOV = 'user-dov'; // in no station

type Write = { op: string; table: string; id: string; data?: object; permissions?: string[] };

const people = [
	{ userId: ANA, role: 'founder' },
	{ userId: RIN, role: 'member' },
	{ userId: CAI, role: 'invited' }
].map((p, i) => ({ $id: `m-${i}`, $createdAt: at(-100), stationId: 'st-1', ...p }));

// In-memory envelopes, bodies and photos keyed by id as Appwrite keys them: a
// create under a taken id answers null, as the real store does for a 409.
// Every write is recorded so a test sees what the function sent and in what
// order; `failOn` breaks one operation, `race` runs inside a create.
function fakeStore(
	seed: {
		letters?: StoredRow[];
		bodies?: StoredRow[];
		photos?: StoredFile[];
		/** Records of letters sent (D-046), by letter id. */
		posts?: StoredRow[];
		failOn?: string;
		race?: { on: 'createLetter' | 'createBody'; run: () => void };
	} = {}
) {
	const byId = <T extends { $id: string }>(rows: T[] = []) =>
		new Map(rows.map((r) => [r.$id, { ...r }]));
	const letters = byId(seed.letters);
	const bodies = byId(seed.bodies);
	const photos = byId(seed.photos);
	const writes: Write[] = [];
	const posts = byId(seed.posts);
	/** Writes to posts, kept apart so `writes` stays about letters, bodies and photos. */
	const postWrites: Write[] = [];
	/** Every write of either kind, in order. */
	const log: string[] = [];
	const fail = (op: string) => {
		if (seed.failOn === op) throw new Error(`${op} broke: database on fire`);
	};
	const row = (id: string, data: object, permissions: string[]): StoredRow => ({
		$id: id,
		$createdAt: NOW.toISOString(),
		$permissions: [...permissions],
		...data
	});
	const copy = <T>(value: T | undefined) => Promise.resolve(value ? { ...value } : null);

	const store: LettersStore = {
		membersOf: (stationId) =>
			Promise.resolve(people.filter((p) => p.stationId === stationId).map((p) => ({ ...p }))),
		recentLettersBy: (fromId, since, limit) =>
			Promise.resolve(
				[...letters.values()]
					.filter((l) => l.fromId === fromId && l.$createdAt > since)
					.sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
					.slice(0, limit)
			),
		recentPostsBy: (writerId, since, limit) =>
			Promise.resolve(
				[...posts.values()]
					.filter((r) => r.writerId === writerId && r.$createdAt > since)
					.sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
					.slice(0, limit)
					.map((r) => ({ ...r }))
			),
		getPost: (id) => copy(posts.get(id)),
		createPost: (id, data) => {
			postWrites.push({ op: 'create', table: 'posts', id, data });
			log.push(`create posts ${id}`);
			if (posts.has(id)) return Promise.resolve(null);
			posts.set(id, { $id: id, $createdAt: NOW.toISOString(), ...data });
			return copy(posts.get(id));
		},
		deletePost: (id) => {
			postWrites.push({ op: 'delete', table: 'posts', id });
			log.push(`delete posts ${id}`);
			posts.delete(id);
			return Promise.resolve();
		},
		prunePosts: (writerId, before) => {
			fail('prunePosts');
			for (const r of [...posts.values()])
				if (r.writerId === writerId && r.$createdAt <= before) {
					postWrites.push({ op: 'delete', table: 'posts', id: r.$id });
					posts.delete(r.$id);
				}
			return Promise.resolve();
		},
		getLetter: (id) => copy(letters.get(id)),
		createLetter: (id, data, permissions) => {
			log.push(`create letters ${id}`);
			writes.push({ op: 'create', table: 'letters', id, data, permissions });
			fail('createLetter');
			if (seed.race?.on === 'createLetter') seed.race.run();
			if (letters.has(id)) return Promise.resolve(null);
			letters.set(id, row(id, data, permissions));
			return copy(letters.get(id));
		},
		updateLetter: (id, data) => {
			writes.push({ op: 'update', table: 'letters', id, data });
			const there = letters.get(id)!;
			Object.assign(there, data);
			return Promise.resolve({ ...there });
		},
		deleteLetter: (id) => {
			writes.push({ op: 'delete', table: 'letters', id });
			letters.delete(id);
			return Promise.resolve();
		},
		getBody: (id) => copy(bodies.get(id)),
		createBody: (id, data, permissions) => {
			log.push(`create letter_bodies ${id}`);
			writes.push({ op: 'create', table: 'letter_bodies', id, data, permissions });
			if (seed.race?.on === 'createBody') seed.race.run();
			if (bodies.has(id)) return Promise.resolve(null);
			bodies.set(id, row(id, data, permissions));
			return copy(bodies.get(id));
		},
		updateBody: (id, { data, permissions }) => {
			writes.push({ op: 'update', table: 'letter_bodies', id, data, permissions });
			const there = bodies.get(id)!;
			Object.assign(there, data ?? {});
			if (permissions) there.$permissions = [...permissions];
			return Promise.resolve({ ...there });
		},
		deleteBody: (id) => {
			writes.push({ op: 'delete', table: 'letter_bodies', id });
			bodies.delete(id);
			return Promise.resolve();
		},
		getPhoto: (id) => copy(photos.get(id)),
		updatePhoto: (id, { name, permissions }) => {
			writes.push({ op: 'update', table: 'photos', id, data: { name }, permissions });
			photos.set(id, { $id: id, name, $permissions: [...permissions] });
			return Promise.resolve();
		},
		deletePhoto: (id) => {
			writes.push({ op: 'delete', table: 'photos', id });
			photos.delete(id);
			return Promise.resolve();
		}
	};
	return { store, letters, bodies, photos, writes, posts, postWrites, log };
}

function call(
	body: object | string,
	store: LettersStore,
	req: Partial<LettersRequest> = {},
	now = NOW
) {
	const logged: string[] = [];
	const answer = handleLetters(
		{
			method: 'POST',
			userId: RIN,
			bodyText: typeof body === 'string' ? body : JSON.stringify(body),
			...req
		},
		{ store, now: () => now, logError: (m) => logged.push(m) }
	);
	return Object.assign(answer, { logged });
}

const send = {
	action: 'send',
	letterId: 'draft-l',
	stationId: 'st-1',
	toId: ANA,
	text: '  Dear Ana,\n\n\n\nsee you at the harbour. ',
	opensAt: at(24)
};

/** A photo as a signed-in person's upload leaves it: read, update and delete for them alone. */
const upload = (id: string, owner: string): StoredFile => ({
	$id: id,
	name: 'photo.jpg',
	$permissions: [`read("user:${owner}")`, `update("user:${owner}")`, `delete("user:${owner}")`]
});

/** A letter from rin to ana, sent an hour ago, opening at `opensAt`. */
const sent = (opensAt = at(24), extra: object = {}) => ({
	letters: [
		{
			$id: 'l-1',
			$createdAt: at(-1),
			$permissions: [readFor(RIN), readFor(ANA)],
			stationId: 'st-1',
			fromId: RIN,
			toId: ANA,
			opensAt,
			openedAt: null,
			...extra
		}
	],
	bodies: [
		{
			$id: 'l-1',
			$createdAt: at(-1),
			$permissions: [readFor(RIN)],
			letterId: 'l-1',
			text: 'Hello.',
			photoId: 'pic-1'
		}
	],
	photos: [{ $id: 'pic-1', name: attachedPhotoName('l-1', RIN), $permissions: [readFor(RIN)] }]
});

describe('Fn people /letters: every action', () => {
	it('takes only POST, and refuses a guest', async () => {
		const { store } = fakeStore();
		expect(await call(send, store, { method: 'GET' })).toEqual({
			status: 405,
			body: { error: 'method' }
		});
		expect(await call(send, store, { userId: '' })).toEqual({
			status: 401,
			body: { error: 'not-signed-in' }
		});
	});

	it('refuses a body that is not JSON, or an action it does not know', async () => {
		const { store, writes } = fakeStore();
		for (const body of ['nope', { action: 'burn' }, { action: 'constructor' }])
			expect(await call(body, store)).toEqual({
				status: 400,
				body: { error: 'invalid', problems: { action: 'action' } }
			});
		expect(writes).toEqual([]);
	});

	it('answers 500 unknown for anything else, logging the cause but never sending it', async () => {
		const { store } = fakeStore({ failOn: 'createLetter' });
		const answer = call(send, store);
		expect(await answer).toEqual({ status: 500, body: { error: 'unknown' } });
		expect(answer.logged.join('\n')).toMatch(/database on fire/);
	});
});

describe('Fn people /letters: send', () => {
	it('writes the body for the writer alone, then the envelope for both, under the app’s id', async () => {
		const { store, writes } = fakeStore();
		const answer = await call(send, store);
		expect(answer.status).toBe(200);
		expect(writes).toEqual([
			{
				op: 'create',
				table: 'letter_bodies',
				id: 'draft-l',
				data: { letterId: 'draft-l', text: 'Dear Ana,\n\nsee you at the harbour.', photoId: null },
				permissions: [readFor(RIN)]
			},
			{
				op: 'create',
				table: 'letters',
				id: 'draft-l',
				data: { stationId: 'st-1', fromId: RIN, toId: ANA, opensAt: at(24), openedAt: null },
				permissions: [readFor(RIN), readFor(ANA)]
			}
		]);
		expect(answer.body).toMatchObject({
			letter: { $id: 'draft-l', fromId: RIN },
			body: { text: 'Dear Ana,\n\nsee you at the harbour.' }
		});
	});

	it('takes the writer from the caller only, whatever the body claims', async () => {
		const { store, letters } = fakeStore();
		await call({ ...send, fromId: CAI }, store);
		expect(letters.get('draft-l')?.fromId).toBe(RIN);
	});

	it('refuses bad values, naming each, and writes nothing', async () => {
		const { store, writes } = fakeStore();
		const body = {
			action: 'send',
			letterId: '_x',
			stationId: '',
			toId: 7,
			text: 'a'.repeat(LETTER_MAX_CHARS + 1),
			opensAt: at(-1),
			photoId: 'has space'
		};
		expect(await call(body, store)).toEqual({
			status: 400,
			body: {
				error: 'invalid',
				problems: {
					letterId: 'letter',
					stationId: 'station',
					toId: 'user',
					text: 'text-too-long',
					opensAt: 'opens-past',
					photoId: 'photo'
				}
			}
		});
		expect(await call({ ...send, toId: RIN }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { toId: 'to-self' } }
		});
		expect(await call({ ...send, opensAt: at(24 * 3651) }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { opensAt: 'opens-too-far' } }
		});
		expect(writes).toEqual([]);
	});

	it('is only between people in the station: not from or to the invited or strangers', async () => {
		const { store, writes } = fakeStore();
		for (const userId of [CAI, DOV])
			expect(await call({ ...send, toId: RIN }, store, { userId })).toEqual({
				status: 403,
				body: { error: 'not-allowed' }
			});
		// Someone who is not (or no longer) in the station: a problem with toId, not a missing thing.
		for (const toId of [CAI, DOV])
			expect(await call({ ...send, toId }, store)).toEqual({
				status: 400,
				body: { error: 'invalid', problems: { toId: 'not-member' } }
			});
		expect(await call({ ...send, stationId: 'gone' }, store)).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(writes).toEqual([]);
	});

	it(`allows ${LETTERS_PER_DAY} letters in 24 hours, then answers 429 with when the next is allowed`, async () => {
		const { store } = fakeStore();
		for (let i = 0; i < LETTERS_PER_DAY; i++)
			expect((await call({ ...send, letterId: `l-${i}` }, store)).status).toBe(200);
		expect(await call({ ...send, letterId: 'one-more' }, store)).toEqual({
			status: 429,
			body: { error: 'too-many', nextAt: at(24) }
		});
	});

	it('hands back the letter when the same draft is sent again; someone else’s id is refused', async () => {
		const { store, writes } = fakeStore();
		const first = await call(send, store);
		writes.length = 0;
		expect(await call(send, store)).toEqual(first);
		expect(writes).toEqual([]);
		expect(await call({ ...send, toId: RIN }, store, { userId: ANA })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
	});

	it('finishes a draft whose run was cut short after the body', async () => {
		const { store, letters } = fakeStore({
			bodies: [
				{
					$id: 'draft-l',
					$createdAt: at(-0.1),
					$permissions: [readFor(RIN)],
					letterId: 'draft-l',
					text: 'old',
					photoId: null
				}
			]
		});
		expect((await call(send, store)).status).toBe(200);
		expect(letters.get('draft-l')).toMatchObject({ fromId: RIN, toId: ANA });
	});

	it('carries on when a parallel try of the same draft wrote the body first', async () => {
		const fake = fakeStore({
			race: {
				on: 'createBody',
				run: () =>
					void fake.bodies.set('draft-l', {
						$id: 'draft-l',
						$createdAt: NOW.toISOString(),
						$permissions: [readFor(RIN)],
						letterId: 'draft-l',
						text: 'Dear Ana,\n\nsee you at the harbour.',
						photoId: null
					})
			}
		});
		const answer = await call(send, fake.store);
		expect(answer.status).toBe(200);
		expect(fake.letters.get('draft-l')).toMatchObject({ fromId: RIN, toId: ANA });
	});

	it('refuses a body under that id it did not write for the caller (403)', async () => {
		const { store } = fakeStore({
			bodies: [
				{ $id: 'draft-l', $createdAt: at(-0.1), $permissions: [readFor(ANA)], letterId: 'draft-l' }
			]
		});
		expect(await call(send, store)).toEqual({ status: 403, body: { error: 'not-allowed' } });
	});

	it('attaches your photo for you alone, and refuses one that is not yours', async () => {
		const { store, photos } = fakeStore({ photos: [upload('pic-1', RIN), upload('pic-2', ANA)] });
		expect((await call({ ...send, photoId: 'pic-1' }, store)).status).toBe(200);
		expect(photos.get('pic-1')).toEqual({
			$id: 'pic-1',
			name: attachedPhotoName('draft-l', RIN),
			$permissions: [readFor(RIN)]
		});
		expect(await call({ ...send, letterId: 'other', photoId: 'pic-2' }, store)).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(await call({ ...send, letterId: 'other', photoId: 'pic-1' }, store)).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(await call({ ...send, letterId: 'x', photoId: 'gone' }, store)).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
		expect(ownerDelete(RIN)).toBe('delete("user:user-rin")');
	});

	it('takes back the body and gives the photo back when the envelope cannot be written', async () => {
		const { store, bodies, photos } = fakeStore({
			photos: [upload('pic-1', RIN)],
			failOn: 'createLetter'
		});
		expect((await call({ ...send, photoId: 'pic-1' }, store)).status).toBe(500);
		expect(bodies.has('draft-l')).toBe(false);
		expect(photos.get('pic-1')).toEqual(upload('pic-1', RIN));
	});

	it('takes the letter back when parallel runs passed letters a day', async () => {
		const others = Array.from({ length: LETTERS_PER_DAY - 1 }, (_, i) => ({
			$id: `l-${i}`,
			$createdAt: at(-2),
			fromId: RIN
		}));
		const fake = fakeStore({
			letters: others,
			race: {
				on: 'createLetter',
				run: () => fake.letters.set('l-par', { $id: 'l-par', $createdAt: at(-1), fromId: RIN })
			}
		});
		expect((await call(send, fake.store)).status).toBe(429);
		expect(fake.letters.has('draft-l')).toBe(false);
		expect(fake.bodies.has('draft-l')).toBe(false);
	});
});

describe('Fn people /letters: change and take back', () => {
	it('changes the words while it is unopened, for its writer only', async () => {
		const { store, bodies } = fakeStore(sent());
		const changed = await call(
			{ action: 'change', letterId: 'l-1', text: ' Hello again. ' },
			store
		);
		expect(changed).toMatchObject({ status: 200, body: { body: { text: 'Hello again.' } } });
		expect(bodies.get('l-1')?.text).toBe('Hello again.');
		expect(
			await call({ action: 'change', letterId: 'l-1', text: 'Mine now.' }, store, { userId: ANA })
		).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(await call({ action: 'change', letterId: 'l-1', text: '' }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { text: 'text-empty' } }
		});
		expect(await call({ action: 'change', letterId: 'nope', text: 'x' }, store)).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
	});

	it('takes it back: the photo, the body, then the envelope', async () => {
		const { store, writes, letters, bodies, photos } = fakeStore(sent());
		expect(await call({ action: 'takeBack', letterId: 'l-1' }, store)).toEqual({
			status: 200,
			body: { letterId: 'l-1' }
		});
		expect(writes.map((w) => `${w.op} ${w.table}`)).toEqual([
			'delete photos',
			'delete letter_bodies',
			'delete letters'
		]);
		expect([letters.size, bodies.size, photos.size]).toEqual([0, 0, 0]);
	});

	it('refuses a change or a take back once it is opened (409), and a take back by anyone else', async () => {
		const { store, writes } = fakeStore(sent(at(-1), { openedAt: at(-0.5) }));
		for (const body of [
			{ action: 'change', letterId: 'l-1', text: 'Too late.' },
			{ action: 'takeBack', letterId: 'l-1' }
		])
			expect(await call(body, store)).toEqual({ status: 409, body: { error: 'opened' } });
		const other = fakeStore(sent());
		expect(
			await call({ action: 'takeBack', letterId: 'l-1' }, other.store, { userId: ANA })
		).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect([...writes, ...other.writes]).toEqual([]);
	});
});

describe('Fn people /letters: open', () => {
	it('refuses before its day (403 not-yet, saying when), and anyone but the recipient', async () => {
		const { store, writes } = fakeStore(sent(at(24)));
		expect(await call({ action: 'open', letterId: 'l-1' }, store, { userId: ANA })).toEqual({
			status: 403,
			body: { error: 'not-yet', nextAt: at(24) }
		});
		expect(await call({ action: 'open', letterId: 'l-1' }, store)).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(writes).toEqual([]);
	});

	it('from its day on, lets the recipient read the body and photo first, then marks it opened', async () => {
		const { store, writes, bodies, photos, letters } = fakeStore(sent(at(24)));
		const later = new Date(Date.parse(at(24)));
		const answer = await call({ action: 'open', letterId: 'l-1' }, store, { userId: ANA }, later);
		expect(answer).toMatchObject({
			status: 200,
			body: { letter: { openedAt: later.toISOString() }, body: { text: 'Hello.' } }
		});
		expect(writes.map((w) => `${w.op} ${w.table}`)).toEqual([
			'update letter_bodies',
			'update photos',
			'update letters'
		]);
		expect(bodies.get('l-1')?.$permissions).toEqual([readFor(RIN), readFor(ANA)]);
		expect(photos.get('pic-1')?.$permissions).toEqual([readFor(RIN), readFor(ANA)]);
		expect(letters.get('l-1')?.openedAt).toBe(later.toISOString());
	});

	it('opened again, hands it back as it is, writing nothing', async () => {
		const fake = fakeStore(sent(at(-2)));
		await call({ action: 'open', letterId: 'l-1' }, fake.store, { userId: ANA });
		fake.writes.length = 0;
		const again = await call({ action: 'open', letterId: 'l-1' }, fake.store, { userId: ANA });
		expect(again.status).toBe(200);
		expect(fake.writes).toEqual([]);
	});

	it('says when it opens in ISO form, as Appwrite’s +00:00 times are not', async () => {
		const stored = at(24).replace('Z', '+00:00');
		const { store } = fakeStore(sent(stored));
		expect(await call({ action: 'open', letterId: 'l-1' }, store, { userId: ANA })).toEqual({
			status: 403,
			body: { error: 'not-yet', nextAt: at(24) }
		});
	});

	it('answers 404 for a letter that is not there', async () => {
		const { store } = fakeStore();
		expect(await call({ action: 'open', letterId: 'l-9' }, store, { userId: ANA })).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
	});
});

// D-046: a letter counts toward letters a day for the day it was sent, even
// once taken back: each letter leaves a record a take back does not touch.
describe('Fn people /letters: letters a day survive a take back', () => {
	const post = (id: string, hoursAgo: number, writerId = RIN): StoredRow => ({
		$id: id,
		$createdAt: at(-hoursAgo),
		writerId,
		kind: 'letter'
	});

	it('writes a record under the letter’s id before the body and the envelope', async () => {
		const { store, log, posts } = fakeStore();
		expect((await call(send, store)).status).toBe(200);
		expect(log).toEqual([
			'create posts draft-l',
			'create letter_bodies draft-l',
			'create letters draft-l'
		]);
		expect(posts.get('draft-l')).toMatchObject({ writerId: RIN, kind: 'letter' });
	});

	it('a letter taken back still counts: five sent, one taken back, the next is refused', async () => {
		const fake = fakeStore();
		for (let i = 0; i < LETTERS_PER_DAY; i++)
			expect((await call({ ...send, letterId: `l-${i}` }, fake.store)).status).toBe(200);
		expect((await call({ action: 'takeBack', letterId: 'l-0' }, fake.store)).status).toBe(200);
		expect(fake.letters.has('l-0')).toBe(false);
		expect(await call({ ...send, letterId: 'one-more' }, fake.store)).toEqual({
			status: 429,
			body: { error: 'too-many', nextAt: at(24) }
		});
	});

	it('a draft sent again after a run cut short reuses its own record: it never counts twice', async () => {
		const others = Array.from({ length: LETTERS_PER_DAY - 1 }, (_, i) => post(`l-${i}`, 2));
		const { store, letters, postWrites } = fakeStore({ posts: [...others, post('draft-l', 0.1)] });
		expect((await call(send, store)).status).toBe(200);
		expect(letters.has('draft-l')).toBe(true);
		expect(postWrites.filter((w) => w.op === 'delete' && w.id === 'draft-l')).toEqual([]);
	});

	it('refuses a letter id whose record someone else wrote (403), writing nothing', async () => {
		const { store, writes } = fakeStore({ posts: [post('draft-l', 0.1, ANA)] });
		expect(await call(send, store)).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(writes).toEqual([]);
	});

	it('takes the record back when the envelope cannot be written', async () => {
		const { store, posts } = fakeStore({ failOn: 'createLetter' });
		expect((await call(send, store)).status).toBe(500);
		expect(posts.has('draft-l')).toBe(false);
	});

	it('deletes the record with a letter parallel runs took past the limit', async () => {
		const others = Array.from({ length: LETTERS_PER_DAY - 1 }, (_, i) => post(`l-${i}`, 2));
		const fake = fakeStore({
			posts: others,
			race: { on: 'createLetter', run: () => void fake.posts.set('l-par', post('l-par', 1)) }
		});
		expect((await call(send, fake.store)).status).toBe(429);
		expect(fake.letters.has('draft-l')).toBe(false);
		expect(fake.posts.has('draft-l')).toBe(false);
	});

	it('prunes the writer’s records older than a day once the letter is sent, no one else’s', async () => {
		const { store, posts } = fakeStore({
			posts: [post('old', 30), post('recent', 2), post('theirs-old', 30, ANA)]
		});
		expect((await call(send, store)).status).toBe(200);
		expect([...posts.keys()].sort()).toEqual(['draft-l', 'recent', 'theirs-old'].sort());
	});
});
