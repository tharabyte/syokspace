import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isAppwriteId } from './shared/note.ts';
import { LINKS_PER_NOTE, NOTE_MAX_CHARS, NOTES_PER_DAY } from './shared/limits.ts';
import {
	PUBLIC_READ,
	attachedPhotoName,
	handleNotes,
	linkRowId,
	ownerDelete,
	type NotesRequest,
	type NotesStore,
	type StoredFile,
	type StoredRow
} from './handler.ts';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR).toISOString();

type Write = { op: string; table: string; id: string; data?: object; permissions?: string[] };

// In-memory notes, replies, links and photos, keyed by id as Appwrite keys
// them: creating a row under an id that is taken answers null, as the real
// store does for a 409. Every write is recorded so a test sees exactly what
// the function sent and in what order; `failOn` breaks one operation and
// `race` runs inside a create, as a parallel run would.
function fakeStore(
	seed: {
		notes?: StoredRow[];
		links?: StoredRow[];
		photos?: StoredFile[];
		failOn?: string;
		/** Runs inside a create, before the row is written, as a parallel run would. */
		race?: { on: 'createNote' | 'createLink'; run: () => void };
	} = {}
) {
	const notes = new Map((seed.notes ?? []).map((r) => [r.$id, { ...r }]));
	const replies = new Map<string, StoredRow>();
	const links = new Map((seed.links ?? []).map((r) => [r.$id, { ...r }]));
	const photos = new Map((seed.photos ?? []).map((f) => [f.$id, { ...f }]));
	const writes: Write[] = [];
	let n = 0;
	const calls = new Map<string, number>();
	// failOn 'op' breaks every call of op; 'op:2' only the second.
	const fail = (op: string) => {
		const nth = (calls.get(op) ?? 0) + 1;
		calls.set(op, nth);
		if (seed.failOn === op || seed.failOn === `${op}:${nth}`)
			throw new Error(`${op} broke: database on fire`);
	};
	const raceOn = (op: string) => {
		if (seed.race?.on === op) seed.race.run();
	};
	const row = (id: string, data: object): StoredRow => ({
		$id: id,
		$createdAt: NOW.toISOString(),
		...data
	});
	const copy = <T>(value: T | undefined) => Promise.resolve(value ? { ...value } : null);

	const store: NotesStore = {
		recentNotesBy: (authorId, since, limit) => {
			fail('recentNotesBy');
			return Promise.resolve(
				[...notes.values()]
					.filter((r) => r.authorId === authorId && r.$createdAt > since)
					.sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
					.slice(0, limit)
			);
		},
		getNote: (id) => copy(notes.get(id)),
		createNote: (id, data, permissions) => {
			writes.push({ op: 'create', table: 'notes', id, data, permissions });
			fail('createNote');
			raceOn('createNote');
			if (notes.has(id)) return Promise.resolve(null);
			notes.set(id, row(id, data));
			return copy(notes.get(id));
		},
		deleteNote: (id) => {
			writes.push({ op: 'delete', table: 'notes', id });
			fail('deleteNote');
			notes.delete(id);
			return Promise.resolve();
		},
		createReply: (data, permissions) => {
			const id = `reply-${++n}`;
			writes.push({ op: 'create', table: 'replies', id, data, permissions });
			const written = row(id, data);
			replies.set(id, written);
			return Promise.resolve({ ...written });
		},
		linksFrom: (noteId) => {
			fail('linksFrom');
			return Promise.resolve(
				[...links.values()].filter((l) => l.fromNoteId === noteId).map((l) => ({ ...l }))
			);
		},
		getLink: (id) => copy(links.get(id)),
		createLink: (id, data, permissions) => {
			writes.push({ op: 'create', table: 'links', id, data, permissions });
			fail('createLink');
			raceOn('createLink');
			if (links.has(id)) return Promise.resolve(null);
			links.set(id, row(id, data));
			return copy(links.get(id));
		},
		deleteLink: (id) => {
			writes.push({ op: 'delete', table: 'links', id });
			links.delete(id);
			return Promise.resolve();
		},
		getPhoto: (id) => copy(photos.get(id)),
		updatePhoto: (id, { name, permissions }) => {
			writes.push({ op: 'update', table: 'photos', id, data: { name }, permissions });
			fail('updatePhoto');
			photos.set(id, { $id: id, name, $permissions: [...permissions] });
			return Promise.resolve();
		}
	};
	return { store, notes, replies, links, photos, writes };
}

