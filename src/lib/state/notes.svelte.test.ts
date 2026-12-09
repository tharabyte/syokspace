import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import type { LinkRow, NoteRow, ProfileRow, ReplyRow } from '#lib/data/types.ts';
import {
	ARRIVED_MS,
	NotesSession,
	TOAST_MS,
	type NotesDeps,
	type NotesMe,
	type NotesSky,
	type PlaceInfo
} from './notes.svelte.ts';

const NOW = Date.parse('2026-12-06T12:00:00.000Z');
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

const note = (id: string, over: Partial<NoteRow> = {}): NoteRow =>
	({
		$id: id,
		$createdAt: at(120),
		authorId: 'aina',
		place: 'star:91262',
		placeName: 'Vega',
		text: `Note ${id}`,
		photoId: null,
		editedAt: null,
		...over
	}) as NoteRow;

const link = (id: string, fromNoteId: string, to: Partial<LinkRow>): LinkRow =>
	({
		$id: id,
		$createdAt: at(60),
		fromNoteId,
		toNoteId: null,
		toPlace: null,
		authorId: 'aina',
		...to
	}) as LinkRow;

const profile = (id: string, name: string, hue: number): ProfileRow =>
	({ $id: id, name, handle: name.toLowerCase(), hue }) as ProfileRow;

const PLACES: Record<string, PlaceInfo> = {
	'star:91262': {
		key: 'star:91262',
		name: 'Vega',
		kind: 'star',
		constellation: 'Lyra',
		lyFromSun: 25
	},
	'star:97649': {
		key: 'star:97649',
		name: 'Altair',
		kind: 'star',
		constellation: 'Aquila',
		lyFromSun: 16.7
	},
	'star:102098': {
		key: 'star:102098',
		name: 'Deneb',
		kind: 'star',
		constellation: 'Cygnus',
		lyFromSun: 2600
	},
	'star:0': { key: 'star:0', name: 'Sun', kind: 'star', constellation: null, lyFromSun: 0 }
};

function fakeSky(over: Partial<NotesSky> = {}) {
	const selected: NotesSky['selected'] = null;
	return {
		selected,
		nearKey: null,
		passed: [],
		select: vi.fn(),
		describe: vi.fn((key: string) => PLACES[key] ?? null),
		findPlaces: vi.fn((q: string) =>
			Object.values(PLACES).filter((p) => p.name.toLowerCase().startsWith(q.toLowerCase()))
		),
		showLinks: vi.fn(),
		...over
	};
}

function fakeDeps(over: Partial<NotesDeps> = {}) {
	const live: ((n: NoteRow) => void)[] = [];
	const gone: ((noteId: string) => void)[] = [];
	const removed: ((n: NoteRow) => void)[] = [];
	let ids = 0;
	const deps = {
		newNoteId: vi.fn(() => `note-${++ids}`),
		listNotes: vi.fn(() => Promise.resolve({ notes: [] as NoteRow[], total: 0, next: null })),
		listNotesBy: vi.fn(() => Promise.resolve({ notes: [] as NoteRow[], total: 0, next: null })),
		getNote: vi.fn(() => Promise.resolve(null)),
		getNotes: vi.fn(() => Promise.resolve([] as NoteRow[])),
		listReplies: vi.fn(() => Promise.resolve({ replies: [] as ReplyRow[], total: 0, next: null })),
		linksFrom: vi.fn(() => Promise.resolve([] as LinkRow[])),
		replyCounts: vi.fn(() => Promise.resolve(new Map<string, number>())),
		linksFromMany: vi.fn(() => Promise.resolve([] as LinkRow[])),
		linksTo: vi.fn(() => Promise.resolve([] as LinkRow[])),
		linkedHere: vi.fn(() => Promise.resolve([])),
		postNote: vi.fn(() => Promise.resolve({ note: note('new'), link: null })),
		postReply: vi.fn(),
		linkNotes: vi.fn(),
		watchNotes: vi.fn(
			(
				_place: string,
				onNote: (n: NoteRow) => void,
				_onError?: (e: DataError) => void,
				onGone?: (noteId: string) => void,
				onRemoved?: (n: NoteRow) => void
			) => {
				live.push(onNote);
				if (onGone) gone.push(onGone);
				if (onRemoved) removed.push(onRemoved);
				return vi.fn();
			}
		),
		deleteNote: vi.fn(() => Promise.resolve({ removed: false })),
		repliesToMany: vi.fn(() => Promise.resolve([] as ReplyRow[])),
		getProfiles: vi.fn((ids: readonly string[]) =>
			Promise.resolve(
				new Map(
					ids
						.filter((id) => id === 'aina' || id === 'daniel')
						.map((id) => [
							id,
							id === 'aina' ? profile('aina', 'Aina', 200) : profile('daniel', 'Daniel', 330)
						])
				)
			)
		),
		checkPhoto: vi.fn(() => null),
		shrinkPhoto: vi.fn((b: Blob) => Promise.resolve(b)),
		uploadPhoto: vi.fn(() => Promise.resolve('pic-1')),
		deletePhoto: vi.fn(() => Promise.resolve()),
		photoUrl: vi.fn((id: string) => `https://photos.test/${id}`),
		...over
	} satisfies NotesDeps;
	return { deps, live, gone, removed };
}

const rin: NotesMe = { id: 'rin', name: 'Rin', handle: 'rin', hue: 40 };

function session(
	options: { deps?: Partial<NotesDeps>; sky?: Partial<NotesSky>; me?: NotesMe | null } = {}
) {
	const { deps, live, gone, removed } = fakeDeps(options.deps);
	const sky = fakeSky(options.sky);
	const askSignIn = vi.fn();
	const posted = vi.fn();
	const me = options.me === undefined ? rin : options.me;
	const notes = new NotesSession({ sky: () => sky, me: () => me, askSignIn, posted, deps });
	notes.now = NOW;
	return { notes, deps, sky, askSignIn, posted, live, gone, removed };
}

