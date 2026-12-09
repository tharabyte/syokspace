import { AppwriteException, Channel, ExecutionMethod, Query } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from './errors.ts';
import { LINKS_PER_NOTE } from '../limits.ts';
import { isAppwriteId } from '../note.ts';
import { DATABASE_ID, FUNCTIONS, TABLES } from './ids.ts';
import type { LinkRow, NoteRow, ReplyRow } from './types.ts';

// The one Appwrite client (./client.ts) is replaced by recording fakes, so
// these tests see exactly which calls notes.ts makes and never reach Appwrite.
const fake = vi.hoisted(() => ({
	listRows: vi.fn(),
	getRow: vi.fn(),
	createExecution: vi.fn(),
	subscribe: vi.fn(),
	me: vi.fn()
}));
vi.mock('./client.ts', () => ({
	account: { get: fake.me },
	tablesDB: { listRows: fake.listRows, getRow: fake.getRow },
	functions: { createExecution: fake.createExecution },
	realtime: { subscribe: fake.subscribe }
}));

const {
	NOTES_PAGE,
	NOTE_COUNT_ROWS,
	countNotesAt,
	deleteNote,
	deleteReply,
	getNote,
	isRemoved,
	getNotes,
	linkNotes,
	REPLY_COUNT_ROWS,
	linkedHere,
	linksFrom,
	linksFromMany,
	linksTo,
	linksToPlace,
	listNotes,
	listMyReplies,
	listNotesBy,
	listRecentNotes,
	MY_REPLIES_PAGE,
	listReplies,
	newNoteId,
	postNote,
	postReply,
	replyCounts,
	UPDATES_READ,
	linksToMany,
	notesAtMany,
	repliesToMany,
	watchArrivals,
	watchNotes
} = await import('./notes.ts');

const NOTES = { databaseId: DATABASE_ID, tableId: TABLES.notes };
const REPLIES = { databaseId: DATABASE_ID, tableId: TABLES.replies };
const LINKS = { databaseId: DATABASE_ID, tableId: TABLES.links };

const noteRow = (id: string, place = 'star:91262', at = '2026-12-06T10:00:00.000+00:00') =>
	({ $id: id, $createdAt: at, place, authorId: 'user-rin', text: 'Hi' }) as unknown as NoteRow;
const linkRow = (id: string, fromNoteId: string, to: Partial<LinkRow>, at = '2026-12-06') =>
	({
		$id: id,
		$createdAt: at,
		fromNoteId,
		toNoteId: null,
		toPlace: null,
		authorId: 'user-rin',
		...to
	}) as unknown as LinkRow;

const ran = (status: number, body: unknown) => ({
	status: 'completed',
	responseStatusCode: status,
	responseBody: JSON.stringify(body)
});

async function refusal(call: Promise<unknown>): Promise<DataError> {
	try {
		await call;
	} catch (e) {
		if (e instanceof DataError) return e;
		throw e;
	}
	throw new Error('expected a DataError');
}

beforeEach(() => {
	vi.resetAllMocks();
	fake.listRows.mockResolvedValue({ total: 0, rows: [] });
});