const RIN = 'user-rin';
const ANA = 'user-ana';
const DRAFT = 'draft-1';

const note = (id: string, authorId: string, extra: object = {}): StoredRow => ({
	$id: id,
	$createdAt: ago(48),
	authorId,
	place: 'star:91262',
	placeName: 'Vega',
	text: 'First clear night in weeks.',
	photoId: null,
	...extra
});

const link = (
	fromNoteId: string,
	to: { toNoteId?: string; toPlace?: string },
	extra: object = {}
): StoredRow => {
	const target =
		to.toNoteId !== undefined
			? { toNoteId: to.toNoteId, toPlace: null }
			: { toNoteId: null, toPlace: to.toPlace ?? '' };
	return {
		$id: linkRowId(fromNoteId, target),
		$createdAt: ago(1),
		fromNoteId,
		...target,
		authorId: RIN,
		...extra
	};
};

/** A photo as a signed-in person's upload leaves it: read, update and delete for them alone. */
const upload = (id: string, owner: string): StoredFile => ({
	$id: id,
	name: 'photo.jpg',
	$permissions: [`read("user:${owner}")`, `update("user:${owner}")`, `delete("user:${owner}")`]
});

function call(
	body: object | string,
	store: NotesStore,
	req: Partial<NotesRequest> = {},
	logged: string[] = []
) {
	return handleNotes(
		{
			method: 'POST',
			userId: RIN,
			bodyText: typeof body === 'string' ? body : JSON.stringify(body),
			...req
		},
		{ store, now: () => NOW, logError: (m) => logged.push(m) }
	);
}

const vega = {
	action: 'note',
	noteId: DRAFT,
	place: 'star:91262',
	placeName: 'Vega',
	text: 'Clear tonight.'
};
const vegaData = {
	authorId: RIN,
	place: 'star:91262',
	placeName: 'Vega',
	text: 'Clear tonight.',
	photoId: null
};

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

describe('link row ids', () => {
	it('names a link between two notes the same whichever way round', () => {
		const ab = linkRowId('note-a', { toNoteId: 'note-b', toPlace: null });
		expect(ab).toBe(linkRowId('note-b', { toNoteId: 'note-a', toPlace: null }));
		expect(ab).toBe(`n${sha('note-a|note-b').slice(0, 35)}`);
	});

	it('names a link to a place from its note and the place', () => {
		const id = linkRowId('note-a', { toNoteId: null, toPlace: 'gal:mw' });
		expect(id).toBe(`p${sha('note-a|gal:mw').slice(0, 35)}`);
		expect(id).not.toBe(linkRowId('note-b', { toNoteId: null, toPlace: 'gal:mw' }));
	});

	it('is a valid Appwrite id of 36 characters', () => {
		for (const id of [
			linkRowId('a', { toNoteId: 'b', toPlace: null }),
			linkRowId('a', { toNoteId: null, toPlace: 'star:0' })
		]) {
			expect(id).toHaveLength(36);
			expect(isAppwriteId(id)).toBe(true);
		}
	});
});

describe('Fn notes: every action', () => {
	it('takes only POST', async () => {
		const { store, writes } = fakeStore();
		for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
			expect(await call(vega, store, { method })).toEqual({
				status: 405,
				body: { error: 'method' }
			});
		}
		expect(writes).toEqual([]);
	});

	it('refuses a guest', async () => {
		const { store, writes } = fakeStore();
		expect(await call(vega, store, { userId: '' })).toEqual({
			status: 401,
			body: { error: 'not-signed-in' }
		});
		expect(writes).toEqual([]);
	});

	it('refuses a body that is not JSON, or an action it does not know', async () => {
		const { store, writes } = fakeStore();
		for (const body of ['note', '', 'null', '[]', { action: 'delete' }, {}]) {
			expect(await call(body, store)).toEqual({
				status: 400,
				body: { error: 'invalid', problems: { action: 'action' } }
			});
		}
		expect(writes).toEqual([]);
	});

	it('answers 500 unknown for anything else, logging the cause but never sending it', async () => {
		const { store } = fakeStore();
		const broken: NotesStore = {
			...store,
			recentNotesBy: () => Promise.reject(new Error('database on fire'))
		};
		const logged: string[] = [];
		const answer = await call(vega, broken, {}, logged);
		expect(answer).toEqual({ status: 500, body: { error: 'unknown' } });
		expect(JSON.stringify(answer)).not.toContain('fire');
		expect(logged.join('\n')).toContain('database on fire');
	});
});

