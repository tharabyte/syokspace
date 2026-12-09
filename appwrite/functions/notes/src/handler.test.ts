import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { NO_LONGER_HERE, REMOVED_NOTE, isAppwriteId } from './shared/note.ts';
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
		/** Records of notes posted (D-046), by note id. */
		posts?: StoredRow[];
		replies?: StoredRow[];
		links?: StoredRow[];
		photos?: StoredFile[];
		stations?: StoredRow[];
		members?: StoredRow[];
		failOn?: string;
		/** Runs inside a create, before the row is written, as a parallel run would. */
		race?: {
			on: 'createNote' | 'createLink' | 'createReply' | 'deleteNote' | 'updateNote' | 'deleteReply';
			run: () => void;
		};
		/** The write with this number (from 0) throws instead of landing, as a run cut short. */
		cutAt?: number;
	} = {}
) {
	const notes = new Map((seed.notes ?? []).map((r) => [r.$id, { ...r }]));
	const replies = new Map((seed.replies ?? []).map((r) => [r.$id, { ...r }]));
	const links = new Map((seed.links ?? []).map((r) => [r.$id, { ...r }]));
	const photos = new Map((seed.photos ?? []).map((f) => [f.$id, { ...f }]));
	const stations = new Map((seed.stations ?? []).map((r) => [r.$id, { ...r }]));
	const members = seed.members ?? [];
	const writes: Write[] = [];
	const posts = new Map((seed.posts ?? []).map((r) => [r.$id, { ...r }]));
	/** Writes to posts, kept apart so `writes` stays about notes, links and photos. */
	const postWrites: Write[] = [];
	/** Every write of either kind, in order. */
	const log: string[] = [];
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
	/** Records a write; the one numbered cutAt throws instead of landing. */
	const record = (w: Write) => {
		log.push(`${w.op} ${w.table} ${w.id}`);
		writes.push(w);
		if (seed.cutAt === writes.length - 1) throw new Error(`cut at ${w.op} ${w.table} ${w.id}`);
	};
	/** The reads each written note or reply has now, by id. */
	const reads = new Map<string, string[]>();
	const row = (id: string, data: object, permissions: string[] = []): StoredRow => {
		reads.set(id, [...permissions]);
		return { $id: id, $createdAt: NOW.toISOString(), ...data };
	};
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
		recentPostsBy: (writerId, since, limit) => {
			fail('recentPostsBy');
			return Promise.resolve(
				[...posts.values()]
					.filter((r) => r.writerId === writerId && r.$createdAt > since)
					.sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
					.slice(0, limit)
					.map((r) => ({ ...r }))
			);
		},
		getPost: (id) => copy(posts.get(id)),
		createPost: (id, data) => {
			postWrites.push({ op: 'create', table: 'posts', id, data });
			log.push(`create posts ${id}`);
			fail('createPost');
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
		getNote: (id) => copy(notes.get(id)),
		createNote: (id, data, permissions) => {
			log.push(`create notes ${id}`);
			writes.push({ op: 'create', table: 'notes', id, data, permissions });
			fail('createNote');
			raceOn('createNote');
			if (notes.has(id)) return Promise.resolve(null);
			notes.set(id, row(id, data, permissions));
			return copy(notes.get(id));
		},
		deleteNote: (id) => {
			record({ op: 'delete', table: 'notes', id });
			fail('deleteNote');
			notes.delete(id);
			raceOn('deleteNote');
			return Promise.resolve();
		},
		updateNote: (id, data) => {
			record({ op: 'update', table: 'notes', id, data });
			raceOn('updateNote');
			const there = notes.get(id);
			if (there) Object.assign(there, data);
			return Promise.resolve();
		},
		getReply: (id) => copy(replies.get(id)),
		repliesTo: (noteId) =>
			Promise.resolve(
				[...replies.values()]
					.filter((r) => r.noteId === noteId)
					.sort((a, b) => a.$id.localeCompare(b.$id))
					.map((r) => ({ ...r }))
			),
		deleteReply: (id) => {
			record({ op: 'delete', table: 'replies', id });
			replies.delete(id);
			raceOn('deleteReply');
			return Promise.resolve();
		},
		linksTo: (noteId) =>
			Promise.resolve(
				[...links.values()]
					.filter((l) => l.toNoteId === noteId)
					.sort((a, b) => a.$id.localeCompare(b.$id))
					.map((l) => ({ ...l }))
			),
		deletePhoto: (id) => {
			record({ op: 'delete', table: 'photos', id });
			photos.delete(id);
			return Promise.resolve();
		},
		createReply: (data, permissions) => {
			raceOn('createReply');
			const id = `reply-${++n}`;
			writes.push({ op: 'create', table: 'replies', id, data, permissions });
			const written = row(id, data, permissions);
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
			links.set(id, row(id, data, permissions));
			return copy(links.get(id));
		},
		deleteLink: (id) => {
			record({ op: 'delete', table: 'links', id });
			links.delete(id);
			return Promise.resolve();
		},
		setReads: (table, id, permissions) => {
			writes.push({ op: 'reads', table, id, permissions });
			reads.set(id, [...permissions]);
			return Promise.resolve();
		},
		getStation: (id) => copy(stations.get(id)),
		membersOf: (stationId) =>
			Promise.resolve(members.filter((m) => m.stationId === stationId).map((m) => ({ ...m }))),
		getPhoto: (id) => copy(photos.get(id)),
		updatePhoto: (id, { name, permissions }) => {
			writes.push({ op: 'update', table: 'photos', id, data: { name }, permissions });
			fail('updatePhoto');
			photos.set(id, { $id: id, name, $permissions: [...permissions] });
			return Promise.resolve();
		}
	};
	return { store, notes, replies, links, photos, writes, reads, seed, posts, postWrites, log };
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
		for (const body of ['note', '', 'null', '[]', { action: 'erase' }, {}]) {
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

	it.each(['st:_x', 'st:', 'moon:1', '', 'star:-1', 42, null, `star:gl1${'1'.repeat(70)}`])(
		'refuses the place %j: neither a sky place nor a station',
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
			{ link: { toPlace: 'st:_abc' } },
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
		expect(await call({ action: 'link', fromNoteId: '', toPlace: 'st:_abc' }, store)).toEqual({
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

describe('Fn notes: at a station', () => {
	const ANA_READ = 'read("user:user-ana")';
	const RIN_READ = 'read("user:user-rin")';
	const station = (id: string, visibility: 'public' | 'private', founderId = ANA): StoredRow => ({
		$id: id,
		$createdAt: ago(100),
		name: 'Harbour',
		place: 'star:91262',
		model: 'rotor-nexus',
		hue: 220,
		visibility,
		founderId
	});
	const member = (stationId: string, userId: string, role: string): StoredRow => ({
		$id: `m-${stationId}-${userId}`,
		$createdAt: ago(50),
		stationId,
		userId,
		role,
		joinedAt: role === 'invited' ? null : ago(50)
	});
	/** pub and priv, each founded by ana, rin a member, cai invited. */
	const seeded = (extra: Parameters<typeof fakeStore>[0] = {}) =>
		fakeStore({
			stations: [station('pub', 'public'), station('priv', 'private')],
			members: ['pub', 'priv'].flatMap((s) => [
				member(s, ANA, 'founder'),
				member(s, RIN, 'member'),
				member(s, 'user-cai', 'invited')
			]),
			...extra
		});
	const atStation = (stationId: string, extra: object = {}) => ({
		...vega,
		place: `st:${stationId}`,
		placeName: 'Harbour',
		...extra
	});

	it('takes a member’s note at a public station, readable by anyone', async () => {
		const { store, notes, writes } = seeded();
		const answer = await call(atStation('pub'), store);
		expect(answer.status).toBe(200);
		expect(notes.get(DRAFT)).toMatchObject({ place: 'st:pub', authorId: RIN });
		expect(writes.find((w) => w.table === 'notes')?.permissions).toEqual([PUBLIC_READ]);
	});

	it('gives a note at a private station a read for each member and the founder, nobody invited', async () => {
		const { store, writes } = seeded();
		expect((await call(atStation('priv'), store)).status).toBe(200);
		const create = writes.find((w) => w.table === 'notes');
		expect([...(create?.permissions ?? [])].sort()).toEqual([ANA_READ, RIN_READ].sort());
	});

	it('refuses an invited person and a stranger at either station (403), writing nothing', async () => {
		for (const who of ['user-cai', 'user-dov'])
			for (const s of ['pub', 'priv']) {
				const { store, writes } = seeded();
				expect(await call(atStation(s), store, { userId: who })).toEqual({
					status: 403,
					body: { error: 'not-allowed' }
				});
				expect(writes).toEqual([]);
			}
	});

	it('answers 404 for a station that is not there', async () => {
		const { store, writes } = seeded();
		expect(await call(atStation('gone'), store)).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
		expect(writes).toEqual([]);
	});

	it('gives a photo on a private station’s note the note’s reads, and a retry of the draft reuses it', async () => {
		const { store, photos } = seeded({ photos: [upload('pic-1', RIN)] });
		const body = atStation('priv', { photoId: 'pic-1' });
		const first = await call(body, store, {}, []);
		expect(first.status).toBe(200);
		expect([...photos.get('pic-1')!.$permissions].sort()).toEqual([ANA_READ, RIN_READ].sort());
		// The same draft again, once the note is gone: the photo is taken as made for it.
		await store.deleteNote(DRAFT);
		expect((await call(body, store)).status).toBe(200);
	});

	it('replies at a station only for members; at a private one the reply has the members’ reads', async () => {
		const { store, replies, writes } = seeded({
			notes: [note('n-priv', ANA, { place: 'st:priv' }), note('n-pub', ANA, { place: 'st:pub' })]
		});
		const ok = await call({ action: 'reply', noteId: 'n-priv', text: 'Here too.' }, store);
		expect(ok.status).toBe(200);
		expect([...replies.values()][0].noteId).toBe('n-priv');
		expect(writes.find((w) => w.table === 'replies')?.permissions?.sort()).toEqual(
			[ANA_READ, RIN_READ].sort()
		);
		for (const noteId of ['n-priv', 'n-pub'])
			expect(
				await call({ action: 'reply', noteId, text: 'Hi' }, store, { userId: 'user-cai' })
			).toEqual({ status: 403, body: { error: 'not-allowed' } });
	});

	it('never links a private station’s note, from or to, or to a private station’s place', async () => {
		const { store, writes } = seeded({
			notes: [
				note('n-priv', RIN, { place: 'st:priv' }),
				note('n-sky', RIN),
				note('n-pub', RIN, { place: 'st:pub' })
			]
		});
		const refused = { status: 400, body: { error: 'invalid', problems: { link: 'link-private' } } };
		for (const body of [
			{ action: 'link', fromNoteId: 'n-priv', toPlace: 'star:0' },
			{ action: 'link', fromNoteId: 'n-sky', toNoteId: 'n-priv' },
			{ action: 'link', fromNoteId: 'n-sky', toPlace: 'st:priv' },
			{ action: 'link', fromNoteId: 'n-pub', toNoteId: 'n-priv' },
			atStation('priv', { link: { toPlace: 'star:0' } }),
			{ ...vega, link: { toNoteId: 'n-priv' } },
			{ ...vega, link: { toPlace: 'st:priv' } }
		])
			expect(await call(body, store), JSON.stringify(body)).toEqual(refused);
		expect(writes).toEqual([]);
	});

	it('links to and from a public station for its members, and refuses others a link to its place', async () => {
		const { store } = seeded({
			notes: [note('n-sky', RIN), note('n-pub', RIN, { place: 'st:pub' })]
		});
		const toPlace = await call({ action: 'link', fromNoteId: 'n-sky', toPlace: 'st:pub' }, store);
		expect(toPlace).toMatchObject({ status: 200, body: { link: { toPlace: 'st:pub' } } });
		expect(toPlace.body.link).toBeDefined();
		const fromPub = await call({ action: 'link', fromNoteId: 'n-pub', toNoteId: 'n-sky' }, store);
		expect(fromPub.status).toBe(200);

		const other = seeded({ notes: [note('cai-sky', 'user-cai')] });
		expect(
			await call({ action: 'link', fromNoteId: 'cai-sky', toPlace: 'st:pub' }, other.store, {
				userId: 'user-cai'
			})
		).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(await call({ action: 'link', fromNoteId: 'n-sky', toPlace: 'st:gone' }, store)).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
	});

	it('refuses a link from a station note once its author is no longer in the station', async () => {
		const { store } = seeded({ notes: [note('n-pub', 'user-dov', { place: 'st:pub' })] });
		expect(
			await call({ action: 'link', fromNoteId: 'n-pub', toPlace: 'star:0' }, store, {
				userId: 'user-dov'
			})
		).toEqual({ status: 403, body: { error: 'not-allowed' } });
	});
	/** A private station whose member dov leaves while the run writes: ana founds, rin and dov are in. */
	function leavingDuring(
		on: 'createNote' | 'createReply',
		extra: Parameters<typeof fakeStore>[0] = {}
	) {
		const members = [
			member('priv', ANA, 'founder'),
			member('priv', RIN, 'member'),
			member('priv', 'user-dov', 'member')
		];
		return fakeStore({
			stations: [station('priv', 'private')],
			members,
			race: { on, run: () => void members.splice(2, 1) },
			...extra
		});
	}
	const DOV_READ = 'read("user:user-dov")';

	it('a note written at a private station while someone leaves ends without their read', async () => {
		const { store, reads, photos } = leavingDuring('createNote', {
			photos: [upload('pic-1', RIN)]
		});
		expect((await call(atStation('priv', { photoId: 'pic-1' }), store)).status).toBe(200);
		expect([...(reads.get(DRAFT) ?? [])].sort()).toEqual([ANA_READ, RIN_READ].sort());
		expect(photos.get('pic-1')?.$permissions).not.toContain(DOV_READ);
	});

	it('a reply written at a private station while someone leaves ends without their read', async () => {
		const { store, reads, replies } = leavingDuring('createReply', {
			notes: [note('n-priv', ANA, { place: 'st:priv' })]
		});
		expect((await call({ action: 'reply', noteId: 'n-priv', text: 'Hi' }, store)).status).toBe(200);
		const [written] = [...replies.keys()];
		expect([...(reads.get(written) ?? [])].sort()).toEqual([ANA_READ, RIN_READ].sort());
	});

	it('a photo made public by a cut run at a sky place takes the private station’s reads when the draft is sent again there', async () => {
		const { store, photos } = seeded({
			photos: [{ $id: 'pic-1', name: attachedPhotoName(DRAFT, RIN), $permissions: [PUBLIC_READ] }]
		});
		expect((await call(atStation('priv', { photoId: 'pic-1' }), store)).status).toBe(200);
		expect([...photos.get('pic-1')!.$permissions].sort()).toEqual([ANA_READ, RIN_READ].sort());
	});
});

// D-045: a note its writer deletes goes, unless someone else replied: then it
// stays as a removed note, its words, photo and writer gone, the replies kept.
describe('Fn notes: delete', () => {
	const reply = (id: string, noteId: string, authorId: string): StoredRow => ({
		$id: id,
		$createdAt: ago(2),
		noteId,
		authorId,
		text: `${authorId} says hello`
	});
	/**
	 * Rin's note n1 with photo p1 at Vega, her link from it to a place, her link
	 * from her other note n2 to it, and Ana's link from n3 to it; replies as given.
	 */
	function world(replies: StoredRow[]) {
		return fakeStore({
			notes: [
				note('n1', RIN, { photoId: 'p1', text: 'Only words I meant to keep.' }),
				note('n2', RIN),
				note('n3', ANA)
			],
			replies,
			links: [
				link('n1', { toPlace: 'star:0' }),
				link('n2', { toNoteId: 'n1' }),
				link('n3', { toNoteId: 'n1' }, { authorId: ANA })
			],
			photos: [{ $id: 'p1', name: attachedPhotoName('n1', RIN), $permissions: [PUBLIC_READ] }]
		});
	}
	const del = { action: 'delete', noteId: 'n1' };
	const rinLinkFrom = linkRowId('n1', { toNoteId: null, toPlace: 'star:0' });
	const linkBetween = (a: string, b: string) => linkRowId(a, { toNoteId: b, toPlace: null });

	it('refuses a bad note id, writing nothing', async () => {
		const { store, writes } = world([]);
		expect(await call({ action: 'delete', noteId: '' }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { noteId: 'note' } }
		});
		expect(writes).toEqual([]);
	});

	it('answers 404 for a note that is not there, so the app takes a delete sent again as done', async () => {
		const { store, writes } = world([]);
		expect(await call({ action: 'delete', noteId: 'gone' }, store)).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
		expect(writes).toEqual([]);
	});

	it('is the writer’s alone (403), whatever the body claims', async () => {
		const { store, writes } = world([]);
		expect(await call({ ...del, authorId: ANA }, store, { userId: ANA })).toEqual({
			status: 403,
			body: { error: 'not-allowed' }
		});
		expect(writes).toEqual([]);
	});

	it('with no one else’s reply, deletes the note with its own replies, every link to and from it and its photo, the note last', async () => {
		const { store, writes, notes, replies, links, photos } = world([reply('r1', 'n1', RIN)]);
		expect(await call(del, store)).toEqual({
			status: 200,
			body: { noteId: 'n1', removed: false }
		});
		expect(notes.has('n1')).toBe(false);
		expect(replies.size).toBe(0);
		expect(links.size).toBe(0);
		expect(photos.has('p1')).toBe(false);
		expect(writes.at(-1)).toMatchObject({ op: 'delete', table: 'notes', id: 'n1' });
	});

	it('with someone else’s reply, keeps a removed note: no words, no photo, no writer, the replies kept', async () => {
		const { store, notes, replies, photos, reads } = world([
			reply('r1', 'n1', ANA),
			reply('r2', 'n1', RIN)
		]);
		const before = notes.get('n1')!;
		expect(await call(del, store)).toEqual({
			status: 200,
			body: { noteId: 'n1', removed: true }
		});
		expect(notes.get('n1')).toEqual({ ...before, ...REMOVED_NOTE });
		expect(notes.get('n1')).toMatchObject({ place: 'star:91262', placeName: 'Vega' });
		expect([...replies.keys()].sort()).toEqual(['r1', 'r2']);
		expect(photos.has('p1')).toBe(false);
		expect(reads.has('n1')).toBe(false); // the note's reads were never touched
	});

	it('takes the links its writer made and keeps others’ links to it', async () => {
		const { store, links } = world([reply('r1', 'n1', ANA)]);
		await call(del, store);
		expect(links.has(rinLinkFrom)).toBe(false);
		expect(links.has(linkBetween('n2', 'n1'))).toBe(false);
		expect(links.has(linkBetween('n3', 'n1'))).toBe(true);
	});

	it('changes the row last, in one write, after the photo and the links', async () => {
		const { store, writes } = world([reply('r1', 'n1', ANA)]);
		await call(del, store);
		expect(writes.map((w) => `${w.op} ${w.table} ${w.id}`)).toEqual([
			'delete photos p1',
			`delete links ${rinLinkFrom}`,
			`delete links ${linkBetween('n2', 'n1')}`,
			'update notes n1'
		]);
		expect(writes.at(-1)?.data).toEqual(REMOVED_NOTE);
	});

	it('names a writer nobody can sign up as', () => {
		expect(REMOVED_NOTE.authorId).toBe(NO_LONGER_HERE);
		expect(isAppwriteId(NO_LONGER_HERE)).toBe(false);
	});

	it('sent again once removed, answers 200 removed and writes nothing', async () => {
		const { store, writes } = world([reply('r1', 'n1', ANA)]);
		await call(del, store);
		const after = writes.length;
		expect(await call(del, store)).toEqual({ status: 200, body: { noteId: 'n1', removed: true } });
		expect(writes).toHaveLength(after);
	});

	it('deletes a reply that came in while the note went, so none is left under nothing', async () => {
		const fake = world([]);
		fake.seed.race = {
			on: 'deleteNote',
			run: () => fake.replies.set('late', reply('late', 'n1', ANA))
		};
		expect((await call(del, fake.store)).status).toBe(200);
		expect(fake.replies.has('late')).toBe(false);
	});

	/** The world as plain data, to compare two runs. */
	const snapshot = (fake: ReturnType<typeof world>) =>
		JSON.stringify(
			[fake.notes, fake.replies, fake.links, fake.photos].map((m) =>
				[...m.entries()].sort(([a], [b]) => a.localeCompare(b))
			)
		);

	it.each([
		['with someone else’s reply', true],
		['with no one else’s reply', false]
	])(
		'%s, cut at every write then sent again, ends where an uncut run does; the old words are never half gone',
		async (_, othersReplied) => {
			const replies = othersReplied ? [reply('r1', 'n1', ANA)] : [reply('r1', 'n1', RIN)];
			const clean = world(replies);
			await call(del, clean.store);
			const want = snapshot(clean);
			for (let cutAt = 0; cutAt < clean.writes.length; cutAt++) {
				const fake = world(replies);
				const original = { ...fake.notes.get('n1')! };
				fake.seed.cutAt = cutAt;
				expect((await call(del, fake.store)).status, `cut at ${cutAt}`).toBe(500);
				// cut short, the note is as it was and still its writer’s, never half removed
				expect(fake.notes.get('n1'), `cut at ${cutAt}`).toEqual(original);
				fake.seed.cutAt = undefined;
				expect((await call(del, fake.store)).status, `again after ${cutAt}`).toBe(200);
				expect(snapshot(fake), `again after ${cutAt}`).toBe(want);
			}
		}
	);

	it('lets the writer delete a note at a station they have left', async () => {
		const { store, notes } = fakeStore({
			notes: [note('n1', RIN, { place: 'st:st-1' })],
			stations: [{ $id: 'st-1', $createdAt: ago(100), visibility: 'public', founderId: ANA }],
			members: [
				{ $id: 'm-ana', $createdAt: ago(100), stationId: 'st-1', userId: ANA, role: 'founder' }
			]
		});
		expect((await call(del, store)).status).toBe(200);
		expect(notes.has('n1')).toBe(false);
	});

	it('refuses a reply to a removed note (409 removed), writing nothing', async () => {
		const { store, writes } = fakeStore({ notes: [note('n1', NO_LONGER_HERE, REMOVED_NOTE)] });
		expect(await call({ action: 'reply', noteId: 'n1', text: 'Still here?' }, store)).toEqual({
			status: 409,
			body: { error: 'removed' }
		});
		expect(writes).toEqual([]);
	});

	it('refuses a link to a removed note (409 removed), from a link or a new note', async () => {
		const { store, writes } = fakeStore({
			notes: [note('n1', NO_LONGER_HERE, REMOVED_NOTE), note('mine', RIN)]
		});
		expect(await call({ action: 'link', fromNoteId: 'mine', toNoteId: 'n1' }, store)).toEqual({
			status: 409,
			body: { error: 'removed' }
		});
		expect(await call({ ...vega, link: { toNoteId: 'n1' } }, store)).toEqual({
			status: 409,
			body: { error: 'removed' }
		});
		expect(writes).toEqual([]);
	});

	it('takes back a reply whose note was deleted while it was written (404)', async () => {
		const fake = fakeStore({ notes: [note('n1', ANA)] });
		fake.seed.race = { on: 'createReply', run: () => fake.notes.delete('n1') };
		expect(await call({ action: 'reply', noteId: 'n1', text: 'Hello' }, fake.store)).toEqual({
			status: 404,
			body: { error: 'not-found' }
		});
		expect(fake.replies.size).toBe(0);
	});
});

// D-045: when the last reply under a removed note is deleted, the removed note
// goes too, with every link to it.
describe('Fn notes: delete a reply', () => {
	const reply = (id: string, noteId: string, authorId: string): StoredRow => ({
		$id: id,
		$createdAt: ago(2),
		noteId,
		authorId,
		text: 'hello'
	});
	const removed = (id: string) => note(id, NO_LONGER_HERE, { ...REMOVED_NOTE });
	/** Removed note gone-1 with Rin's and Ana's replies and two links to it; Ana's note with Rin's reply. */
	function world(replies?: StoredRow[]) {
		return fakeStore({
			notes: [removed('gone-1'), note('n2', RIN), note('n3', ANA)],
			replies: replies ?? [
				reply('r1', 'gone-1', RIN),
				reply('r2', 'gone-1', ANA),
				reply('r3', 'n3', RIN)
			],
			links: [
				link('n2', { toNoteId: 'gone-1' }),
				link('n3', { toNoteId: 'gone-1' }, { authorId: ANA })
			]
		});
	}
	const del = (replyId: string) => ({ action: 'deleteReply', replyId });

	it('refuses a bad id (400), someone else’s reply (403), and answers 404 for one not there', async () => {
		const { store, writes } = world();
		expect(await call({ action: 'deleteReply', replyId: '' }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { replyId: 'reply' } }
		});
		expect(await call(del('r2'), store)).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(await call(del('nope'), store)).toEqual({ status: 404, body: { error: 'not-found' } });
		expect(writes).toEqual([]);
	});

	it('deletes the writer’s reply and nothing else while others’ replies stay', async () => {
		const { store, writes, notes, replies } = world();
		expect(await call(del('r1'), store)).toEqual({
			status: 200,
			body: { replyId: 'r1', noteGone: false }
		});
		expect(writes.map((w) => `${w.op} ${w.table} ${w.id}`)).toEqual(['delete replies r1']);
		expect(notes.has('gone-1')).toBe(true);
		expect(replies.has('r2')).toBe(true);
	});

	it('the last reply under a removed note takes the note and every link to it, the note before the reply', async () => {
		const { store, writes, notes, replies, links } = world([reply('r1', 'gone-1', RIN)]);
		expect(await call(del('r1'), store)).toEqual({
			status: 200,
			body: { replyId: 'r1', noteGone: true }
		});
		expect(notes.has('gone-1')).toBe(false);
		expect(replies.size).toBe(0);
		expect(links.size).toBe(0);
		expect(writes.at(-1)).toMatchObject({ op: 'delete', table: 'replies', id: 'r1' });
		expect(writes.at(-2)).toMatchObject({ op: 'delete', table: 'notes', id: 'gone-1' });
	});

	it('the last reply under a note that is not removed leaves the note', async () => {
		const { store, notes } = world();
		expect((await call(del('r3'), store)).body).toEqual({ replyId: 'r3', noteGone: false });
		expect(notes.has('n3')).toBe(true);
	});

	it('two last replies deleted at once still take the removed note (read again after)', async () => {
		const fake = world([reply('r1', 'gone-1', RIN), reply('r2', 'gone-1', ANA)]);
		// Ana's reply goes while Rin's run is between its read and its delete
		fake.seed.race = {
			on: 'deleteReply',
			run: () => {
				fake.seed.race = undefined;
				fake.replies.delete('r2');
			}
		};
		expect((await call(del('r1'), fake.store)).body).toEqual({ replyId: 'r1', noteGone: true });
		expect(fake.notes.has('gone-1')).toBe(false);
		expect(fake.links.size).toBe(0);
	});

	const snapshot = (fake: ReturnType<typeof world>) =>
		JSON.stringify(
			[fake.notes, fake.replies, fake.links].map((m) =>
				[...m.entries()].sort(([a], [b]) => a.localeCompare(b))
			)
		);

	it('cut at every write then sent again, ends where an uncut run does', async () => {
		const only = [reply('r1', 'gone-1', RIN)];
		const clean = world(only);
		await call(del('r1'), clean.store);
		const want = snapshot(clean);
		for (let cutAt = 0; cutAt < clean.writes.length; cutAt++) {
			const fake = world(only);
			fake.seed.cutAt = cutAt;
			expect((await call(del('r1'), fake.store)).status, `cut at ${cutAt}`).toBe(500);
			// cut short, the reply is still there to find again
			expect(fake.replies.has('r1'), `cut at ${cutAt}`).toBe(true);
			fake.seed.cutAt = undefined;
			expect((await call(del('r1'), fake.store)).status, `again after ${cutAt}`).toBe(200);
			expect(snapshot(fake), `again after ${cutAt}`).toBe(want);
		}
	});
});

// D-046: a note counts toward notes a day for the day it was posted, even once
// it is deleted or removed: each note leaves a record a delete does not touch.
describe('Fn notes: notes a day survive deletion', () => {
	const post = (id: string, hoursAgo: number, writerId = RIN): StoredRow => ({
		$id: id,
		$createdAt: ago(hoursAgo),
		writerId,
		kind: 'note'
	});

	it('writes a record under the note’s id before anything else, then the note', async () => {
		const { store, log, posts } = fakeStore({ photos: [upload('pic-1', RIN)] });
		const answer = await call({ ...vega, photoId: 'pic-1', link: { toPlace: 'gal:mw' } }, store);
		expect(answer.status).toBe(200);
		expect(log[0]).toBe(`create posts ${DRAFT}`);
		expect(log.at(-1)).toBe(`create notes ${DRAFT}`);
		expect(posts.get(DRAFT)).toMatchObject({ writerId: RIN, kind: 'note' });
	});

	it('counts the records of deleted notes: four left and one deleted is five', async () => {
		const left = [1, 3, 5, 20].map((h, i) => note(`n${i}`, RIN, { $createdAt: ago(h) }));
		const { store, writes, postWrites } = fakeStore({
			notes: left,
			posts: [...left.map((x, i) => post(x.$id, [1, 3, 5, 20][i])), post('deleted', 23)]
		});
		expect(await call(vega, store)).toEqual({
			status: 429,
			// the deleted one, 23 hours ago, turns 24 hours old in one hour
			body: { error: 'too-many', nextAt: new Date(NOW.getTime() + HOUR).toISOString() }
		});
		expect(writes).toEqual([]);
		expect(postWrites).toEqual([]);
	});

	it('counts a note and its record once', async () => {
		const mine = [1, 3, 5, 20].map((h, i) => note(`n${i}`, RIN, { $createdAt: ago(h) }));
		const { store } = fakeStore({
			notes: mine,
			posts: mine.map((x, i) => post(x.$id, [1, 3, 5, 20][i]))
		});
		expect((await call(vega, store)).status).toBe(200);
	});

	it('a draft sent again after a run cut short reuses its own record: it never counts twice', async () => {
		const mine = [1, 3, 5, 20].map((h, i) => note(`n${i}`, RIN, { $createdAt: ago(h) }));
		const { store, posts, notes, postWrites } = fakeStore({
			notes: mine,
			posts: [post(DRAFT, 0.1)]
		});
		expect((await call(vega, store)).status).toBe(200);
		expect(notes.has(DRAFT)).toBe(true);
		expect(posts.get(DRAFT)?.$createdAt).toBe(ago(0.1));
		expect(postWrites.filter((w) => w.op === 'delete' && w.id === DRAFT)).toEqual([]);
	});

	it('refuses a note id whose record someone else wrote (403), writing nothing', async () => {
		const { store, writes } = fakeStore({ posts: [post(DRAFT, 0.1, ANA)] });
		expect(await call(vega, store)).toEqual({ status: 403, body: { error: 'not-allowed' } });
		expect(writes).toEqual([]);
	});

	it('takes the record back when the note cannot be written', async () => {
		const { store, posts } = fakeStore({ failOn: 'createNote' });
		expect((await call(vega, store)).status).toBe(500);
		expect(posts.has(DRAFT)).toBe(false);
	});

	it('deletes the record with a note parallel runs took past the limit', async () => {
		const mine = [1, 3, 5, 20].map((h, i) => note(`n${i}`, RIN, { $createdAt: ago(h) }));
		const fake = fakeStore({
			notes: mine,
			race: { on: 'createNote', run: () => void fake.posts.set('racer', post('racer', 0.5)) }
		});
		expect((await call(vega, fake.store)).status).toBe(429);
		expect(fake.notes.has(DRAFT)).toBe(false);
		expect(fake.posts.has(DRAFT)).toBe(false);
	});

	it('prunes the writer’s records older than a day once the note is written, no one else’s', async () => {
		const { store, posts } = fakeStore({
			posts: [post('old', 30), post('recent', 2), post('theirs-old', 30, ANA)]
		});
		expect((await call(vega, store)).status).toBe(200);
		expect([...posts.keys()].sort()).toEqual([DRAFT, 'recent', 'theirs-old'].sort());
	});

	it('keeps the note, logging why, when pruning fails', async () => {
		const { store, notes } = fakeStore({ failOn: 'prunePosts' });
		const logged: string[] = [];
		expect((await call(vega, store, {}, logged)).status).toBe(200);
		expect(notes.has(DRAFT)).toBe(true);
		expect(logged.join('\n')).toContain('prunePosts broke');
	});

	it('a note deleted by its writer still counts until a day after it was posted', async () => {
		const fake = fakeStore();
		for (let i = 0; i < NOTES_PER_DAY; i++)
			expect((await call({ ...vega, noteId: `d${i}` }, fake.store)).status).toBe(200);
		expect((await call({ action: 'delete', noteId: 'd0' }, fake.store)).status).toBe(200);
		expect(fake.notes.has('d0')).toBe(false);
		expect((await call({ ...vega, noteId: 'one-more' }, fake.store)).status).toBe(429);
	});
});