describe('reading notes', () => {
	it('lists the notes at a place newest first, with how many there are', async () => {
		const rows = [noteRow('b'), noteRow('a')];
		fake.listRows.mockResolvedValue({ total: 2, rows });
		expect(await listNotes('star:91262')).toEqual({ notes: rows, total: 2, next: null });
		expect(fake.listRows).toHaveBeenCalledWith({
			...NOTES,
			queries: [
				Query.equal('place', 'star:91262'),
				Query.orderDesc('$createdAt'),
				Query.limit(NOTES_PAGE)
			]
		});
	});

	it('pages on from a cursor, and hands back the next one while more remain', async () => {
		const rows = Array.from({ length: NOTES_PAGE }, (_, i) => noteRow(`n${i}`));
		fake.listRows.mockResolvedValue({ total: NOTES_PAGE * 3, rows });
		const page = await listNotes('star:91262', { cursor: 'n-before' });
		expect(page.next).toBe(`n${NOTES_PAGE - 1}`);
		expect(fake.listRows.mock.calls[0][0]).toMatchObject({
			queries: expect.arrayContaining([Query.cursorAfter('n-before')]) as unknown
		});
	});

	it('reads one note, or null when it is gone', async () => {
		fake.getRow.mockResolvedValueOnce(noteRow('a'));
		expect(await getNote('a')).toEqual(noteRow('a'));
		expect(fake.getRow).toHaveBeenCalledWith({ ...NOTES, rowId: 'a' });
		fake.getRow.mockRejectedValueOnce(new AppwriteException('raw', 404, 'row_not_found'));
		expect(await getNote('gone')).toBeNull();
	});

	it('reads many notes by id in one query per chunk, none for no ids', async () => {
		expect(await getNotes([])).toEqual([]);
		expect(fake.listRows).not.toHaveBeenCalled();
		const ids = Array.from({ length: 60 }, (_, i) => `n${i}`);
		fake.listRows.mockImplementation((p: { queries: string[] }) =>
			Promise.resolve({ total: 1, rows: [noteRow(p.queries[0])] })
		);
		const notes = await getNotes([...ids, 'n0']);
		expect(fake.listRows).toHaveBeenCalledTimes(2);
		expect(fake.listRows.mock.calls[0][0]).toEqual({
			...NOTES,
			queries: [Query.equal('$id', ids.slice(0, 50)), Query.limit(50)]
		});
		expect(fake.listRows.mock.calls[1][0]).toEqual({
			...NOTES,
			queries: [Query.equal('$id', ids.slice(50)), Query.limit(10)]
		});
		expect(notes).toHaveLength(2);
	});

	it('lists the notes one person left, newest first, a page at a time', async () => {
		const rows = Array.from({ length: NOTES_PAGE }, (_, i) => noteRow(`n${i}`));
		fake.listRows.mockResolvedValue({ total: NOTES_PAGE + 1, rows });
		const page = await listNotesBy('user-rin');
		expect(page).toEqual({ notes: rows, total: NOTES_PAGE + 1, next: `n${NOTES_PAGE - 1}` });
		expect(fake.listRows).toHaveBeenCalledWith({
			...NOTES,
			queries: [
				Query.equal('authorId', 'user-rin'),
				Query.orderDesc('$createdAt'),
				Query.limit(NOTES_PAGE)
			]
		});
		await listNotesBy('user-rin', { cursor: 'n19' });
		expect(fake.listRows.mock.calls[1][0]).toEqual({
			...NOTES,
			queries: [
				Query.equal('authorId', 'user-rin'),
				Query.orderDesc('$createdAt'),
				Query.cursorAfter('n19'),
				Query.limit(NOTES_PAGE)
			]
		});
	});

	it("lists more of one person's notes at once when asked", async () => {
		await listNotesBy('user-rin', { limit: 100 });
		expect(fake.listRows).toHaveBeenCalledWith({
			...NOTES,
			queries: [
				Query.equal('authorId', 'user-rin'),
				Query.orderDesc('$createdAt'),
				Query.limit(100)
			]
		});
	});

	it('lists the replies to a note oldest first', async () => {
		await listReplies('a');
		expect(fake.listRows).toHaveBeenCalledWith({
			...REPLIES,
			queries: [Query.equal('noteId', 'a'), Query.orderAsc('$createdAt'), Query.limit(50)]
		});
	});

	it('words a failed read as a DataError', async () => {
		fake.listRows.mockRejectedValue(new TypeError('Failed to fetch'));
		expect((await refusal(listNotes('star:0'))).code).toBe('offline');
	});
});

describe('reading many notes at once', () => {
	const reply = (noteId: string) => ({ noteId });

	it('counts the replies to many notes in one query per chunk, reading only noteId', async () => {
		expect(await replyCounts([])).toEqual(new Map());
		expect(fake.listRows).not.toHaveBeenCalled();
		fake.listRows.mockResolvedValue({
			total: 3,
			rows: [reply('a'), reply('b'), reply('a')]
		});
		const counts = await replyCounts(['a', 'b', 'c', 'a']);
		expect(counts).toEqual(
			new Map([
				['a', 2],
				['b', 1],
				['c', 0]
			])
		);
		expect(fake.listRows).toHaveBeenCalledOnce();
		expect(fake.listRows).toHaveBeenCalledWith({
			...REPLIES,
			queries: [
				Query.equal('noteId', ['a', 'b', 'c']),
				Query.select(['noteId']),
				Query.limit(REPLY_COUNT_ROWS)
			]
		});
	});

	it('splits many notes into chunks of 50', async () => {
		const ids = Array.from({ length: 60 }, (_, i) => `n${i}`);
		await replyCounts(ids);
		expect(fake.listRows.mock.calls.map((c) => (c[0] as { queries: string[] }).queries[0])).toEqual(
			[Query.equal('noteId', ids.slice(0, 50)), Query.equal('noteId', ids.slice(50))]
		);
	});

	it('counts each note on its own when a chunk fills one read, whatever total says', async () => {
		const full = Array.from({ length: REPLY_COUNT_ROWS }, () => reply('a'));
		fake.listRows.mockImplementation((p: { queries: string[] }) =>
			Promise.resolve(
				p.queries[0] === Query.equal('noteId', ['a', 'b'])
					? // total can be capped by Appwrite, so only a full read says there may be more
						{ total: REPLY_COUNT_ROWS, rows: full }
					: {
							total: p.queries[0] === Query.equal('noteId', 'a') ? REPLY_COUNT_ROWS + 4 : 1,
							rows: []
						}
			)
		);
		expect(await replyCounts(['a', 'b'])).toEqual(
			new Map([
				['a', REPLY_COUNT_ROWS + 4],
				['b', 1]
			])
		);
		expect(fake.listRows.mock.calls.slice(1).map((c) => c[0] as object)).toEqual([
			{
				...REPLIES,
				queries: [Query.equal('noteId', 'a'), Query.select(['noteId']), Query.limit(1)]
			},
			{
				...REPLIES,
				queries: [Query.equal('noteId', 'b'), Query.select(['noteId']), Query.limit(1)]
			}
		]);
	});

	it('reads the links many notes make in one query per chunk, oldest first', async () => {
		expect(await linksFromMany([])).toEqual([]);
		expect(fake.listRows).not.toHaveBeenCalled();
		const rows = [linkRow('l1', 'a', { toPlace: 'gal:mw' })];
		fake.listRows.mockResolvedValue({ total: 1, rows });
		expect(await linksFromMany(['a', 'b', 'a'])).toEqual(rows);
		expect(fake.listRows).toHaveBeenCalledWith({
			...LINKS,
			queries: [
				Query.equal('fromNoteId', ['a', 'b']),
				Query.orderAsc('$createdAt'),
				Query.limit(2 * LINKS_PER_NOTE)
			]
		});
	});

	it('trusts one read that is not full, even when total says more', async () => {
		fake.listRows.mockResolvedValue({ total: REPLY_COUNT_ROWS + 9, rows: [reply('a')] });
		expect(await replyCounts(['a', 'b'])).toEqual(
			new Map([
				['a', 1],
				['b', 0]
			])
		);
		expect(fake.listRows).toHaveBeenCalledOnce();
	});

	it('words a failed batch read as a DataError', async () => {
		fake.listRows.mockRejectedValue(new TypeError('Failed to fetch'));
		expect((await refusal(replyCounts(['a']))).code).toBe('offline');
		expect((await refusal(linksFromMany(['a']))).code).toBe('offline');
	});
});

