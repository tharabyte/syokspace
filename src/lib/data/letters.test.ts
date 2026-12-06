import { AppwriteException, Channel, ExecutionMethod, Query } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isAppwriteId } from '../note.ts';
import { DataError } from './errors.ts';
import { DATABASE_ID, FUNCTIONS, TABLES } from './ids.ts';
import type { LetterBodyRow, LetterRow } from './types.ts';

// The one Appwrite client (./client.ts) is replaced by recording fakes, so
// these tests see exactly which calls letters.ts makes and never reach Appwrite.
const fake = vi.hoisted(() => ({
	listRows: vi.fn(),
	getRow: vi.fn(),
	createExecution: vi.fn(),
	subscribe: vi.fn()
}));
vi.mock('./client.ts', () => ({
	tablesDB: { listRows: fake.listRows, getRow: fake.getRow },
	functions: { createExecution: fake.createExecution },
	realtime: { subscribe: fake.subscribe }
}));

const {
	LETTERS_READ,
	changeLetter,
	letterBody,
	lettersFor,
	lettersFrom,
	newLetterId,
	openLetter,
	sendLetter,
	takeBackLetter,
	watchLetters
} = await import('./letters.ts');

const LETTERS = { databaseId: DATABASE_ID, tableId: TABLES.letters };
const BODIES = { databaseId: DATABASE_ID, tableId: TABLES.letterBodies };

const letterRow = (id: string, openedAt: string | null = null) =>
	({
		$id: id,
		fromId: 'user-rin',
		toId: 'user-ana',
		opensAt: '2026-12-07',
		openedAt
	}) as unknown as LetterRow;
const bodyRow = (id: string, text = 'Hello.') =>
	({ $id: id, letterId: id, text, photoId: null }) as unknown as LetterBodyRow;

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

/** What the last run of Fn people at /letters was sent. */
function sent(): unknown {
	const params = fake.createExecution.mock.calls.at(-1)?.[0] as {
		functionId: string;
		xpath: string;
		method: string;
		async: boolean;
		body: string;
	};
	expect([params.functionId, params.xpath, params.method, params.async]).toEqual([
		FUNCTIONS.people,
		'/letters',
		ExecutionMethod.POST,
		false
	]);
	return JSON.parse(params.body);
}

beforeEach(() => {
	vi.resetAllMocks();
	fake.listRows.mockResolvedValue({ total: 0, rows: [] });
});

describe('reading letters', () => {
	it('lists the letters to you and from you, newest first', async () => {
		fake.listRows.mockResolvedValue({ total: 1, rows: [letterRow('l-1')] });
		expect(await lettersFor('user-ana')).toEqual([letterRow('l-1')]);
		expect(await lettersFrom('user-rin')).toEqual([letterRow('l-1')]);
		expect(fake.listRows.mock.calls).toEqual([
			[
				{
					...LETTERS,
					queries: [
						Query.equal('toId', 'user-ana'),
						Query.orderDesc('$createdAt'),
						Query.limit(LETTERS_READ)
					]
				}
			],
			[
				{
					...LETTERS,
					queries: [
						Query.equal('fromId', 'user-rin'),
						Query.orderDesc('$createdAt'),
						Query.limit(LETTERS_READ)
					]
				}
			]
		]);
	});

	it('reads a letter’s words, or null while they are not yours to read yet', async () => {
		fake.getRow.mockResolvedValueOnce(bodyRow('l-1'));
		expect(await letterBody('l-1')).toEqual(bodyRow('l-1'));
		expect(fake.getRow).toHaveBeenCalledWith({ ...BODIES, rowId: 'l-1' });
		fake.getRow.mockRejectedValueOnce(new AppwriteException('raw', 404, 'row_not_found'));
		expect(await letterBody('l-1')).toBeNull();
		fake.getRow.mockRejectedValueOnce(new AppwriteException('raw', 401, 'user_unauthorized'));
		expect(await letterBody('l-1')).toBeNull();
	});

	it('words any other failure as a DataError', async () => {
		fake.listRows.mockRejectedValue(new TypeError('Failed to fetch'));
		expect((await refusal(lettersFor('user-ana'))).code).toBe('offline');
		fake.getRow.mockRejectedValue(new AppwriteException('raw', 500, 'general_server_error'));
		expect((await refusal(letterBody('l-1'))).code).toBe('unknown');
	});
});