describe('Fn notes: leave a note', () => {
	it('writes the cleaned note under the id the app made, readable by anyone and changeable by nobody', async () => {
		const { store, writes } = fakeStore();
		const answer = await call(
			{ ...vega, text: '  Clear\n\n\n\ntonight. ', placeName: ' Vega ' },
			store
		);
		const data = { ...vegaData, text: 'Clear\n\ntonight.' };
		expect(writes).toEqual([
			{ op: 'create', table: 'notes', id: DRAFT, data, permissions: [PUBLIC_READ] }
		]);
		expect(PUBLIC_READ).toBe('read("any")');
		expect(answer).toEqual({
			status: 200,
			body: { note: { $id: DRAFT, $createdAt: NOW.toISOString(), ...data } }
		});
	});

	it('takes the author from the caller only, whatever the body claims', async () => {
		const { store, writes } = fakeStore();
		await call({ ...vega, authorId: ANA, userId: ANA, $id: 'mine' }, store);
		expect(writes[0].data).toEqual(vegaData);
	});

	it.each([undefined, '', '_x', 'has space', 'a'.repeat(37), 7])(
		'refuses the note id %j: the app sends one Appwrite id per draft',
		async (noteId) => {
			const { store, writes } = fakeStore();
			expect(await call({ ...vega, noteId }, store)).toEqual({
				status: 400,
				body: { error: 'invalid', problems: { noteId: 'note' } }
			});
			expect(writes).toEqual([]);
		}
	);

	it.each(['gal:mw', 'gal:12', 'star:gl406', 'gen:s1.4.-2.7.3', 'gen:g1.0.-3.2'])(
		'takes a note on the sky place %s',
		async (place) => {
			const { store } = fakeStore();
			expect((await call({ ...vega, place }, store)).status).toBe(200);
		}
	);

	it.each(['st:6b14b7ea0017', 'moon:1', '', 'star:-1', 42, null, `star:gl1${'1'.repeat(70)}`])(
		'refuses the place %j: only sky places take notes in M3',
		async (place) => {
			const { store, writes } = fakeStore();
			expect(await call({ ...vega, place }, store)).toEqual({
				status: 400,
				body: { error: 'invalid', problems: { place: 'place' } }
			});
			expect(writes).toEqual([]);
		}
	);

	it('refuses text and place name the note rules refuse, naming every problem', async () => {
		const { store, writes } = fakeStore();
		const body = { action: 'note', text: 'a'.repeat(NOTE_MAX_CHARS + 1), placeName: '' };
		expect(await call(body, store)).toEqual({
			status: 400,
			body: {
				error: 'invalid',
				problems: {
					noteId: 'note',
					place: 'place',
					text: 'text-too-long',
					placeName: 'place-name'
				}
			}
		});
		expect(writes).toEqual([]);
	});

	it('refuses a photo id or a link that is not one, or a link to the note itself', async () => {
		const { store, writes } = fakeStore();
		for (const extra of [
			{ photoId: 'has space' },
			{ photoId: 7 },
			{ link: { toNoteId: '_x' } },
			{ link: { toPlace: 'st:abc' } },
			{ link: { toNoteId: 'note-a', toPlace: 'star:0' } },
			{ link: {} },
			{ link: 'note-a' },
			{ link: { toNoteId: DRAFT } }
		]) {
			const answer = await call({ ...vega, ...extra }, store);
			expect(answer.status, JSON.stringify(extra)).toBe(400);
		}
		expect(await call({ ...vega, photoId: '', link: { toPlace: 'nowhere' } }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { photoId: 'photo', link: 'link' } }
		});
		expect(await call({ ...vega, link: { toNoteId: DRAFT } }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { link: 'link-self' } }
		});
		expect(writes).toEqual([]);
	});

	it(`allows ${NOTES_PER_DAY} notes in 24 hours, then answers 429 with when the next one is allowed`, async () => {
		const mine = [1, 3, 5, 20, 23].map((h, i) => note(`n${i}`, RIN, { $createdAt: ago(h) }));
		const old = note('old', RIN, { $createdAt: ago(25) });
		const others = [1, 2].map((h, i) => note(`a${i}`, ANA, { $createdAt: ago(h) }));
		const { store, writes } = fakeStore({ notes: [...mine, old, ...others] });
		expect(await call(vega, store)).toEqual({
			status: 429,
			// the oldest of the five, 23 hours ago, turns 24 hours old in one hour
			body: { error: 'too-many', nextAt: new Date(NOW.getTime() + HOUR).toISOString() }
		});
		expect(writes).toEqual([]);
	});

	it('counts a rolling 24 hours: the fifth note from 25 hours ago no longer counts', async () => {
		const mine = [1, 3, 5, 20, 25].map((h, i) => note(`n${i}`, RIN, { $createdAt: ago(h) }));
		const { store } = fakeStore({ notes: mine });
		expect((await call(vega, store)).status).toBe(200);
	});

	it('does not count anyone else, or replies', async () => {
		const theirs = [1, 2, 3, 4, 5].map((h) => note(`a${h}`, ANA, { $createdAt: ago(h) }));
		const { store } = fakeStore({ notes: theirs });
		expect((await call(vega, store)).status).toBe(200);
	});

	describe('sent again with the same note id', () => {
		it('hands back the note already written, with its link, and writes nothing', async () => {
			const first = fakeStore({ notes: [note('other', ANA)], photos: [upload('pic-1', RIN)] });
			const body = { ...vega, photoId: 'pic-1', link: { toNoteId: 'other' } };
			const posted = await call(body, first.store);
			expect(posted.status).toBe(200);
			const before = first.writes.length;
			expect(await call(body, first.store)).toEqual(posted);
			expect(first.writes).toHaveLength(before);
			expect([...first.notes.keys()]).toEqual(['other', DRAFT]);
		});

		it('answers 403 when that id is someone else’s note, writing nothing', async () => {
			const { store, writes, notes } = fakeStore({ notes: [note(DRAFT, ANA)] });
			expect(await call(vega, store)).toEqual({ status: 403, body: { error: 'not-allowed' } });
			expect(writes).toEqual([]);
			expect(notes.get(DRAFT)?.authorId).toBe(ANA);
		});

		it('finishes a run cut short after its link and photo: reuses both and writes the note', async () => {
			const leftLink = link(DRAFT, { toPlace: 'gal:mw' }, { $createdAt: ago(0.1) });
			const leftPhoto: StoredFile = {
				$id: 'pic-1',
				name: attachedPhotoName(DRAFT, RIN),
				$permissions: [PUBLIC_READ]
			};
			const { store, writes, links, photos } = fakeStore({
				links: [leftLink],
				photos: [leftPhoto]
			});
			const answer = await call({ ...vega, photoId: 'pic-1', link: { toPlace: 'gal:mw' } }, store);
			expect(answer).toEqual({
				status: 200,
				body: {
					note: { $id: DRAFT, $createdAt: NOW.toISOString(), ...vegaData, photoId: 'pic-1' },
					link: leftLink
				}
			});
			// the link row was tried, collided and was reused; the photo was left as it was
			expect(writes.map((w) => [w.op, w.table])).toEqual([
				['create', 'links'],
				['create', 'notes']
			]);
			expect([...links.values()]).toEqual([leftLink]);
			expect(photos.get('pic-1')).toEqual(leftPhoto);
		});

		it('hands back the note a parallel run wrote first, without undoing what that run relies on', async () => {
			const parallel = fakeStore({ photos: [upload('pic-1', RIN)] });
			const { store, notes, links, photos } = parallel;
			const body = { ...vega, photoId: 'pic-1', link: { toPlace: 'gal:mw' } };
			const [a, b] = await Promise.all([call(body, store), call(body, store)]);
			expect(a).toEqual(b);
			expect(a.status).toBe(200);
			expect([...notes.keys()]).toEqual([DRAFT]);
			expect([...links.keys()]).toEqual([linkRowId(DRAFT, { toNoteId: null, toPlace: 'gal:mw' })]);
			expect(photos.get('pic-1')?.$permissions).toEqual([PUBLIC_READ]);
		});

		it('refuses a photo made public for another draft', async () => {
			const elsewhere: StoredFile = {
				$id: 'pic-1',
				name: attachedPhotoName('draft-2', RIN),
				$permissions: [PUBLIC_READ]
			};
			const { store, writes } = fakeStore({ photos: [elsewhere] });
			expect(await call({ ...vega, photoId: 'pic-1' }, store)).toEqual({
				status: 403,
				body: { error: 'not-allowed' }
			});
			expect(writes).toEqual([]);
		});

		it('refuses a photo someone else made public for a draft with the same id', async () => {
			const theirs: StoredFile = {
				$id: 'pic-1',
				name: attachedPhotoName(DRAFT, ANA),
				$permissions: [PUBLIC_READ]
			};
			const { store } = fakeStore({ photos: [theirs] });
			expect((await call({ ...vega, photoId: 'pic-1' }, store)).status).toBe(403);
		});
	});

	describe('notes a day, counted again once the note is written', () => {
		it('takes the note back when a parallel run filled the day first', async () => {
			const mine = [1, 3, 5, 20].map((h, i) => note(`n${i}`, RIN, { $createdAt: ago(h) }));
			const { store, notes, links, photos } = fakeStore({
				notes: mine,
				photos: [upload('pic-1', RIN)],
				// a parallel run wrote its note a moment before this one
				race: {
					on: 'createNote',
					run: () => void notes.set('racer', note('racer', RIN, { $createdAt: ago(0.5) }))
				}
			});
			const answer = await call({ ...vega, photoId: 'pic-1', link: { toPlace: 'gal:mw' } }, store);
			expect(answer).toEqual({
				status: 429,
				// the oldest of the five left, 20 hours ago, turns 24 hours old in four
				body: { error: 'too-many', nextAt: new Date(NOW.getTime() + 4 * HOUR).toISOString() }
			});
			expect(notes.has(DRAFT)).toBe(false);
			expect(notes.has('racer')).toBe(true);
			expect([...links.keys()]).toEqual([]);
			expect(photos.get('pic-1')).toEqual(upload('pic-1', RIN));
		});

		it('keeps the note when it was written before the parallel one', async () => {
			const mine = [1, 3, 5, 20].map((h, i) => note(`n${i}`, RIN, { $createdAt: ago(h) }));
			const { store, notes } = fakeStore({
				notes: mine,
				// written at the same moment, but its id sorts after this one
				race: {
					on: 'createNote',
					run: () => void notes.set('later', note('later', RIN, { $createdAt: NOW.toISOString() }))
				}
			});
			expect((await call(vega, store)).status).toBe(200);
			expect(notes.has(DRAFT)).toBe(true);
			expect(notes.has('later')).toBe(true);
		});

		it('keeps the note, and logs why, when the second count cannot be read', async () => {
			const { store, notes } = fakeStore({ failOn: 'recentNotesBy:2' });
			const logged: string[] = [];
			expect((await call(vega, store, {}, logged)).status).toBe(200);
			expect(notes.has(DRAFT)).toBe(true);
			expect(logged.join('\n')).toContain('recentNotesBy broke');
		});
	});

	describe('with a photo', () => {
		it('makes your own upload readable by anyone before the note, and by nobody else to change', async () => {
			const { store, writes, photos } = fakeStore({ photos: [upload('pic-1', RIN)] });
			const answer = await call({ ...vega, photoId: 'pic-1' }, store);
			expect(answer.status).toBe(200);
			expect(writes.map((w) => [w.op, w.table])).toEqual([
				['update', 'photos'],
				['create', 'notes']
			]);
			expect(writes[1].data).toMatchObject({ photoId: 'pic-1' });
			expect(photos.get('pic-1')).toEqual({
				$id: 'pic-1',
				name: attachedPhotoName(DRAFT, RIN),
				$permissions: [PUBLIC_READ]
			});
		});

		it('answers 404 for a photo that is not there', async () => {
			const { store, writes } = fakeStore();
			expect(await call({ ...vega, photoId: 'pic-1' }, store)).toEqual({
				status: 404,
				body: { error: 'not-found' }
			});
			expect(writes).toEqual([]);
		});

		it('answers 403 for someone else’s photo', async () => {
			const { store, writes } = fakeStore({ photos: [upload('pic-1', ANA)] });
			expect(await call({ ...vega, photoId: 'pic-1' }, store)).toEqual({
				status: 403,
				body: { error: 'not-allowed' }
			});
			expect(writes).toEqual([]);
		});

		it('answers 403 for a photo already on a note: attaching took away every delete right', async () => {
			const { store, writes } = fakeStore({ photos: [upload('pic-1', RIN)] });
			expect((await call({ ...vega, photoId: 'pic-1' }, store)).status).toBe(200);
			expect(await call({ ...vega, noteId: 'draft-2', photoId: 'pic-1' }, store)).toEqual({
				status: 403,
				body: { error: 'not-allowed' }
			});
			expect(writes.filter((w) => w.table === 'notes')).toHaveLength(1);
		});

		it('reads ownership as the delete right of the caller alone, not of everyone signed in', async () => {
			const shared = {
				$id: 'pic-1',
				name: 'photo.jpg',
				$permissions: ['read("any")', 'delete("users")']
			};
			const { store } = fakeStore({ photos: [shared] });
			expect((await call({ ...vega, photoId: 'pic-1' }, store)).status).toBe(403);
			expect(ownerDelete(RIN)).toBe(`delete("user:${RIN}")`);
		});

		it('writes no note, and gives the photo its own rights back, when the photo cannot be changed', async () => {
			const { store, notes, photos } = fakeStore({
				photos: [upload('pic-1', RIN)],
				failOn: 'updatePhoto'
			});
			const answer = await call({ ...vega, photoId: 'pic-1' }, store);
			expect(answer).toEqual({ status: 500, body: { error: 'unknown' } });
			expect([...notes.keys()]).toEqual([]);
			expect(photos.get('pic-1')).toEqual(upload('pic-1', RIN));
		});
	});

	describe('with a link', () => {
		it('writes the link first, under its fixed id, and the note last', async () => {
			const { store, writes } = fakeStore({ notes: [note('other', ANA)] });
			const answer = await call({ ...vega, link: { toNoteId: 'other' } }, store);
			const data = { fromNoteId: DRAFT, toNoteId: 'other', toPlace: null, authorId: RIN };
			const id = linkRowId(DRAFT, { toNoteId: 'other', toPlace: null });
			expect(writes).toEqual([
				{ op: 'create', table: 'links', id, data, permissions: [PUBLIC_READ] },
				{ op: 'create', table: 'notes', id: DRAFT, data: vegaData, permissions: [PUBLIC_READ] }
			]);
			expect(answer).toMatchObject({
				status: 200,
				body: { note: { $id: DRAFT }, link: { $id: id, ...data } }
			});
		});

		it('links the new note to a sky place', async () => {
			const { store, writes } = fakeStore();
			const answer = await call({ ...vega, link: { toPlace: 'gal:mw' } }, store);
			expect(answer.status).toBe(200);
			expect(writes[0]).toMatchObject({
				id: linkRowId(DRAFT, { toNoteId: null, toPlace: 'gal:mw' }),
				data: { fromNoteId: DRAFT, toNoteId: null, toPlace: 'gal:mw', authorId: RIN }
			});
		});

		it('answers 404 for a note that is not there, writing nothing', async () => {
			const { store, writes } = fakeStore();
			expect(await call({ ...vega, link: { toNoteId: 'gone' } }, store)).toEqual({
				status: 404,
				body: { error: 'not-found' }
			});
			expect(writes).toEqual([]);
		});

		it('answers 409 linked when the id is taken by someone else’s link, writing no note or photo', async () => {
			const theirs = link(DRAFT, { toPlace: 'gal:mw' }, { authorId: ANA });
			const { store, writes, photos } = fakeStore({
				links: [theirs],
				photos: [upload('pic-1', RIN)]
			});
			expect(await call({ ...vega, photoId: 'pic-1', link: { toPlace: 'gal:mw' } }, store)).toEqual(
				{ status: 409, body: { error: 'linked' } }
			);
			expect(writes.map((w) => [w.op, w.table])).toEqual([['create', 'links']]);
			expect(photos.get('pic-1')).toEqual(upload('pic-1', RIN));
		});

		it('writes nothing more, and leaves the photo alone, when the link cannot be written', async () => {
			const { store, notes, links, photos } = fakeStore({
				notes: [note('other', ANA)],
				photos: [upload('pic-1', RIN)],
				failOn: 'createLink'
			});
			const answer = await call({ ...vega, photoId: 'pic-1', link: { toNoteId: 'other' } }, store);
			expect(answer).toEqual({ status: 500, body: { error: 'unknown' } });
			expect([...notes.keys()]).toEqual(['other']);
			expect([...links.keys()]).toEqual([]);
			expect(photos.get('pic-1')).toEqual(upload('pic-1', RIN));
		});

		it('takes the link back, and the photo’s rights, when the note cannot be written', async () => {
			const { store, notes, links, photos, writes } = fakeStore({
				notes: [note('other', ANA)],
				photos: [upload('pic-1', RIN)],
				failOn: 'createNote'
			});
			const answer = await call({ ...vega, photoId: 'pic-1', link: { toNoteId: 'other' } }, store);
			expect(answer).toEqual({ status: 500, body: { error: 'unknown' } });
			expect([...notes.keys()]).toEqual(['other']);
			expect([...links.keys()]).toEqual([]);
			expect(photos.get('pic-1')).toEqual(upload('pic-1', RIN));
			expect(writes.map((w) => [w.op, w.table])).toEqual([
				['create', 'links'],
				['update', 'photos'],
				['create', 'notes'],
				['update', 'photos'],
				['delete', 'links']
			]);
		});
	});
});