describe('notes everywhere', () => {
	// Fails if the recent list is filtered to a place or a person, or comes oldest first.
	it('lists every note newest first, a page at a time', async () => {
		const rows = Array.from({ length: NOTES_PAGE }, (_, i) => noteRow(`n${i}`));
		fake.listRows.mockResolvedValue({ total: NOTES_PAGE * 2, rows });
		const page = await listRecentNotes();
		expect(page).toEqual({ notes: rows, total: NOTES_PAGE * 2, next: `n${NOTES_PAGE - 1}` });
		expect(fake.listRows).toHaveBeenCalledExactlyOnceWith({
			...NOTES,
			queries: [Query.orderDesc('$createdAt'), Query.limit(NOTES_PAGE)]
		});
	});

	// Fails if the cursor is dropped, so "more" would repeat the first page.
	it('pages on from a cursor, and says when it looks like the last page', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [noteRow('z')] });
		const page = await listRecentNotes({ cursor: 'n19' });
		expect(page.next).toBeNull();
		expect(fake.listRows).toHaveBeenCalledWith({
			...NOTES,
			queries: [Query.orderDesc('$createdAt'), Query.cursorAfter('n19'), Query.limit(NOTES_PAGE)]
		});
	});

	it('words a failed read as a DataError', async () => {
		fake.listRows.mockRejectedValue(new AppwriteException('raw', 500, 'general_server_error'));
		await expect(listRecentNotes()).rejects.toBeInstanceOf(DataError);
	});
});

describe('counting notes at places', () => {
	const at = (place: string) => ({ place });

	// Fails if a place with no notes is missing, a place is counted twice, or more is read than place.
	it('counts the notes at many places in one query, reading only place, 0 for none', async () => {
		expect(await countNotesAt([])).toEqual(new Map());
		expect(fake.listRows).not.toHaveBeenCalled();
		fake.listRows.mockResolvedValue({
			total: 3,
			rows: [at('star:91262'), at('gal:12'), at('star:91262')]
		});
		const counts = await countNotesAt(['star:91262', 'gal:12', 'star:0', 'star:91262']);
		expect(counts).toEqual(
			new Map([
				['star:91262', 2],
				['gal:12', 1],
				['star:0', 0]
			])
		);
		expect(fake.listRows).toHaveBeenCalledExactlyOnceWith({
			...NOTES,
			queries: [
				Query.equal('place', ['star:91262', 'gal:12', 'star:0']),
				Query.select(['place']),
				Query.limit(NOTE_COUNT_ROWS)
			]
		});
	});

	// Fails if a long list is sent as one query Appwrite may refuse.
	it('splits many places into chunks of 50', async () => {
		const places = Array.from({ length: 60 }, (_, i) => `star:${i + 1}`);
		const counts = await countNotesAt(places);
		expect(fake.listRows.mock.calls.map((c) => (c[0] as { queries: string[] }).queries[0])).toEqual(
			[Query.equal('place', places.slice(0, 50)), Query.equal('place', places.slice(50))]
		);
		expect([...counts.values()].every((n) => n === 0)).toBe(true);
		expect(counts.size).toBe(60);
	});

	// Fails if a full read is trusted: some notes would go uncounted.
	it('counts each place on its own when a chunk fills one read, whatever total says', async () => {
		const full = Array.from({ length: NOTE_COUNT_ROWS }, () => at('star:91262'));
		fake.listRows.mockImplementation((p: { queries: string[] }) =>
			Promise.resolve(
				p.queries[0] === Query.equal('place', ['star:91262', 'gal:12'])
					? { total: NOTE_COUNT_ROWS, rows: full }
					: {
							total: p.queries[0] === Query.equal('place', 'star:91262') ? NOTE_COUNT_ROWS + 7 : 2,
							rows: []
						}
			)
		);
		expect(await countNotesAt(['star:91262', 'gal:12'])).toEqual(
			new Map([
				['star:91262', NOTE_COUNT_ROWS + 7],
				['gal:12', 2]
			])
		);
		expect(fake.listRows.mock.calls.slice(1).map((c) => c[0] as object)).toEqual([
			{
				...NOTES,
				queries: [Query.equal('place', 'star:91262'), Query.select(['place']), Query.limit(1)]
			},
			{
				...NOTES,
				queries: [Query.equal('place', 'gal:12'), Query.select(['place']), Query.limit(1)]
			}
		]);
	});

	it('words a failed count as a DataError', async () => {
		fake.listRows.mockRejectedValue(new AppwriteException('raw', 500, 'general_server_error'));
		await expect(countNotesAt(['star:0'])).rejects.toBeInstanceOf(DataError);
	});
});