describe('writing through Fn people at /letters', () => {
	it('makes a letter id once per draft: an Appwrite id, new each time', () => {
		const a = newLetterId();
		expect(isAppwriteId(a)).toBe(true);
		expect(newLetterId()).not.toBe(a);
	});

	it('sends a letter under the draft’s id, handing back the envelope and its words', async () => {
		const input = {
			letterId: 'draft-l',
			stationId: 'st-1',
			toId: 'user-ana',
			text: 'Hello.',
			opensAt: '2026-12-07T12:00:00.000Z',
			photoId: 'pic-1'
		};
		fake.createExecution.mockResolvedValue(
			ran(200, { letter: letterRow('draft-l'), body: bodyRow('draft-l') })
		);
		expect(await sendLetter(input)).toEqual({
			letter: letterRow('draft-l'),
			body: bodyRow('draft-l')
		});
		expect(sent()).toEqual({ action: 'send', ...input });
	});

	it('changes, takes back and opens, each by its action', async () => {
		fake.createExecution.mockResolvedValue(ran(200, { body: bodyRow('l-1', 'Again.') }));
		expect(await changeLetter({ letterId: 'l-1', text: 'Again.' })).toEqual(
			bodyRow('l-1', 'Again.')
		);
		expect(sent()).toEqual({ action: 'change', letterId: 'l-1', text: 'Again.' });

		fake.createExecution.mockResolvedValue(ran(200, { letterId: 'l-1' }));
		await expect(takeBackLetter('l-1')).resolves.toBeUndefined();
		expect(sent()).toEqual({ action: 'takeBack', letterId: 'l-1' });

		const opened = { letter: letterRow('l-1', '2026-12-07'), body: bodyRow('l-1') };
		fake.createExecution.mockResolvedValue(ran(200, opened));
		expect(await openLetter('l-1')).toEqual(opened);
		expect(sent()).toEqual({ action: 'open', letterId: 'l-1' });
	});

	it('words the refusals the UI must say, with when where it helps', async () => {
		fake.createExecution.mockResolvedValue(
			ran(403, { error: 'not-yet', nextAt: '2026-12-07T12:00:00.000Z' })
		);
		const early = await refusal(openLetter('l-1'));
		expect([early.code, early.nextAt]).toEqual(['not-yet', '2026-12-07T12:00:00.000Z']);

		fake.createExecution.mockResolvedValue(ran(409, { error: 'opened' }));
		expect((await refusal(changeLetter({ letterId: 'l-1', text: 'x' }))).code).toBe('opened');

		fake.createExecution.mockResolvedValue(
			ran(429, { error: 'too-many', nextAt: '2026-12-07T10:00:00.000Z' })
		);
		const full = await refusal(
			sendLetter({ letterId: 'd', stationId: 's', toId: 'u', text: 'x', opensAt: 't' })
		);
		expect([full.code, full.nextAt]).toEqual(['too-many', '2026-12-07T10:00:00.000Z']);

		fake.createExecution.mockResolvedValue(
			ran(400, { error: 'invalid', problems: { opensAt: 'opens-past' } })
		);
		const invalid = await refusal(
			sendLetter({ letterId: 'd', stationId: 's', toId: 'u', text: 'x', opensAt: 't' })
		);
		expect(invalid.problems).toEqual({ opensAt: 'opens-past' });
	});
});

describe('watching letters', () => {
	type Handler = (event: { events: string[]; payload: unknown }) => void;
	const event = (table: string, id: string, what: string) =>
		`tablesdb.${DATABASE_ID}.tables.${table}.rows.${id}.${what}`;

	it('hands on every change to an envelope or a body you may read, saying which', async () => {
		const unsubscribe = vi.fn(() => Promise.resolve());
		fake.subscribe.mockResolvedValue({ unsubscribe });
		const seen: string[] = [];
		const stop = watchLetters((c) => seen.push(`${c.kind} ${c.event} ${c.row.$id}`));
		const [channels, handler] = fake.subscribe.mock.calls[0] as [unknown[], Handler];
		const rows = (table: string) => Channel.tablesdb(DATABASE_ID).table(table).row();
		expect(channels.map(String)).toEqual(
			[TABLES.letters, TABLES.letterBodies].flatMap((t) => [
				String(rows(t).create()),
				String(rows(t).update()),
				String(rows(t).delete())
			])
		);
		handler({ events: [event(TABLES.letters, 'l1', 'create')], payload: { $id: 'l1' } });
		handler({ events: [event(TABLES.letterBodies, 'l1', 'update')], payload: { $id: 'l1' } });
		handler({ events: [event(TABLES.letters, 'l1', 'delete')], payload: { $id: 'l1' } });
		expect(seen).toEqual(['letter create l1', 'body update l1', 'letter delete l1']);
		stop();
		await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
	});

	it('words a subscription that could not start', async () => {
		fake.subscribe.mockRejectedValue(new TypeError('Failed to fetch'));
		const onError = vi.fn<(e: DataError) => void>();
		watchLetters(() => undefined, onError);
		await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
		expect(onError.mock.calls[0][0].code).toBe('offline');
	});
});