describe('Fn notes: reply', () => {
	it('writes the cleaned reply under the caller, readable by anyone', async () => {
		const { store, writes } = fakeStore({ notes: [note('note-a', ANA)] });
		const answer = await call(
			{ action: 'reply', noteId: 'note-a', text: ' Same here. ', authorId: ANA },
			store
		);
		const data = { noteId: 'note-a', authorId: RIN, text: 'Same here.' };
		expect(writes).toEqual([
			{ op: 'create', table: 'replies', id: 'reply-1', data, permissions: [PUBLIC_READ] }
		]);
		expect(answer).toEqual({
			status: 200,
			body: { reply: { $id: 'reply-1', $createdAt: NOW.toISOString(), ...data } }
		});
	});

	it('refuses a bad note id or text, naming both', async () => {
		const { store, writes } = fakeStore();
		expect(await call({ action: 'reply', noteId: '', text: '' }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { noteId: 'note', text: 'text-empty' } }
		});
		expect(writes).toEqual([]);
	});

	it('answers 404 for a note that is not there', async () => {
		const { store, writes } = fakeStore();
		expect(await call({ action: 'reply', noteId: 'gone', text: 'Hello' }, store)).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
		expect(writes).toEqual([]);
	});

	it('does not count against notes a day', async () => {
		const mine = [1, 2, 3, 4, 5].map((h) => note(`n${h}`, RIN, { $createdAt: ago(h) }));
		const { store } = fakeStore({ notes: mine });
		expect((await call({ action: 'reply', noteId: 'n1', text: 'More.' }, store)).status).toBe(200);
	});
});