describe('reading links', () => {
	it('finds the links from a note, to a note and to a place', async () => {
		await linksFrom('a');
		await linksTo('b');
		await linksToPlace('gal:mw');
		expect(fake.listRows.mock.calls.map((c) => c[0] as object)).toEqual([
			{ ...LINKS, queries: [Query.equal('fromNoteId', 'a'), Query.limit(100)] },
			{
				...LINKS,
				queries: [Query.equal('toNoteId', 'b'), Query.orderDesc('$createdAt'), Query.limit(100)]
			},
			{
				...LINKS,
				queries: [Query.equal('toPlace', 'gal:mw'), Query.orderDesc('$createdAt'), Query.limit(100)]
			}
		]);
	});

	it('gathers the notes elsewhere that link to this place or to a note here, one each, newest link first', async () => {
		const here = 'star:91262';
		const tables: Record<string, (q: string[]) => object[]> = {
			[TABLES.notes]: (q) =>
				q[0].includes('"place"')
					? [noteRow('here-1', here), noteRow('here-2', here)]
					: [noteRow('far-1', 'gal:mw'), noteRow('far-2', 'star:0')],
			[TABLES.links]: (q) =>
				q[0].includes('toPlace')
					? [linkRow('l1', 'far-1', { toPlace: here }, '2026-12-01')]
					: [
							linkRow('l2', 'far-2', { toNoteId: 'here-1' }, '2026-12-03'),
							linkRow('l3', 'far-1', { toNoteId: 'here-2' }, '2026-12-02'),
							// a note here linking to another note here is not "linked here"
							linkRow('l4', 'here-2', { toNoteId: 'here-1' }, '2026-12-04')
						]
		};
		fake.listRows.mockImplementation((p: { tableId: string; queries: string[] }) => {
			const rows = tables[p.tableId](p.queries);
			return Promise.resolve({ total: rows.length, rows });
		});
		const linked = await linkedHere(here);
		expect(linked.map(({ note, link }) => [note.$id, link.$id])).toEqual([
			['far-2', 'l2'],
			['far-1', 'l3']
		]);
		const noteIdsAsked = fake.listRows.mock.calls
			.map((c) => c[0] as { tableId: string; queries: string[] })
			.filter((p) => p.tableId === TABLES.notes && p.queries[0].includes('$id'));
		// notes already known to be here are not fetched again
		expect(noteIdsAsked.map((p) => p.queries[0])).toEqual([Query.equal('$id', ['far-1', 'far-2'])]);
	});
});

describe('a link whose note is gone', () => {
	it('is left out of linked here, never breaking it', async () => {
		const here = 'star:91262';
		fake.listRows.mockImplementation((p: { tableId: string; queries: string[] }) => {
			const rows =
				p.tableId === TABLES.links
					? p.queries[0].includes('toPlace')
						? [
								linkRow('l1', 'far-1', { toPlace: here }, '2026-12-01'),
								linkRow('l2', 'deleted', { toPlace: here }, '2026-12-05')
							]
						: []
					: p.queries[0].includes('"place"')
						? []
						: // the note 'deleted' is not there any more
							[noteRow('far-1', 'gal:mw')];
			return Promise.resolve({ total: rows.length, rows });
		});
		const linked = await linkedHere(here);
		expect(linked.map(({ note, link }) => [note.$id, link.$id])).toEqual([['far-1', 'l1']]);
	});
});