const settled = () => vi.waitFor(() => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
	vi.useRealTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('a place opens from the sky', () => {
	it('follows a tapped place: its notes newest first, who wrote them and the head line', async () => {
		const { notes, deps } = session({
			deps: {
				listNotes: vi.fn(() =>
					Promise.resolve({
						notes: [note('b'), note('a', { authorId: 'daniel' })],
						total: 12,
						next: 'a'
					})
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		const place = notes.place!;
		expect(notes.view?.kind).toBe('place');
		await vi.waitFor(() => expect(place.loading).toBe(false));
		expect(deps.listNotes).toHaveBeenCalledWith('star:91262', {});
		expect(place.notes.map((n) => n.$id)).toEqual(['b', 'a']);
		expect(notes.placeHead(place)).toEqual({
			eyebrow: 'Star in Lyra',
			line: '25 ly from the Sun · 12 notes'
		});
		expect(notes.card(place.notes[1])).toMatchObject({
			who: 'Daniel',
			hue: 330,
			mine: false,
			meta: '@daniel · 2h'
		});
		expect(deps.watchNotes).toHaveBeenCalledWith(
			'star:91262',
			expect.any(Function),
			undefined,
			expect.any(Function),
			expect.any(Function)
		);
	});

	it('pages on with More notes', async () => {
		const listNotes = vi
			.fn()
			.mockResolvedValueOnce({ notes: [note('b')], total: 2, next: 'b' })
			.mockResolvedValueOnce({ notes: [note('a')], total: 2, next: null });
		const { notes } = session({ deps: { listNotes } });
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		await notes.moreNotes();
		expect(listNotes).toHaveBeenLastCalledWith('star:91262', { cursor: 'b' });
		expect(notes.place!.notes.map((n) => n.$id)).toEqual(['b', 'a']);
		expect(notes.place!.next).toBeNull();
	});

	it('switches to another tapped place, and closes on empty sky without picking again', async () => {
		const { notes, deps, sky } = session();
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await settled();
		const stopVega = vi.mocked(deps.watchNotes).mock.results[0].value as () => void;
		notes.follow({ key: 'star:97649', name: 'Altair' });
		expect(notes.place?.key).toBe('star:97649');
		expect(stopVega).toHaveBeenCalled();
		notes.follow({ key: 'star:97649', name: 'Altair' });
		await settled();
		expect(deps.listNotes).toHaveBeenCalledTimes(2);
		notes.follow(null);
		expect(notes.view).toBeNull();
		expect(sky.select).not.toHaveBeenCalled();
		expect(sky.showLinks).toHaveBeenLastCalledWith([]);
	});

	it('closing lets go of the place in the sky and clears the lines', () => {
		const { notes, sky } = session();
		notes.follow({ key: 'star:91262', name: 'Vega' });
		notes.close();
		expect(sky.select).toHaveBeenCalledWith(null);
		expect(sky.showLinks).toHaveBeenLastCalledWith([]);
	});

	it('words a page that did not load', async () => {
		const { notes } = session({
			deps: { listNotes: vi.fn(() => Promise.reject(new DataError('offline'))) }
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() =>
			expect(notes.place!.error).toBe('You are offline. Check your connection and try again.')
		);
	});

	it('reads a missing profile as A traveller and your own notes as You', async () => {
		const { notes } = session({
			deps: {
				listNotes: vi.fn(() =>
					Promise.resolve({
						notes: [note('a', { authorId: 'gone' }), note('b', { authorId: 'rin' })],
						total: 2,
						next: null
					})
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.profiles.has('gone')).toBe(true));
		const [gone, mine] = notes.place!.notes.map((n) => notes.card(n));
		expect([gone.who, gone.meta]).toEqual(['A traveller', '2h']);
		expect([mine.who, mine.mine, mine.hue, mine.meta]).toEqual(['You', true, 40, '2h']);
	});
});

describe('cards', () => {
	it('show the photo, the reply count and each link by name', async () => {
		const here = note('a', { photoId: 'pic-9' });
		const { notes } = session({
			deps: {
				listNotes: vi.fn(() => Promise.resolve({ notes: [here], total: 1, next: null })),
				replyCounts: vi.fn(() => Promise.resolve(new Map([['a', 3]]))),
				linksFromMany: vi.fn(() =>
					Promise.resolve([
						link('l2', 'a', { toNoteId: 'far' }),
						link('l1', 'a', { toPlace: 'star:97649', $createdAt: at(90) })
					])
				),
				getNotes: vi.fn(() =>
					Promise.resolve([note('far', { authorId: 'daniel', place: 'star:102098' })])
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.known.has('far')).toBe(true));
		await settled();
		expect(notes.card(notes.place!.notes[0])).toMatchObject({
			photo: { src: 'https://photos.test/pic-9', alt: 'Photo by Aina' },
			replies: 3,
			links: ['Altair', "Daniel's note"]
		});
	});

	it('cost a handful of reads for a page of 20 notes, not two per note', async () => {
		const page = Array.from({ length: 20 }, (_, i) =>
			note(`n${i}`, { authorId: i % 2 ? 'daniel' : 'aina' })
		);
		const { notes, deps } = session({
			deps: {
				listNotes: vi.fn(() => Promise.resolve({ notes: page, total: 40, next: 'n19' })),
				replyCounts: vi.fn(() => Promise.resolve(new Map([['n3', 2]]))),
				linksFromMany: vi.fn(() =>
					Promise.resolve([
						link('l1', 'n0', { toNoteId: 'far' }),
						link('l2', 'n5', { toNoteId: 'far2' }),
						link('l3', 'n5', { toPlace: 'star:97649' })
					])
				),
				getNotes: vi.fn(() =>
					Promise.resolve([note('far', { authorId: 'rin' }), note('far2', { authorId: 'rin' })])
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		await vi.waitFor(() => expect(notes.known.has('far2')).toBe(true));
		await settled();
		const ids = page.map((n) => n.$id);
		expect(deps.listNotes).toHaveBeenCalledOnce();
		expect(deps.replyCounts).toHaveBeenCalledExactlyOnceWith(ids);
		expect(deps.linksFromMany).toHaveBeenCalledExactlyOnceWith(ids);
		expect(deps.getNotes).toHaveBeenCalledExactlyOnceWith(['far', 'far2']);
		expect(deps.getProfiles).toHaveBeenCalledTimes(2);
		expect(deps.listReplies).not.toHaveBeenCalled();
		expect(deps.linksFrom).not.toHaveBeenCalled();
		expect(notes.replyCounts.get('n3')).toBe(2);
		expect(notes.replyCounts.get('n4')).toBe(0);
		expect(notes.linksOf.get('n5')?.map((l) => l.$id)).toEqual(['l2', 'l3']);
		expect(notes.linksOf.get('n6')).toEqual([]);
	});

	it('say where a note is when it is shown away from its place; a quote leaves the handle out', () => {
		const { notes } = session();
		notes.profiles.set('daniel', profile('daniel', 'Daniel', 330));
		const far = note('a', { authorId: 'daniel', placeName: 'Altair' });
		expect(notes.card(far, { away: true }).meta).toBe('@daniel · on Altair · 2h');
		expect(notes.card(far, { quote: true }).meta).toBe('on Altair · 2h');
		expect(
			notes.card(note('b', { authorId: 'rin', placeName: 'Deneb' }), { away: true }).meta
		).toBe('on Deneb · 2h');
	});

	it('follow a link: a place opens its notes, a note opens its replies', async () => {
		const target = note('far', { authorId: 'daniel', place: 'star:102098', placeName: 'Deneb' });
		const { notes, sky } = session({
			deps: {
				listNotes: vi.fn(() => Promise.resolve({ notes: [note('a')], total: 1, next: null })),
				linksFromMany: vi.fn(() =>
					Promise.resolve([
						link('l1', 'a', { toPlace: 'star:97649', $createdAt: at(90) }),
						link('l2', 'a', { toNoteId: 'far' })
					])
				),
				getNotes: vi.fn(() => Promise.resolve([target]))
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.known.has('far')).toBe(true));
		const a = notes.place!.notes[0];
		notes.openLink(a, 1);
		expect(notes.view).toMatchObject({ kind: 'thread' });
		notes.back();
		notes.openLink(a, 0);
		expect(sky.select).toHaveBeenLastCalledWith('star:97649');
		expect(notes.place?.key).toBe('star:97649');
	});
});

describe('lines in the sky', () => {
	it('join this place to where its notes link and to the notes that link here', async () => {
		const { notes, sky } = session({
			deps: {
				listNotes: vi.fn(() =>
					Promise.resolve({ notes: [note('a'), note('b')], total: 2, next: null })
				),
				linksFromMany: vi.fn(() =>
					Promise.resolve([
						link('l1', 'a', { toPlace: 'star:97649' }),
						link('l2', 'b', { toNoteId: 'far' })
					])
				),
				getNotes: vi.fn(() => Promise.resolve([note('far', { place: 'star:102098' })])),
				linkedHere: vi.fn(() =>
					Promise.resolve([
						{
							note: note('in', { place: 'star:97649', placeName: 'Altair' }),
							link: link('l3', 'in', { toPlace: 'star:91262' })
						}
					])
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		await settled();
		const lines: unknown = vi.mocked(sky.showLinks).mock.lastCall![0];
		expect(lines).toEqual(
			expect.arrayContaining([
				{ from: 'star:91262', to: 'star:97649' },
				{ from: 'star:91262', to: 'star:102098' },
				{ from: 'star:97649', to: 'star:91262' }
			])
		);
		expect(lines).toHaveLength(3);
	});
});

describe('notes arriving live', () => {
	it('go on top once, lit gold, and the gold goes after a while', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout'] });
		const { notes, live } = session({
			deps: {
				listNotes: vi.fn(() => Promise.resolve({ notes: [note('a')], total: 1, next: null }))
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		const arrived = note('live', { authorId: 'daniel', $createdAt: at(0) });
		live[0](arrived);
		live[0](arrived);
		const place = notes.place!;
		expect(place.notes.map((n) => n.$id)).toEqual(['live', 'a']);
		expect(place.total).toBe(2);
		expect(notes.card(arrived, { place }).arrived).toBe(true);
		vi.advanceTimersByTime(ARRIVED_MS);
		expect(notes.card(arrived, { place }).arrived).toBe(false);
	});
});

describe('a note and its replies', () => {
	it('opens over the place, replies oldest first, with the notes that link to it', async () => {
		const replies = [
			{ $id: 'r1', authorId: 'daniel', text: 'Same.', $createdAt: at(60) },
			{ $id: 'r2', authorId: 'rin', text: 'Me too.', $createdAt: at(1) }
		] as ReplyRow[];
		const from = note('far', { authorId: 'daniel', placeName: 'Altair' });
		const { notes } = session({
			deps: {
				listReplies: vi.fn(() => Promise.resolve({ replies, total: 2, next: null })),
				linksTo: vi.fn(() => Promise.resolve([link('l', 'far', { toNoteId: 'a' })])),
				getNotes: vi.fn(() => Promise.resolve([from]))
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		const thread = notes.openThread(note('a'));
		await vi.waitFor(() => expect(thread.loading).toBe(false));
		expect(thread.replies.map((r) => r.$id)).toEqual(['r1', 'r2']);
		expect(thread.linkedFrom.map((n) => n.$id)).toEqual(['far']);
		expect(notes.noteRow(from)).toMatchObject({
			title: "Daniel's note on Altair",
			sub: '“Note far”'
		});
		expect(notes.nameOf('rin')).toBe('You');
		notes.back();
		expect(notes.view?.kind).toBe('place');
	});

	it('sends a reply and counts it, and refuses one too long in words', async () => {
		const reply = { $id: 'r9', authorId: 'rin', text: 'Same here.', noteId: 'a' } as ReplyRow;
		const { notes, deps } = session({ deps: { postReply: vi.fn(() => Promise.resolve(reply)) } });
		const thread = notes.openThread(note('a'));
		await vi.waitFor(() => expect(thread.loading).toBe(false));
		thread.text = 'x'.repeat(281);
		await notes.sendReply(thread);
		expect(thread.sendError).toBe('That reply is 281 characters. Replies can be up to 280.');
		expect(deps.postReply).not.toHaveBeenCalled();
		thread.text = '  Same here. ';
		await notes.sendReply(thread);
		expect(deps.postReply).toHaveBeenCalledWith({ noteId: 'a', text: 'Same here.' });
		expect(thread.replies.at(-1)).toEqual(reply);
		expect([thread.text, notes.replyCounts.get('a')]).toEqual(['', 1]);
	});

	it('asks a guest to sign in to reply, link or write', () => {
		const { notes, askSignIn } = session({ me: null });
		notes.reply(note('a'));
		notes.link(note('a'));
		notes.startWrite();
		expect(askSignIn).toHaveBeenCalledTimes(3);
		expect(notes.view).toBeNull();
	});

	it('lets a guest read the replies there are, and asks them to sign in to send one', async () => {
		const { notes, askSignIn, deps } = session({ me: null });
		notes.replyCounts.set('a', 2);
		notes.reply(note('a'));
		const view = notes.view;
		if (view?.kind !== 'thread') throw new Error('expected thread');
		view.thread.text = 'Hi';
		await notes.sendReply(view.thread);
		expect(askSignIn).toHaveBeenCalledOnce();
		expect(deps.postReply).not.toHaveBeenCalled();
	});
});

describe('write', () => {
	it('writes on the tapped place, else the one you are beside, else says how', () => {
		const tapped = session({ sky: { selected: { key: 'star:91262', name: 'Vega' } } });
		tapped.notes.startWrite();
		expect(tapped.notes.view).toMatchObject({
			kind: 'write',
			draft: { place: { key: 'star:91262', name: 'Vega' } }
		});

		const near = session({ sky: { nearKey: 'star:0' } });
		near.notes.startWrite();
		expect(near.notes.view).toMatchObject({
			kind: 'write',
			draft: { place: { key: 'star:0', name: 'Sun' } }
		});

		const lost = session();
		lost.notes.startWrite();
		expect(lost.notes.view).toBeNull();
		expect(lost.notes.toast).toBe('Tap a star, or fly close to one, to write there.');
	});

	it('counts what is left and only posts a note within the limit', () => {
		const { notes } = session();
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		expect(draft.canPost).toBe(false);
		draft.text = 'First clear night in weeks.';
		expect([draft.left, draft.canPost]).toEqual([253, true]);
		draft.text = 'x'.repeat(281);
		expect([draft.left, draft.canPost]).toEqual([-1, false]);
	});

	it('refuses a photo too big at once, with its size, and never uploads it', async () => {
		const { notes, deps } = session({
			deps: { checkPhoto: vi.fn(() => ({ problem: 'too-big' as const, bytes: 14_900_000 })) }
		});
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = 'Hello';
		await notes.pickPhoto(draft, new File(['x'], 'DSC_0193.heic'));
		expect(notes.photoError(draft)).toBe('That photo is 14.2 MB. Photos can be up to 10 MB.');
		expect(draft.canPost).toBe(false);
		expect(await notes.post(draft)).toBeNull();
		expect(deps.uploadPhoto).not.toHaveBeenCalled();
		notes.removePhoto(draft);
		expect(draft.canPost).toBe(true);
	});

	it('posts: shrinks, uploads, leaves the note, then shows it on top of its place, lit, and says so', async () => {
		const posted = note('new', { authorId: 'rin', photoId: 'pic-1', $createdAt: at(0) });
		const { notes, deps, sky } = session({
			deps: {
				postNote: vi.fn(() => Promise.resolve({ note: posted, link: null })),
				listNotes: vi.fn(() => Promise.resolve({ notes: [note('old')], total: 1, next: null }))
			}
		});
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = ' First clear night. ';
		const file = new File(['jpeg'], 'IMG_2041.jpg', { type: 'image/jpeg' });
		await notes.pickPhoto(draft, file);
		expect(deps.uploadPhoto).not.toHaveBeenCalled();
		await notes.post(draft);
		expect(deps.shrinkPhoto).toHaveBeenCalledWith(file);
		expect(deps.postNote).toHaveBeenCalledWith({
			place: 'star:91262',
			placeName: 'Vega',
			text: 'First clear night.',
			photoId: 'pic-1',
			noteId: 'note-1'
		});
		expect(notes.view?.kind).toBe('place');
		expect(sky.select).toHaveBeenCalledWith('star:91262');
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		expect(notes.place!.notes.map((n) => n.$id)).toEqual(['new', 'old']);
		expect(notes.card(posted, { place: notes.place }).arrived).toBe(true);
		expect(notes.toast).toBe('Note left on Vega.');
	});

	// Fails if the sparkle (sound effects) is not told, or is told of a note that did not post.
	it('tells the page a note posted, and only one that did', async () => {
		const { notes, posted } = session({
			deps: {
				postNote: vi
					.fn()
					.mockRejectedValueOnce(new DataError('invalid'))
					.mockResolvedValueOnce({ note: note('new', { authorId: 'rin' }), link: null })
			}
		});
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = 'First clear night.';
		await notes.post(draft);
		expect(posted).not.toHaveBeenCalled();
		await notes.post(draft);
		expect(posted).toHaveBeenCalledOnce();
	});

	it('removes the uploaded photo when the note fails, and says when the next note can go up', async () => {
		const nextAt = '2026-12-07T09:00:00.000Z';
		const { notes, deps } = session({
			deps: { postNote: vi.fn(() => Promise.reject(new DataError('too-many', { nextAt }))) }
		});
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = 'Sixth';
		await notes.pickPhoto(draft, new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' }));
		await notes.post(draft);
		expect(deps.deletePhoto).toHaveBeenCalledWith('pic-1');
		const time = new Date(nextAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
		expect(draft.error).toBe(`You can leave 5 notes a day. The next one can go up at ${time}.`);
		expect(notes.view?.kind).toBe('write');
	});
});

describe('linking', () => {
	it('carries a note to the next one written, and the note posts with it and lets it go', async () => {
		const target = note('aina-1', { placeName: 'Vega' });
		const { notes, deps, sky } = session({
			sky: { selected: { key: 'star:102098', name: 'Deneb' } }
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		notes.link(target);
		expect(notes.view?.kind).toBe('link');
		await vi.waitFor(() => expect(notes.profiles.has('aina')).toBe(true));
		notes.carry(target);
		expect(notes.view).toBeNull();
		expect(sky.select).toHaveBeenLastCalledWith(null);
		expect(notes.carryText()).toEqual({
			before: 'Your next note links to ',
			strong: "Aina's note on Vega",
			after: ''
		});

		notes.startWrite();
		const view = notes.view;
		if (view?.kind !== 'write') throw new Error('expected write');
		expect(notes.choiceLabel(view.draft.link!)).toBe("Aina's note");
		view.draft.text = 'The swan’s tail.';
		await notes.post(view.draft);
		expect(deps.postNote).toHaveBeenCalledWith(
			expect.objectContaining({ place: 'star:102098', link: { toNoteId: 'aina-1' } })
		);
		expect(notes.carried).toBeNull();
	});

	it('picks a link while writing: the carried note first, places passed, your notes; one at a time', async () => {
		const mine = [
			note('m1', {
				authorId: 'rin',
				placeName: 'Polaris',
				text: 'Always exactly where you left it.'
			})
		];
		const { notes } = session({
			sky: { passed: ['star:102098', 'star:91262', 'star:97649'] },
			deps: { listNotesBy: vi.fn(() => Promise.resolve({ notes: mine, total: 1, next: null })) }
		});
		notes.carry(note('aina-1'));
		const draft = notes.write({ key: 'star:102098', name: 'Deneb' })!;
		notes.openPick(draft);
		const view = notes.view;
		if (view?.kind !== 'pick') throw new Error('expected pick');
		await vi.waitFor(() => expect(notes.mine).not.toBeNull());
		const lists = notes.pickLists(draft, view.pick);
		expect(lists.pickedUp?.$id).toBe('aina-1');
		expect(lists.passed.map((p) => p.name)).toEqual(['Vega', 'Altair']);
		expect(notes.placeSub(lists.passed[0])).toBe('Star in Lyra');
		expect(lists.notes.map((n) => n.$id)).toEqual(['m1']);
		expect(notes.isChosen(view.pick, { kind: 'note', note: note('aina-1') })).toBe(true);

		view.pick.query = 'pol';
		const found = notes.pickLists(draft, view.pick);
		expect(found.places).toEqual([]);
		expect(found.notes.map((n) => n.$id)).toEqual(['m1']);
		view.pick.query = 'alt';
		expect(notes.pickLists(draft, view.pick).places.map((p) => p.name)).toEqual(['Altair']);

		notes.choose(view.pick, { kind: 'place', key: 'star:97649', name: 'Altair' });
		notes.pickDone(draft, view.pick);
		expect(notes.view?.kind).toBe('write');
		expect(draft.link).toEqual({ kind: 'place', key: 'star:97649', name: 'Altair' });
		expect(notes.choiceLabel(draft.link!)).toBe('Altair');

		notes.openPick(draft);
		notes.pickNone(draft);
		expect(draft.link).toBeNull();
	});

	it('links one of your notes at once, leaving out the note and notes already linked either way', async () => {
		const target = note('aina-1');
		const mine = [
			note('m1', { authorId: 'rin', placeName: 'Deneb' }),
			note('m2', { authorId: 'rin', placeName: 'Polaris' }),
			note('m3', { authorId: 'rin', placeName: 'Arcturus' })
		];
		const made = link('new', 'm3', { toNoteId: 'aina-1' });
		const { notes, deps } = session({
			deps: {
				listNotesBy: vi.fn(() => Promise.resolve({ notes: mine, total: 3, next: null })),
				linksTo: vi.fn(() => Promise.resolve([link('a', 'm1', { toNoteId: 'aina-1' })])),
				linksFrom: vi.fn(() => Promise.resolve([link('b', 'aina-1', { toNoteId: 'm2' })])),
				linkNotes: vi.fn(() => Promise.resolve(made))
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		notes.link(target);
		const view = notes.view;
		if (view?.kind !== 'link') throw new Error('expected link');
		await vi.waitFor(() => expect(notes.linkable(view.link).map((n) => n.$id)).toEqual(['m3']));
		view.link.query = 'deneb';
		expect(notes.linkable(view.link)).toEqual([]);
		await notes.linkFrom(view.link, mine[2]);
		expect(deps.linkNotes).toHaveBeenCalledWith({ fromNoteId: 'm3', toNoteId: 'aina-1' });
		expect(notes.toast).toBe('Linked.');
		expect(notes.view?.kind).toBe('place');
	});

	it('words a link already there', async () => {
		const { notes } = session({
			deps: { linkNotes: vi.fn(() => Promise.reject(new DataError('linked'))) }
		});
		notes.link(note('aina-1'));
		const view = notes.view;
		if (view?.kind !== 'link') throw new Error('expected link');
		await notes.linkFrom(view.link, note('m1', { authorId: 'rin' }));
		expect(view.link.error).toBe('Those two notes are already linked.');
	});

	it('forgets the carried note and your notes on sign out', () => {
		const { notes } = session();
		notes.carry(note('aina-1'));
		notes.write({ key: 'star:91262', name: 'Vega' });
		notes.signedOut();
		expect([notes.carried, notes.mine, notes.view]).toEqual([null, null, null]);
	});
});

describe('passing messages', () => {
	it('go after a while', () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const { notes } = session();
		notes.say('Linked.');
		flushSync();
		expect(notes.toast).toBe('Linked.');
		vi.advanceTimersByTime(TOAST_MS);
		expect(notes.toast).toBeNull();
	});
});

describe('drafts and retries', () => {
	const offline = () => new DataError('offline');

	it('keeps the note id, the words and the uploaded photo when it cannot tell if the note went up', async () => {
		const posted = note('note-1', { authorId: 'rin', photoId: 'pic-1' });
		const postNote = vi
			.fn<NotesDeps['postNote']>()
			.mockRejectedValueOnce(offline())
			.mockResolvedValueOnce({ note: posted, link: null });
		const { notes, deps } = session({ deps: { postNote } });
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = 'Clear tonight.';
		await notes.pickPhoto(draft, new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' }));
		await notes.post(draft);
		expect(draft.error).toBe(
			'We could not tell if your note went up. Post again; it will not go up twice.'
		);
		expect(deps.deletePhoto).not.toHaveBeenCalled();
		expect(notes.view?.kind).toBe('write');
		expect(draft.text).toBe('Clear tonight.');
		await notes.post(draft);
		expect(deps.uploadPhoto).toHaveBeenCalledOnce();
		expect(deps.newNoteId).toHaveBeenCalledOnce();
		expect(postNote.mock.calls.map((c) => [c[0].noteId, c[0].photoId])).toEqual([
			['note-1', 'pic-1'],
			['note-1', 'pic-1']
		]);
		expect(notes.view?.kind).toBe('place');
	});

	it('takes the uploaded photo down on a definite refusal (a refused delete too), so the next try uploads again', async () => {
		const postNote = vi
			.fn<NotesDeps['postNote']>()
			.mockRejectedValueOnce(new DataError('invalid'))
			.mockResolvedValueOnce({ note: note('note-1', { authorId: 'rin' }), link: null });
		const { notes, deps } = session({
			deps: { postNote, deletePhoto: vi.fn(() => Promise.reject(new DataError('not-allowed'))) }
		});
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = 'Clear tonight.';
		await notes.pickPhoto(draft, new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' }));
		await notes.post(draft);
		expect(deps.deletePhoto).toHaveBeenCalledWith('pic-1');
		await notes.post(draft);
		expect(deps.uploadPhoto).toHaveBeenCalledTimes(2);
		expect(postNote.mock.calls.map((c) => c[0].noteId)).toEqual(['note-1', 'note-1']);
	});

	it('keeps the words of a closed draft for that place this visit; an empty one goes', () => {
		const { notes } = session();
		notes.follow({ key: 'star:91262', name: 'Vega' });
		const first = notes.write({ key: 'star:91262', name: 'Vega' })!;
		first.text = 'Half a thought';
		notes.back();
		expect(notes.view?.kind).toBe('place');
		const again = notes.write({ key: 'star:91262', name: 'Vega' })!;
		expect(again.text).toBe('Half a thought');
		notes.close();
		expect(notes.write({ key: 'star:97649', name: 'Altair' })!.text).toBe('');
		notes.back();
		expect(notes.write({ key: 'star:91262', name: 'Vega' })!.text).toBe('Half a thought');
	});

	it('waits on Close and Back while a note posts', async () => {
		let done: (v: { note: NoteRow; link: LinkRow | null }) => void = () => {};
		const { notes } = session({
			deps: {
				postNote: vi.fn(
					() => new Promise<{ note: NoteRow; link: LinkRow | null }>((r) => (done = r))
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = 'Clear tonight.';
		const posting = notes.post(draft);
		await vi.waitFor(() => expect(draft.posting).toBe(true));
		notes.back();
		notes.close();
		expect(notes.view?.kind).toBe('write');
		done({ note: note('note-1', { authorId: 'rin' }), link: null });
		await posting;
		expect(notes.view?.kind).toBe('place');
		notes.back();
		expect(notes.write({ key: 'star:91262', name: 'Vega' })!.text).toBe('');
	});

	it('drops a linked note that is gone, from the draft and from what you carry, and says so', async () => {
		const { notes, deps } = session({
			deps: { postNote: vi.fn(() => Promise.reject(new DataError('not-found'))) }
		});
		notes.carry(note('aina-1'));
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = 'Clear tonight.';
		await notes.pickPhoto(draft, new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' }));
		await notes.post(draft);
		expect(draft.error).toBe('The note you linked to is gone.');
		expect([draft.link, notes.carried]).toEqual([null, null]);
		expect(deps.deletePhoto).toHaveBeenCalledWith('pic-1');
	});

	it('lets go of a draft photo when a place replaces the panels, and of every timer on dispose', async () => {
		vi.useFakeTimers({
			toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']
		});
		const revoke = vi.spyOn(URL, 'revokeObjectURL');
		const { notes, live } = session({
			deps: {
				listNotes: vi.fn(() => Promise.resolve({ notes: [note('a')], total: 1, next: null }))
			}
		});
		notes.start();
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		await notes.pickPhoto(draft, new File(['jpeg'], 'a.jpg', { type: 'image/jpeg' }));
		const url = draft.photo!.url;
		notes.openPlace('star:91262', 'Vega');
		expect(revoke).toHaveBeenCalledWith(url);
		live[0](note('live', { $createdAt: at(0) }));
		notes.say('Linked.');
		notes.dispose();
		expect(vi.getTimerCount()).toBe(0);
		revoke.mockRestore();
	});
});

describe('live changes', () => {
	it('take a note that is gone off the open place and its count, and off its open thread', async () => {
		const { notes, gone } = session({
			deps: {
				listNotes: vi.fn(() =>
					Promise.resolve({ notes: [note('a'), note('b')], total: 5, next: 'b' })
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		const thread = notes.openThread(notes.place!.notes[0]);
		gone[0]('a');
		expect(notes.place!.notes.map((n) => n.$id)).toEqual(['b']);
		expect(notes.place!.total).toBe(4);
		expect(thread.error).toBe('This note is not here any more.');
		gone[0]('elsewhere-on-a-later-page');
		expect(notes.place!.total).toBe(3);
	});

	it('read the links of a note that arrived live again next time, when none had come yet', async () => {
		let linked = false;
		const linksFromMany = vi.fn((ids: string[]) =>
			Promise.resolve(
				linked && ids.includes('live') ? [link('l1', 'live', { toPlace: 'star:97649' })] : []
			)
		);
		const { notes, live } = session({
			deps: {
				listNotes: vi.fn(() =>
					Promise.resolve({
						notes: linked ? [note('live', { $createdAt: at(0) }), note('a')] : [note('a')],
						total: linked ? 2 : 1,
						next: null
					})
				),
				linksFromMany
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		const arrived = note('live', { $createdAt: at(0) });
		live[0](arrived);
		await settled();
		expect(notes.card(arrived).links).toEqual([]);
		linked = true;
		notes.close();
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.card(arrived).links).toEqual(['Altair']));
		expect(linksFromMany).toHaveBeenLastCalledWith(['live']);
	});
});

describe('sky taps', () => {
	it('after Back out of Write, the panel follows a place tapped meanwhile', () => {
		const { notes, sky } = session();
		notes.follow({ key: 'star:91262', name: 'Vega' });
		notes.write({ key: 'star:91262', name: 'Vega' });
		sky.selected = { key: 'star:97649', name: 'Altair' };
		notes.follow(sky.selected);
		expect(notes.view?.kind).toBe('write');
		notes.back();
		expect(notes.place?.key).toBe('star:97649');
	});

	it('after Back out of Write with empty sky tapped meanwhile, the sky picks the panel’s place again', () => {
		const { notes, sky } = session();
		notes.follow({ key: 'star:91262', name: 'Vega' });
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		notes.openPick(draft);
		sky.selected = null;
		notes.follow(null);
		notes.back();
		expect(notes.view?.kind).toBe('write');
		notes.back();
		expect(notes.place?.key).toBe('star:91262');
		expect(sky.select).toHaveBeenLastCalledWith('star:91262');
	});

	it('keep the words of an unsent reply for that note this visit', async () => {
		const a = note('a');
		const { notes, deps } = session({
			deps: {
				listNotes: vi.fn(() => Promise.resolve({ notes: [a], total: 1, next: null })),
				postReply: vi.fn(() =>
					Promise.resolve({
						$id: 'r1',
						$createdAt: at(0),
						noteId: 'a',
						authorId: 'rin',
						text: 'Lovely'
					} as ReplyRow)
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		notes.openThread(a).text = 'Lovely';
		notes.follow({ key: 'star:97649', name: 'Altair' });
		notes.follow({ key: 'star:91262', name: 'Vega' });
		const thread = notes.openThread(a);
		expect(thread.text).toBe('Lovely');
		await vi.waitFor(() => expect(thread.loading).toBe(false));
		await notes.sendReply(thread);
		expect(deps.postReply).toHaveBeenCalledOnce();
		notes.back();
		expect(notes.openThread(a).text).toBe('');
	});
});

describe('searching your notes', () => {
	const mineOf = (count: number, match: number) =>
		Array.from({ length: count }, (_, i) =>
			note(`m${i}`, { authorId: 'rin', placeName: i === match ? 'Deneb' : 'Polaris' })
		);
	const pages = (all: NoteRow[]) =>
		vi.fn((_author: string, options: { cursor?: string } = {}) => {
			const from = options.cursor ? Number(options.cursor.slice(1)) + 1 : 0;
			const notes = all.slice(from, from + 20);
			const more = from + 20 < all.length;
			return Promise.resolve({ notes, total: all.length, next: more ? notes.at(-1)!.$id : null });
		});

	it('reads on past the first notes until a search finds enough or there are none left', async () => {
		const listNotesBy = pages(mineOf(140, 130));
		const { notes } = session({ deps: { listNotesBy } });
		const draft = notes.write({ key: 'star:91262', name: 'Vega' })!;
		notes.openPick(draft);
		const view = notes.view;
		if (view?.kind !== 'pick') throw new Error('expected pick');
		await vi.waitFor(() => expect(notes.mine).toHaveLength(100));
		expect(listNotesBy).toHaveBeenCalledTimes(5);
		view.pick.query = 'deneb';
		await vi.waitFor(() =>
			expect(notes.pickLists(draft, view.pick).notes.map((n) => n.$id)).toEqual(['m130'])
		);
		await settled();
		expect(listNotesBy).toHaveBeenCalledTimes(7);
	});

	it('does the same for Link to this note', async () => {
		const listNotesBy = pages(mineOf(120, 110));
		const { notes } = session({ deps: { listNotesBy } });
		notes.link(note('aina-1'));
		const view = notes.view;
		if (view?.kind !== 'link') throw new Error('expected link');
		await vi.waitFor(() => expect(notes.linkable(view.link)).toHaveLength(20));
		view.link.query = 'deneb';
		await vi.waitFor(() => expect(notes.linkable(view.link).map((n) => n.$id)).toEqual(['m110']));
		expect(listNotesBy).toHaveBeenCalledTimes(6);
	});
});

describe('a note opened from elsewhere (the feed, a traveller)', () => {
	it('opens its place, picked in the sky, with the note and its replies on top', async () => {
		const { notes, sky, deps } = session();
		const away = note('x', { place: 'star:97649', placeName: 'Altair' });
		notes.openNote(away);
		expect(notes.place?.key).toBe('star:97649');
		expect(notes.place?.name).toBe('Altair');
		expect(sky.select).toHaveBeenCalledWith('star:97649');
		expect(notes.view?.kind).toBe('thread');
		expect(notes.stack).toHaveLength(2);
		await settled();
		expect(deps.listReplies).toHaveBeenCalledWith('x');
		notes.back();
		expect(notes.view?.kind).toBe('place');
	});

	it('asks a guest to sign in for Reply on a note with no replies to read', () => {
		const { notes, askSignIn } = session({ me: null });
		notes.replyAway(note('x'));
		expect(askSignIn).toHaveBeenCalled();
		expect(notes.view).toBeNull();
		notes.replyCounts.set('y', 2);
		notes.replyAway(note('y'));
		expect(notes.view?.kind).toBe('thread');
	});

	it('readies cards for notes it did not load itself: names, reply counts, links', async () => {
		const { notes, deps } = session({
			deps: { replyCounts: vi.fn(() => Promise.resolve(new Map([['x', 3]]))) }
		});
		await notes.prepare([note('x', { authorId: 'daniel', placeName: 'Altair' })]);
		expect(deps.getProfiles).toHaveBeenCalledWith(['daniel']);
		expect(notes.card(notes.known.get('x')!, { away: true })).toMatchObject({
			who: 'Daniel',
			meta: '@daniel · on Altair · 2h',
			replies: 3
		});
	});
});

describe('a note posting holds the panels', () => {
	function posting() {
		let finish: (v: { note: NoteRow; link: LinkRow | null }) => void = () => {};
		const s = session({
			deps: {
				postNote: vi.fn(
					() =>
						new Promise<{ note: NoteRow; link: LinkRow | null }>((resolve) => (finish = resolve))
				)
			}
		});
		const draft = s.notes.write({ key: 'star:91262', name: 'Vega' })!;
		draft.text = 'Clear night.';
		const sent = s.notes.post(draft);
		return { ...s, draft, sent, finish: (n: NoteRow) => finish({ note: n, link: null }) };
	}

	it('refuses a place or a note opened from outside while it posts', async () => {
		const { notes, draft, sent, finish } = posting();
		await settled();
		expect(notes.posting).toBe(true);
		expect(notes.openPlace('star:97649', 'Altair')).toBeNull();
		expect(notes.openNote(note('x', { place: 'star:97649', placeName: 'Altair' }))).toBeNull();
		expect(notes.view).toEqual({ kind: 'write', draft });
		finish(note('new', { authorId: 'rin' }));
		await sent;
		expect(notes.posting).toBe(false);
		expect(notes.place?.key).toBe('star:91262');
	});

	it('never brings a sent draft back: writing there again starts fresh', async () => {
		const { notes, sent, finish, deps } = posting();
		await settled();
		finish(note('new', { authorId: 'rin' }));
		await sent;
		const again = notes.write({ key: 'star:91262', name: 'Vega' })!;
		expect(again.text).toBe('');
		await settled();
		expect(again.noteId).not.toBe('note-1');
		expect(deps.newNoteId).toHaveBeenCalledTimes(2);
	});
});

/** A note its writer deleted after others replied (D-045). */
const removedNote = (id: string, over: Partial<NoteRow> = {}) =>
	note(id, { text: '', photoId: null, authorId: '_gone', removed: true, ...over });

describe('removed notes', () => {
	it('show as removed, keeping their place and reply count; nothing names a writer', async () => {
		const { notes } = session({
			deps: {
				listNotes: vi.fn(() =>
					Promise.resolve({ notes: [removedNote('gone'), note('b')], total: 2, next: null })
				),
				replyCounts: vi.fn(() => Promise.resolve(new Map([['gone', 2]])))
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.replyCounts.get('gone')).toBe(2));
		expect(notes.place!.notes.map((n) => n.$id)).toEqual(['gone', 'b']);
		expect(notes.card(notes.place!.notes[0])).toMatchObject({ removed: true, replies: 2 });
		expect(notes.card(notes.place!.notes[1]).removed).toBe(false);
		expect(notes.noteLabel(removedNote('gone'))).toBe('a removed note');
		expect(notes.noteTitle(removedNote('gone'))).toBe('A removed note on Vega');
	});

	it('become removed live where they sit, in the place and in an open thread', async () => {
		const { notes, removed } = session({
			deps: {
				listNotes: vi.fn(() =>
					Promise.resolve({ notes: [note('a'), note('b')], total: 2, next: null })
				)
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		const thread = notes.openThread(notes.place!.notes[1]);
		await vi.waitFor(() => expect(thread.loading).toBe(false));
		expect(thread.closed).toBe(false);
		removed[0](removedNote('b'));
		expect(notes.place!.notes.map((n) => [n.$id, n.removed === true])).toEqual([
			['a', false],
			['b', true]
		]);
		expect(notes.place!.total).toBe(2);
		expect(thread.note?.removed).toBe(true);
		expect(thread.closed).toBe(true);
	});

	it('take no reply: one refused as removed closes the thread and says why', async () => {
		const { notes, deps } = session({
			deps: { postReply: vi.fn(() => Promise.reject(new DataError('removed'))) }
		});
		const thread = notes.openThread(note('a'));
		await vi.waitFor(() => expect(thread.loading).toBe(false));
		thread.text = 'Hello';
		await notes.sendReply(thread);
		expect(thread.sendError).toBe('That note was removed, so it takes no new replies.');
		expect(thread.closed).toBe(true);
		expect(thread.note?.removed).toBe(true);
		await notes.sendReply(thread);
		expect(deps.postReply).toHaveBeenCalledOnce();
	});

	it('take no link: Link on one does nothing, and a link refused as removed says why', async () => {
		const { notes, deps } = session({
			deps: {
				linkNotes: vi.fn(() => Promise.reject(new DataError('removed'))),
				listNotesBy: vi.fn(() =>
					Promise.resolve({ notes: [note('mine', { authorId: 'rin' })], total: 1, next: null })
				)
			}
		});
		notes.link(removedNote('gone'));
		expect(notes.view).toBeNull();
		notes.link(note('a'));
		const view = notes.view;
		if (view?.kind !== 'link') throw new Error('expected link');
		await notes.linkFrom(view.link, note('mine', { authorId: 'rin' }));
		expect(deps.linkNotes).toHaveBeenCalledOnce();
		expect(view.link.error).toBe('That note was removed, so nothing new can link to it.');
	});

	it('are dropped from a new note that links to one, and from what you carry', async () => {
		const { notes } = session({
			deps: { postNote: vi.fn(() => Promise.reject(new DataError('removed'))) }
		});
		notes.carry(note('a'));
		const draft = notes.write({ key: 'star:97649', name: 'Altair' })!;
		draft.text = 'Over here.';
		await notes.post(draft);
		expect([draft.link, notes.carried]).toEqual([null, null]);
		expect(draft.error).toBe('That note was removed, so nothing new can link to it.');
	});
});

describe('deleting your note', () => {
	const placeWith = (...rows: NoteRow[]) => ({
		listNotes: vi.fn(() => Promise.resolve({ notes: rows, total: rows.length, next: null }))
	});

	it('asks first, knowing whether anyone else replied', async () => {
		const mine = note('mine', { authorId: 'rin' });
		const { notes, deps } = session({
			deps: {
				repliesToMany: vi.fn(() =>
					Promise.resolve([{ $id: 'r1', noteId: 'mine', authorId: 'aina' } as ReplyRow])
				)
			}
		});
		const asking = notes.askDelete(mine);
		expect(notes.deleting?.answered).toBeNull();
		await asking;
		expect(deps.repliesToMany).toHaveBeenCalledWith(['mine'], 'rin');
		expect(notes.deleting).toMatchObject({ answered: true, busy: false, error: null });
		notes.cancelDelete();
		expect(notes.deleting).toBeNull();
		expect(deps.deleteNote).not.toHaveBeenCalled();
	});

	it('asks only about your own notes', async () => {
		const { notes } = session();
		await notes.askDelete(note('theirs'));
		expect(notes.deleting).toBeNull();
	});

	it('a note nobody else replied to goes: off its place, its thread closed, and says so', async () => {
		const mine = note('mine', { authorId: 'rin' });
		const { notes, deps } = session({ deps: placeWith(mine, note('b')) });
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		notes.openThread(mine);
		await notes.askDelete(mine);
		expect(notes.deleting?.answered).toBe(false);
		await notes.confirmDelete();
		expect(deps.deleteNote).toHaveBeenCalledWith('mine');
		expect(notes.deleting).toBeNull();
		expect(notes.place!.notes.map((n) => n.$id)).toEqual(['b']);
		expect(notes.view?.kind).toBe('place');
		expect(notes.toast).toBe('Your note is deleted.');
	});

	it('a note others replied to stays where it was as a removed note, its thread closed', async () => {
		const mine = note('mine', { authorId: 'rin', photoId: 'pic' });
		const { notes } = session({
			deps: {
				...placeWith(note('a'), mine),
				repliesToMany: vi.fn(() =>
					Promise.resolve([{ $id: 'r1', noteId: 'mine', authorId: 'aina' } as ReplyRow])
				),
				deleteNote: vi.fn(() => Promise.resolve({ removed: true }))
			}
		});
		notes.follow({ key: 'star:91262', name: 'Vega' });
		await vi.waitFor(() => expect(notes.place!.loading).toBe(false));
		const thread = notes.openThread(mine);
		await notes.askDelete(mine);
		await notes.confirmDelete();
		expect(notes.place!.notes.map((n) => [n.$id, n.removed === true, n.text])).toEqual([
			['a', false, 'Note a'],
			['mine', true, '']
		]);
		expect(notes.view?.kind).toBe('thread');
		expect(thread.closed).toBe(true);
		expect(notes.card(thread.note!).removed).toBe(true);
		expect(notes.toast).toBe('Your note is removed. Its replies stay.');
	});

	it('says when it did not go, and stays asking', async () => {
		const mine = note('mine', { authorId: 'rin' });
		const { notes } = session({
			deps: { deleteNote: vi.fn(() => Promise.reject(new DataError('offline'))) }
		});
		await notes.askDelete(mine);
		await notes.confirmDelete();
		expect(notes.deleting?.error).toBe('You are offline. Check your connection and try again.');
		expect(notes.deleting?.busy).toBe(false);
	});
});