describe('Fn notes: link', () => {
	const seed = () => ({ notes: [note('mine', RIN), note('theirs', ANA), note('mine-2', RIN)] });

	it('links your note to another note under the pair’s id, readable by anyone', async () => {
		const { store, writes } = fakeStore(seed());
		const answer = await call({ action: 'link', fromNoteId: 'mine', toNoteId: 'theirs' }, store);
		const data = { fromNoteId: 'mine', toNoteId: 'theirs', toPlace: null, authorId: RIN };
		const id = linkRowId('mine', { toNoteId: 'theirs', toPlace: null });
		expect(writes).toEqual([
			{ op: 'create', table: 'links', id, data, permissions: [PUBLIC_READ] }
		]);
		expect(answer).toEqual({
			status: 200,
			body: { link: { $id: id, $createdAt: NOW.toISOString(), ...data } }
		});
	});

	it('links your note to a sky place', async () => {
		const { store } = fakeStore(seed());
		const answer = await call({ action: 'link', fromNoteId: 'mine', toPlace: 'star:0' }, store);
		expect(answer).toMatchObject({
			status: 200,
			body: { link: { toNoteId: null, toPlace: 'star:0' } }
		});
	});

	it('refuses a malformed request, naming the problems', async () => {
		const { store, writes } = fakeStore(seed());
		expect(await call({ action: 'link', fromNoteId: '', toPlace: 'st:abc' }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { fromNoteId: 'note', link: 'link' } }
		});
		expect(writes).toEqual([]);
	});

	it('refuses a note linked to itself', async () => {
		const { store, writes } = fakeStore(seed());
		expect(await call({ action: 'link', fromNoteId: 'mine', toNoteId: 'mine' }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { link: 'link-self' } }
		});
		expect(writes).toEqual([]);
	});

	it('answers 404 when either note is not there', async () => {
		const { store, writes } = fakeStore(seed());
		for (const body of [
			{ action: 'link', fromNoteId: 'gone', toNoteId: 'theirs' },
			{ action: 'link', fromNoteId: 'mine', toNoteId: 'gone' }
		]) {
			expect(await call(body, store)).toEqual({ status: 404, body: { error: 'not-found' } });
		}
		expect(writes).toEqual([]);
	});

	it('answers 403 for a note that is not yours', async () => {
		const { store, writes } = fakeStore(seed());
		expect(await call({ action: 'link', fromNoteId: 'theirs', toNoteId: 'mine' }, store)).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(writes).toEqual([]);
	});

	it('answers 409 linked for the same link twice, to a note or a place, writing nothing', async () => {
		const { store, writes } = fakeStore({
			...seed(),
			links: [link('mine', { toNoteId: 'theirs' }), link('mine', { toPlace: 'gal:mw' })]
		});
		for (const body of [
			{ action: 'link', fromNoteId: 'mine', toNoteId: 'theirs' },
			{ action: 'link', fromNoteId: 'mine', toPlace: 'gal:mw' }
		]) {
			expect(await call(body, store)).toEqual({ status: 409, body: { error: 'linked' } });
		}
		expect(writes).toEqual([]);
	});

	it('answers 409 linked when the other note already links back: both ways share one id', async () => {
		const back = link('mine-2', { toNoteId: 'mine' });
		const { store, links } = fakeStore({ ...seed(), links: [back] });
		expect(await call({ action: 'link', fromNoteId: 'mine', toNoteId: 'mine-2' }, store)).toEqual({
			status: 409,
			body: { error: 'linked' }
		});
		expect([...links.values()]).toEqual([back]);
	});

	it('makes one row when the same link is asked for twice at once', async () => {
		const { store, links } = fakeStore(seed());
		const body = { action: 'link', fromNoteId: 'mine', toNoteId: 'mine-2' };
		const answers = await Promise.all([call(body, store), call(body, store)]);
		expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
		expect(links.size).toBe(1);
	});

	it(`allows ${LINKS_PER_NOTE} links from one note, then answers 429 too-many`, async () => {
		const full = Array.from({ length: LINKS_PER_NOTE }, (_, i) =>
			link('mine', { toPlace: `star:${i + 1}` })
		);
		const { store, writes } = fakeStore({ ...seed(), links: full });
		expect(await call({ action: 'link', fromNoteId: 'mine', toNoteId: 'theirs' }, store)).toEqual({
			status: 429,
			body: { error: 'too-many' }
		});
		expect(writes).toEqual([]);
	});

	it('takes the new link back when a parallel run filled the note first', async () => {
		const almost = Array.from({ length: LINKS_PER_NOTE - 1 }, (_, i) =>
			link('mine', { toPlace: `star:${i + 1}` })
		);
		const racer = link('mine', { toPlace: 'gal:mw' }, { $createdAt: ago(0.5) });
		const { store, links } = fakeStore({
			...seed(),
			links: almost,
			race: { on: 'createLink', run: () => void links.set(racer.$id, racer) }
		});
		expect(await call({ action: 'link', fromNoteId: 'mine', toNoteId: 'theirs' }, store)).toEqual({
			status: 429,
			body: { error: 'too-many' }
		});
		expect([...links.keys()].sort()).toEqual([...almost, racer].map((l) => l.$id).sort());
	});
});