describe('writing through Fn notes', () => {
	const asked = () => {
		const params = fake.createExecution.mock.calls[0][0] as { body: string };
		return { ...params, body: JSON.parse(params.body) as unknown };
	};

	it('makes a new note id each time, an Appwrite id, for one draft to keep', () => {
		const a = newNoteId();
		const b = newNoteId();
		expect(isAppwriteId(a)).toBe(true);
		expect(a).not.toBe(b);
	});

	it('leaves a note under the draft’s id and hands back the note and its link', async () => {
		const note = noteRow('draft-1');
		const link = linkRow('l', 'draft-1', { toPlace: 'gal:mw' });
		fake.createExecution.mockResolvedValue(ran(200, { note, link }));
		const input = {
			noteId: 'draft-1',
			place: 'star:0',
			placeName: 'Sun',
			text: 'Warm.',
			photoId: 'pic-1',
			link: { toPlace: 'gal:mw' }
		};
		expect(await postNote(input)).toEqual({ note, link });
		expect(asked()).toEqual({
			functionId: FUNCTIONS.notes,
			body: { action: 'note', ...input },
			method: ExecutionMethod.POST,
			async: false
		});
	});

	it('gives a null link when the note made none', async () => {
		fake.createExecution.mockResolvedValue(ran(200, { note: noteRow('new') }));
		expect(
			(await postNote({ noteId: 'draft-1', place: 'star:0', placeName: 'Sun', text: 'Hi' })).link
		).toBeNull();
	});

	it('words notes a day as too-many, with when the next is allowed', async () => {
		fake.createExecution.mockResolvedValue(
			ran(429, { error: 'too-many', nextAt: '2026-12-07T09:00:00.000Z' })
		);
		const e = await refusal(
			postNote({ noteId: 'draft-1', place: 'star:0', placeName: 'Sun', text: 'Hi' })
		);
		expect([e.code, e.nextAt]).toEqual(['too-many', '2026-12-07T09:00:00.000Z']);
	});

	it('words a refused note with its problems, and a photo not yours as not-allowed', async () => {
		fake.createExecution.mockResolvedValueOnce(
			ran(400, { error: 'invalid', problems: { text: 'text-empty' } })
		);
		const invalid = await refusal(
			postNote({ noteId: 'draft-1', place: 'star:0', placeName: 'Sun', text: '' })
		);
		expect([invalid.code, invalid.problems]).toEqual(['invalid', { text: 'text-empty' }]);
		fake.createExecution.mockResolvedValueOnce(ran(403, { error: 'not-allowed' }));
		const photo = await refusal(
			postNote({
				noteId: 'draft-1',
				place: 'star:0',
				placeName: 'Sun',
				text: 'Hi',
				photoId: 'theirs'
			})
		);
		expect(photo.code).toBe('not-allowed');
	});

	it('replies to a note', async () => {
		const reply = { $id: 'r', noteId: 'a', text: 'Same.' };
		fake.createExecution.mockResolvedValue(ran(200, { reply }));
		expect(await postReply({ noteId: 'a', text: 'Same.' })).toEqual(reply);
		expect(asked().body).toEqual({ action: 'reply', noteId: 'a', text: 'Same.' });
	});

	it('links two notes, wording a link already there as linked and a full note as too-many', async () => {
		const link = linkRow('l', 'a', { toNoteId: 'b' });
		fake.createExecution.mockResolvedValueOnce(ran(200, { link }));
		expect(await linkNotes({ fromNoteId: 'a', toNoteId: 'b' })).toEqual(link);
		expect(asked().body).toEqual({ action: 'link', fromNoteId: 'a', toNoteId: 'b' });

		fake.createExecution.mockResolvedValueOnce(ran(409, { error: 'linked' }));
		expect((await refusal(linkNotes({ fromNoteId: 'a', toPlace: 'star:0' }))).code).toBe('linked');
		fake.createExecution.mockResolvedValueOnce(ran(429, { error: 'too-many' }));
		expect((await refusal(linkNotes({ fromNoteId: 'a', toNoteId: 'b' }))).code).toBe('too-many');
	});

	// D-045: deleting your note or reply; a removed note takes no new reply or link.
	it('deletes your note, saying whether it went or stays as a removed note', async () => {
		fake.createExecution.mockResolvedValueOnce(ran(200, { noteId: 'a', removed: true }));
		expect(await deleteNote('a')).toEqual({ removed: true });
		expect(asked().body).toEqual({ action: 'delete', noteId: 'a' });
		fake.createExecution.mockResolvedValueOnce(ran(200, { noteId: 'a', removed: false }));
		expect(await deleteNote('a')).toEqual({ removed: false });
	});

	it('takes a note already gone (404) as deleted: a retry after a run cut short', async () => {
		fake.createExecution.mockResolvedValueOnce(ran(404, { error: 'not-found' }));
		expect(await deleteNote('a')).toEqual({ removed: false });
		fake.createExecution.mockResolvedValueOnce(ran(403, { error: 'not-allowed' }));
		expect((await refusal(deleteNote('a'))).code).toBe('not-allowed');
	});

	it('deletes your reply, saying whether the removed note it was under went too', async () => {
		fake.createExecution.mockResolvedValueOnce(ran(200, { replyId: 'r', noteGone: true }));
		expect(await deleteReply('r')).toEqual({ noteGone: true });
		expect(asked().body).toEqual({ action: 'deleteReply', replyId: 'r' });
		fake.createExecution.mockResolvedValueOnce(ran(404, { error: 'not-found' }));
		expect(await deleteReply('r')).toEqual({ noteGone: false });
	});

	it('words a reply or link to a removed note as removed', async () => {
		fake.createExecution.mockResolvedValueOnce(ran(409, { error: 'removed' }));
		expect((await refusal(postReply({ noteId: 'a', text: 'Hi' }))).code).toBe('removed');
		fake.createExecution.mockResolvedValueOnce(ran(409, { error: 'removed' }));
		expect((await refusal(linkNotes({ fromNoteId: 'b', toNoteId: 'a' }))).code).toBe('removed');
	});

	it('tells a removed note by its removed column alone', () => {
		expect(isRemoved({ ...noteRow('a'), removed: true })).toBe(true);
		expect(isRemoved(noteRow('a'))).toBe(false);
	});

	it('says when the outcome is unknown, so the same note can be sent again', async () => {
		fake.createExecution.mockResolvedValueOnce({
			status: 'failed',
			responseStatusCode: 0,
			responseBody: ''
		});
		const input = { noteId: 'draft-1', place: 'star:0', placeName: 'Sun', text: 'Hi' };
		expect((await refusal(postNote(input))).outcomeUnknown).toBe(true);
		fake.createExecution.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		expect((await refusal(postNote(input))).outcomeUnknown).toBe(true);
		fake.createExecution.mockResolvedValueOnce(ran(403, { error: 'not-allowed' }));
		expect((await refusal(postNote(input))).outcomeUnknown).toBe(false);
	});

	it('words a run that could not start as a DataError', async () => {
		fake.createExecution.mockRejectedValue(
			new AppwriteException('raw', 401, 'general_unauthorized_scope')
		);
		expect((await refusal(postReply({ noteId: 'a', text: 'Hi' }))).code).toBe('not-signed-in');
	});
});

describe('watching a place', () => {
	type Handler = (event: { events: string[]; payload: unknown }) => void;

	function subscribed() {
		const unsubscribe = vi.fn(() => Promise.resolve());
		fake.subscribe.mockResolvedValue({ unsubscribe });
		const seen: NoteRow[] = [];
		const gone: string[] = [];
		const stop = watchNotes(
			'star:91262',
			(n) => seen.push(n),
			undefined,
			(id) => gone.push(id)
		);
		const [channels, handler, queries] = fake.subscribe.mock.calls[0] as [
			unknown[],
			Handler,
			string[]
		];
		return { stop, seen, gone, channels, handler, queries, unsubscribe };
	}

	const event = (id: string, what: string) =>
		`tablesdb.${DATABASE_ID}.tables.${TABLES.notes}.rows.${id}.${what}`;

	it('listens for new and deleted rows in notes, at this place only', () => {
		const { channels, queries } = subscribed();
		const row = () => Channel.tablesdb(DATABASE_ID).table(TABLES.notes).row();
		expect(channels.map(String)).toEqual([String(row().create()), String(row().delete())]);
		expect(queries).toEqual([Query.equal('place', ['star:91262'])]);
	});

	it('hands on a new note here, and nothing else', () => {
		const { handler, seen, gone } = subscribed();
		handler({ events: [event('n1', 'create')], payload: noteRow('n1') });
		handler({ events: [event('n2', 'create')], payload: noteRow('n2', 'gal:mw') });
		handler({ events: [event('n3', 'update')], payload: noteRow('n3') });
		expect(seen.map((n) => n.$id)).toEqual(['n1']);
		expect(gone).toEqual([]);
	});

	it('hands on the id of a note deleted here, and of no other', () => {
		const { handler, seen, gone } = subscribed();
		handler({ events: [event('n1', 'delete')], payload: noteRow('n1') });
		handler({ events: [event('n2', 'delete')], payload: noteRow('n2', 'gal:mw') });
		expect(gone).toEqual(['n1']);
		expect(seen).toEqual([]);
	});

	it('still takes the call with only a place and onNote', () => {
		fake.subscribe.mockResolvedValue({ unsubscribe: () => Promise.resolve() });
		const seen: string[] = [];
		watchNotes('star:91262', (n) => seen.push(n.$id));
		const handler = fake.subscribe.mock.calls[0][1] as Handler;
		handler({ events: [event('n1', 'delete')], payload: noteRow('n1') });
		handler({ events: [event('n2', 'create')], payload: noteRow('n2') });
		expect(seen).toEqual(['n2']);
	});

	it('with onRemoved, also listens for changed notes and hands on one that became a removed note', () => {
		fake.subscribe.mockResolvedValue({ unsubscribe: () => Promise.resolve() });
		const removed: string[] = [];
		watchNotes(
			'star:91262',
			() => undefined,
			undefined,
			undefined,
			(n) => removed.push(n.$id)
		);
		const [channels, handler] = fake.subscribe.mock.calls[0] as [unknown[], Handler];
		const row = () => Channel.tablesdb(DATABASE_ID).table(TABLES.notes).row();
		expect(channels.map(String)).toEqual([
			String(row().create()),
			String(row().delete()),
			String(row().update())
		]);
		handler({ events: [event('n1', 'update')], payload: { ...noteRow('n1'), removed: true } });
		handler({ events: [event('n2', 'update')], payload: noteRow('n2') });
		handler({
			events: [event('n3', 'update')],
			payload: { ...noteRow('n3', 'gal:mw'), removed: true }
		});
		expect(removed).toEqual(['n1']);
	});

	it('stops: no note is handed on after, and the subscription is closed', async () => {
		const { stop, handler, seen, unsubscribe } = subscribed();
		stop();
		handler({ events: ['tablesdb.x.tables.notes.rows.n1.create'], payload: noteRow('n1') });
		expect(seen).toEqual([]);
		await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
	});
});

describe('reads for Updates', () => {
	const at = (h: number) => `2026-12-06T${String(h).padStart(2, '0')}:00:00.000+00:00`;

	it('reads nothing for no notes and no places', async () => {
		expect(await repliesToMany([])).toEqual([]);
		expect(await linksToMany([])).toEqual([]);
		expect(await notesAtMany([])).toEqual([]);
		expect(fake.listRows).not.toHaveBeenCalled();
	});

	it('reads the newest replies to many notes, newest first, UPDATES_READ a read', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [{ $id: 'r', noteId: 'a' }] });
		await repliesToMany(['a', 'b', 'a']);
		expect(fake.listRows).toHaveBeenCalledWith({
			...REPLIES,
			queries: [
				Query.equal('noteId', ['a', 'b']),
				Query.orderDesc('$createdAt'),
				Query.limit(UPDATES_READ)
			]
		});
	});

	it('reads the newest links to many notes', async () => {
		await linksToMany(['a']);
		expect(fake.listRows).toHaveBeenCalledWith({
			...LINKS,
			queries: [
				Query.equal('toNoteId', ['a']),
				Query.orderDesc('$createdAt'),
				Query.limit(UPDATES_READ)
			]
		});
	});

	it('reads the newest notes at many places, merged newest first and cut to UPDATES_READ', async () => {
		const places = Array.from({ length: 60 }, (_, i) => `star:${i}`);
		fake.listRows
			.mockResolvedValueOnce({ total: 1, rows: [noteRow('old', 'star:1', at(1))] })
			.mockResolvedValueOnce({ total: 1, rows: [noteRow('new', 'star:55', at(9))] });
		const notes = await notesAtMany(places);
		expect(notes.map((n) => n.$id)).toEqual(['new', 'old']);
		expect(fake.listRows).toHaveBeenCalledTimes(2);
		expect(fake.listRows).toHaveBeenNthCalledWith(1, {
			...NOTES,
			queries: [
				Query.equal('place', places.slice(0, 50)),
				Query.orderDesc('$createdAt'),
				Query.limit(UPDATES_READ)
			]
		});
	});

	// Fails if your own rows are cut after the read, where they can crowd out everyone else's.
	it('leaves out what one person wrote in the read itself', async () => {
		await repliesToMany(['a'], 'rin');
		await linksToMany(['a'], 'rin');
		await notesAtMany(['star:1'], 'rin');
		for (const call of fake.listRows.mock.calls)
			expect((call[0] as { queries: string[] }).queries).toContain(
				Query.notEqual('authorId', 'rin')
			);
	});

	it('words a failed read as a DataError', async () => {
		fake.listRows.mockRejectedValue(new TypeError('Failed to fetch'));
		expect((await refusal(notesAtMany(['star:1']))).code).toBe('offline');
	});
});

describe('watching for arrivals', () => {
	type Handler = (event: { events: string[]; payload: unknown }) => void;
	const event = (table: string, id: string, what: string) =>
		`tablesdb.${DATABASE_ID}.tables.${table}.rows.${id}.${what}`;

	it('listens for new notes, replies and links, and says which each is', async () => {
		const unsubscribe = vi.fn(() => Promise.resolve());
		fake.subscribe.mockResolvedValue({ unsubscribe });
		const seen: string[] = [];
		const stop = watchArrivals((a) => seen.push(`${a.kind}:${a.row.$id}`));
		const [channels, handler] = fake.subscribe.mock.calls[0] as [unknown[], Handler];
		const create = (table: string) =>
			String(Channel.tablesdb(DATABASE_ID).table(table).row().create());
		expect(channels.map(String)).toEqual([
			create(TABLES.notes),
			create(TABLES.replies),
			create(TABLES.links)
		]);
		handler({ events: [event(TABLES.notes, 'n1', 'create')], payload: { $id: 'n1' } });
		handler({ events: [event(TABLES.replies, 'r1', 'create')], payload: { $id: 'r1' } });
		handler({ events: [event(TABLES.links, 'l1', 'create')], payload: { $id: 'l1' } });
		handler({ events: [event(TABLES.notes, 'n2', 'update')], payload: { $id: 'n2' } });
		expect(seen).toEqual(['note:n1', 'reply:r1', 'link:l1']);
		stop();
		handler({ events: [event(TABLES.notes, 'n3', 'create')], payload: { $id: 'n3' } });
		expect(seen).toHaveLength(3);
		await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
	});

	it('words a subscription that could not start', async () => {
		fake.subscribe.mockRejectedValue(new TypeError('Failed to fetch'));
		const onError = vi.fn<(e: DataError) => void>();
		watchArrivals(() => undefined, onError);
		await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
		expect(onError.mock.calls[0][0].code).toBe('offline');
	});
});

// You > Your notes (Mockup 3.12): the caller's own replies, each with its note.
describe('listMyReplies', () => {
	const reply = (id: string, noteId: string) =>
		({
			$id: id,
			$createdAt: '2026-12-06',
			noteId,
			authorId: 'user-rin',
			text: 'Hi'
		}) as unknown as ReplyRow;

	beforeEach(() => {
		fake.me.mockReset();
		fake.listRows.mockReset();
	});

	it('lists the signed-in person’s replies newest first, each with its note, removed or not', async () => {
		fake.me.mockResolvedValue({ $id: 'user-rin' });
		const replies = [reply('r1', 'n1'), reply('r2', 'n2'), reply('r3', 'n1')];
		const removed = { ...noteRow('n2'), text: '', authorId: '_gone', removed: true } as NoteRow;
		fake.listRows
			.mockResolvedValueOnce({ total: 3, rows: replies })
			.mockResolvedValueOnce({ total: 2, rows: [noteRow('n1'), removed] });
		const page = await listMyReplies();
		expect(fake.listRows.mock.calls[0][0]).toEqual({
			...REPLIES,
			queries: [
				Query.equal('authorId', 'user-rin'),
				Query.orderDesc('$createdAt'),
				Query.limit(MY_REPLIES_PAGE)
			]
		});
		expect(fake.listRows.mock.calls[1][0]).toEqual({
			...NOTES,
			queries: [Query.equal('$id', ['n1', 'n2']), Query.limit(2)]
		});
		expect(page).toEqual({
			replies: [
				{ reply: replies[0], note: noteRow('n1') },
				{ reply: replies[1], note: removed },
				{ reply: replies[2], note: noteRow('n1') }
			],
			total: 3,
			next: null
		});
		expect(isRemoved(page.replies[1].note!)).toBe(true);
	});

	it('pages on from a cursor, and says where the next page starts on a full one', async () => {
		fake.me.mockResolvedValue({ $id: 'user-rin' });
		const replies = Array.from({ length: MY_REPLIES_PAGE }, (_, i) => reply(`r${i}`, 'n1'));
		fake.listRows
			.mockResolvedValueOnce({ total: MY_REPLIES_PAGE + 1, rows: replies })
			.mockResolvedValueOnce({ total: 1, rows: [noteRow('n1')] });
		const page = await listMyReplies({ cursor: 'r-before' });
		expect((fake.listRows.mock.calls[0][0] as { queries: string[] }).queries).toEqual([
			Query.equal('authorId', 'user-rin'),
			Query.orderDesc('$createdAt'),
			Query.cursorAfter('r-before'),
			Query.limit(MY_REPLIES_PAGE)
		]);
		expect(page.next).toBe(`r${MY_REPLIES_PAGE - 1}`);
	});

	it('gives a reply whose note is no longer there a null note, and reads no notes for none', async () => {
		fake.me.mockResolvedValue({ $id: 'user-rin' });
		fake.listRows
			.mockResolvedValueOnce({ total: 1, rows: [reply('r1', 'gone')] })
			.mockResolvedValueOnce({ total: 0, rows: [] });
		expect((await listMyReplies()).replies).toEqual([{ reply: reply('r1', 'gone'), note: null }]);
		fake.listRows.mockReset().mockResolvedValueOnce({ total: 0, rows: [] });
		expect(await listMyReplies()).toEqual({ replies: [], total: 0, next: null });
		expect(fake.listRows).toHaveBeenCalledTimes(1);
	});

	it('answers not-signed-in for a guest, reading nothing', async () => {
		fake.me.mockRejectedValue(
			new AppwriteException('no session', 401, 'general_unauthorized_scope')
		);
		await expect(listMyReplies()).rejects.toMatchObject({ code: 'not-signed-in' });
		expect(fake.listRows).not.toHaveBeenCalled();
	});
});
