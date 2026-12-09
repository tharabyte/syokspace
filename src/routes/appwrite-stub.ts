import type { Page } from '@playwright/test';

// A pretend Appwrite at the network for the end-to-end tests: the app's own
// data modules and the real SDK run; every request to Appwrite's cloud is
// answered here from tables in memory, or refused. Live updates get a socket
// that never says anything. Nothing reaches the real project. Stations and
// letters start empty: a test puts in the rows it needs.

const ENDPOINT = 'https://sgp.cloud.appwrite.io/v1';
const ORIGIN = 'http://localhost:4173';
export const SUN = 'star:0';
/** In view when you start flying, so a tap reaches it. */
export const BETELGEUSE = 'star:27989';
export const VEGA = 'star:91262';

/** A 1x1 png: small enough to shrink and upload in no time. */
export const PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);

export type Row = Record<string, unknown> & { $id: string; $createdAt: string };
type Query = { method: string; attribute?: string; values?: unknown[] };

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
export const row = (fields: Record<string, unknown> & { $id: string }, minutesAgo = 0): Row => ({
	$createdAt: ago(minutesAgo),
	$updatedAt: ago(minutesAgo),
	$permissions: [],
	...fields
});

const user = {
	$id: 'u1',
	$createdAt: '2026-12-06T00:00:00.000+00:00',
	$updatedAt: '2026-12-06T00:00:00.000+00:00',
	name: 'Rin Tan',
	email: 'rin@example.com',
	status: true,
	labels: [],
	prefs: {}
};

export type Call = { method: string; path: string; body: unknown };

/** The sky's notes as the stub holds them: two at Betelgeuse, one at Vega linking to one of them. */
function tables(): Record<string, Row[]> {
	return {
		profiles: [
			row({
				$id: 'u1',
				name: 'Rin Tan',
				handle: 'rin_tan',
				hue: 40,
				ship: 'default',
				showPath: true
			}),
			row({ $id: 'aina', name: 'Aina', handle: 'aina', hue: 190, ship: 'default', showPath: true }),
			row({
				$id: 'daniel',
				name: 'Daniel',
				handle: 'daniel',
				hue: 330,
				ship: 'default',
				showPath: true
			})
		],
		notes: [
			row(
				{
					$id: 'n-aina',
					authorId: 'aina',
					place: BETELGEUSE,
					placeName: 'Betelgeuse',
					text: 'Orange, like a lamp left on.\nThe first star I ever flew to.',
					photoId: null,
					editedAt: null
				},
				120
			),
			row(
				{
					$id: 'n-daniel',
					authorId: 'daniel',
					place: BETELGEUSE,
					placeName: 'Betelgeuse',
					text: 'Start here, then fly to Vega.',
					photoId: null,
					editedAt: null
				},
				300
			),
			row(
				{
					$id: 'n-far',
					authorId: 'daniel',
					place: VEGA,
					placeName: 'Vega',
					text: 'The other end of the river.',
					photoId: null,
					editedAt: null
				},
				60
			)
		],
		replies: [
			row({ $id: 'r1', noteId: 'n-aina', authorId: 'daniel', text: 'Same light, every time.' }, 90),
			row({ $id: 'r2', noteId: 'n-aina', authorId: 'aina', text: 'It never gets old.' }, 30)
		],
		links: [
			row(
				{ $id: 'l1', fromNoteId: 'n-daniel', toNoteId: null, toPlace: VEGA, authorId: 'daniel' },
				300
			),
			row(
				{ $id: 'l2', fromNoteId: 'n-far', toNoteId: 'n-aina', toPlace: null, authorId: 'daniel' },
				60
			)
		],
		stations: [],
		station_members: [],
		letters: [],
		letter_bodies: []
	};
}

function select(rows: Row[], queries: Query[]): { total: number; rows: Row[] } {
	let out = [...rows];
	for (const q of queries) {
		if (q.method === 'equal') {
			const values = q.values ?? [];
			out = out.filter((r) => values.includes(r[q.attribute!]));
		}
		if (q.method === 'startsWith') {
			const start = (q.values?.[0] as string | undefined) ?? '';
			out = out.filter((r) => String(r[q.attribute!]).startsWith(start));
		}
		// full text: any word of the query starts a word of the column, ignoring case
		if (q.method === 'search') {
			const words = ((q.values?.[0] as string | undefined) ?? '')
				.toLowerCase()
				.split(/\s+/)
				.filter(Boolean);
			out = out.filter((r) =>
				String(r[q.attribute!])
					.toLowerCase()
					.split(/\s+/)
					.some((w) => words.some((q) => w.startsWith(q)))
			);
		}
		if (q.method === 'orderDesc') out.sort((a, b) => b.$createdAt.localeCompare(a.$createdAt));
		if (q.method === 'orderAsc') out.sort((a, b) => a.$createdAt.localeCompare(b.$createdAt));
	}
	const total = out.length;
	const after = queries.find((q) => q.method === 'cursorAfter')?.values?.[0];
	if (after) out = out.slice(out.findIndex((r) => r.$id === after) + 1);
	const limit = queries.find((q) => q.method === 'limit')?.values?.[0];
	if (typeof limit === 'number') out = out.slice(0, limit);
	return { total, rows: out };
}

/**
 * A pretend Appwrite with the tables, Fn notes, Fn people (its /profiles,
 * /stations, /letters and /account areas, picked by the execution's path as
 * the real one does) and the photos bucket.
 */
export async function stubAppwrite(page: Page, options: { signedIn?: boolean } = {}) {
	const state = {
		signedIn: options.signedIn ?? false,
		tables: tables(),
		photos: new Set<string>(),
		/** Fn notes answers once this settles: hold it to keep a note posting. */
		notesGate: Promise.resolve()
	};
	const calls: Call[] = [];
	let made = 0;
	/** When each of u1's deleted or removed notes was posted: they still count (D-046). */
	const gonePosts: string[] = [];

	// live updates: a socket that opens and stays quiet
	await page.routeWebSocket(/\/realtime/, () => {});
	// anything on Appwrite's cloud the stub below does not answer is refused
	await page.route(/^https:\/\/([^/]+\.)?appwrite\.io\//, (route) => route.abort());

	await page.route(`${ENDPOINT}/**`, async (route) => {
		const request = route.request();
		const cors = {
			'access-control-allow-origin': ORIGIN,
			'access-control-allow-credentials': 'true',
			'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
			'access-control-allow-headers':
				(await request.headerValue('access-control-request-headers')) ?? '*'
		};
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });

		const method = request.method();
		const url = new URL(request.url());
		const path = url.pathname.replace(/^\/v1/, '');
		const isJson = (request.headers()['content-type'] ?? '').includes('application/json');
		const body: unknown = isJson && request.postData() ? request.postDataJSON() : null;
		calls.push({ method, path, body });
		const json = (status: number, data: unknown) =>
			route.fulfill({
				status,
				headers: { ...cors, 'content-type': 'application/json' },
				body: JSON.stringify(data)
			});
		const refuse = (status: number, type: string) =>
			json(status, { message: type, code: status, type, version: '1.8.0' });
		const ran = (status: number, data: unknown) =>
			json(201, {
				$id: `run${calls.length}`,
				status: 'completed',
				responseStatusCode: status,
				responseBody: JSON.stringify(data)
			});

		if (method === 'GET' && path === '/account')
			return state.signedIn ? json(200, user) : refuse(401, 'general_unauthorized_scope');

		const list = path.match(/^\/tablesdb\/[^/]+\/tables\/([^/]+)\/rows$/);
		if (method === 'GET' && list) {
			const queries = [...url.searchParams.entries()]
				.filter(([key]) => key.startsWith('queries'))
				.map(([, value]) => JSON.parse(value) as Query);
			return json(200, select(state.tables[list[1]] ?? [], queries));
		}
		const one = path.match(/^\/tablesdb\/[^/]+\/tables\/([^/]+)\/rows\/([^/]+)$/);
		if (method === 'GET' && one) {
			const found = (state.tables[one[1]] ?? []).find((r) => r.$id === one[2]);
			return found ? json(200, found) : refuse(404, 'row_not_found');
		}

		// watches are the one table people write straight from the browser
		const watches = /^\/tablesdb\/[^/]+\/tables\/watches\/rows$/.test(path);
		if (method === 'POST' && watches) {
			if (!state.signedIn) return refuse(401, 'user_unauthorized');
			const input = body as { rowId: string; data: { place: string } };
			const watch = row({ $id: input.rowId, place: input.data.place });
			(state.tables.watches ??= []).push(watch);
			return json(201, watch);
		}
		if (method === 'DELETE' && one?.[1] === 'watches') {
			state.tables.watches = (state.tables.watches ?? []).filter((r) => r.$id !== one[2]);
			return route.fulfill({ status: 204, headers: cors });
		}

		// nobody else is flying
		if (method === 'GET' && path === '/presences')
			return state.signedIn
				? json(200, { total: 0, presences: [] })
				: refuse(401, 'general_unauthorized_scope');
		if (method === 'DELETE' && path.startsWith('/presences/'))
			return route.fulfill({ status: 204, headers: cors });

		if (method === 'POST' && path === '/storage/buckets/photos/files') {
			const id = `pic${state.photos.size + 1}`;
			state.photos.add(id);
			return json(201, { $id: id, bucketId: 'photos', name: 'photo.jpg', sizeOriginal: 100 });
		}
		const file = path.match(/^\/storage\/buckets\/photos\/files\/([^/]+)(\/view)?$/);
		if (method === 'DELETE' && file) {
			state.photos.delete(file[1]);
			return route.fulfill({ status: 204, headers: cors });
		}
		if (method === 'GET' && file?.[2])
			return route.fulfill({
				status: 200,
				headers: { ...cors, 'content-type': 'image/png' },
				body: PIXEL
			});

		if (method === 'POST' && path === '/functions/notes/executions') {
			await state.notesGate;
			if (!state.signedIn) return ran(401, { error: 'not-signed-in' });
			const input = JSON.parse((body as { body: string }).body) as Record<string, unknown>;
			const now = new Date().toISOString();
			if (input.action === 'note') {
				const today = [
					...state.tables.notes.filter((n) => n.authorId === 'u1').map((n) => n.$createdAt),
					...gonePosts
				].sort((a, b) => Date.parse(b) - Date.parse(a));
				if (today.length >= 5)
					return ran(429, {
						error: 'too-many',
						nextAt: new Date(Date.parse(today[4]) + 86_400_000).toISOString()
					});
				made += 1;
				const note = row({
					$id: `mine-${made}`,
					authorId: 'u1',
					place: input.place,
					placeName: input.placeName,
					text: input.text,
					photoId: input.photoId ?? null,
					editedAt: null,
					$createdAt: now
				});
				state.tables.notes.push(note);
				const to = input.link as { toNoteId?: string; toPlace?: string } | undefined;
				const link = to
					? row({
							$id: `link-${made}`,
							fromNoteId: note.$id,
							toNoteId: to.toNoteId ?? null,
							toPlace: to.toPlace ?? null,
							authorId: 'u1'
						})
					: null;
				if (link) state.tables.links.push(link);
				return ran(200, link ? { note, link } : { note });
			}
			const target = (id: unknown) => state.tables.notes.find((n) => n.$id === id);
			// D-045: a removed note takes no new reply or link
			if (input.action === 'reply' && target(input.noteId)?.removed === true)
				return ran(409, { error: 'removed' });
			if (input.action === 'link' && target(input.toNoteId)?.removed === true)
				return ran(409, { error: 'removed' });
			if (input.action === 'delete') {
				const note = target(input.noteId);
				if (!note) return ran(404, { error: 'not-found' });
				if (note.removed === true) return ran(200, { noteId: note.$id, removed: true });
				if (note.authorId !== 'u1') return ran(403, { error: 'not-allowed' });
				const t = state.tables;
				const answered = t.replies.some((r) => r.noteId === note.$id && r.authorId !== 'u1');
				gonePosts.push(note.$createdAt);
				if (answered) {
					t.links = t.links.filter(
						(l) => l.fromNoteId !== note.$id && !(l.toNoteId === note.$id && l.authorId === 'u1')
					);
					Object.assign(note, { text: '', photoId: null, authorId: '_gone', removed: true });
				} else {
					t.replies = t.replies.filter((r) => r.noteId !== note.$id);
					t.links = t.links.filter((l) => l.fromNoteId !== note.$id && l.toNoteId !== note.$id);
					t.notes = t.notes.filter((n) => n !== note);
				}
				return ran(200, { noteId: note.$id, removed: answered });
			}
			if (input.action === 'deleteReply') {
				const t = state.tables;
				const reply = t.replies.find((r) => r.$id === input.replyId);
				if (!reply) return ran(404, { error: 'not-found' });
				if (reply.authorId !== 'u1') return ran(403, { error: 'not-allowed' });
				t.replies = t.replies.filter((r) => r !== reply);
				const note = target(reply.noteId);
				const noteGone = note?.removed === true && !t.replies.some((r) => r.noteId === note.$id);
				if (noteGone) {
					t.links = t.links.filter((l) => l.toNoteId !== note.$id);
					t.notes = t.notes.filter((n) => n !== note);
				}
				return ran(200, { replyId: reply.$id, noteGone });
			}
			if (input.action === 'reply') {
				const reply = row({
					$id: `reply-${calls.length}`,
					noteId: input.noteId,
					authorId: 'u1',
					text: input.text
				});
				state.tables.replies.push(reply);
				return ran(200, { reply });
			}
			if (input.action === 'link') {
				const link = row({
					$id: `link-x${calls.length}`,
					fromNoteId: input.fromNoteId,
					toNoteId: input.toNoteId ?? null,
					toPlace: input.toPlace ?? null,
					authorId: 'u1'
				});
				state.tables.links.push(link);
				return ran(200, { link });
			}
		}

		const now = new Date().toISOString();
		const memberId = (stationId: string, userId: string) => `${stationId}-${userId}`;
		const members = () => state.tables.station_members;
		// Fn people: one function, its area picked by the execution's path.
		const peopleArea =
			method === 'POST' && path === '/functions/people/executions'
				? ((body as { path?: string }).path ?? '')
				: undefined;
		if (peopleArea === '/stations') {
			if (!state.signedIn) return ran(401, { error: 'not-signed-in' });
			const input = JSON.parse((body as { body: string }).body) as Record<string, string>;
			const mine = members().find((m) => m.stationId === input.stationId && m.userId === 'u1');
			const station = state.tables.stations.find((st) => st.$id === input.stationId);
			if (input.action === 'found') {
				const station = row({
					$id: input.stationId,
					name: input.name,
					place: input.place,
					model: input.model,
					hue: 40,
					visibility: input.visibility,
					founderId: 'u1',
					$createdAt: now
				});
				const member = row({
					$id: memberId(input.stationId, 'u1'),
					stationId: input.stationId,
					userId: 'u1',
					role: 'founder',
					joinedAt: now,
					$createdAt: now
				});
				state.tables.stations.unshift(station);
				members().unshift(member);
				return ran(200, { station, member });
			}
			if (input.action === 'invite') {
				if (station?.founderId !== 'u1') return ran(403, { error: 'not-allowed' });
				const member = row({
					$id: memberId(input.stationId, input.userId),
					stationId: input.stationId,
					userId: input.userId,
					role: 'invited',
					joinedAt: null,
					$createdAt: now
				});
				members().push(member);
				return ran(200, { member });
			}
			if (!mine) return ran(404, { error: 'not-found' });
			// D-045: the founder hands the station to a member
			if (input.action === 'handOver') {
				if (station?.founderId !== 'u1') return ran(403, { error: 'not-allowed' });
				const them = members().find(
					(m) => m.stationId === input.stationId && m.userId === input.userId
				);
				if (them?.role !== 'member')
					return ran(400, { error: 'invalid', problems: { userId: 'not-member' } });
				const founded = state.tables.stations.filter((st) => st.founderId === input.userId);
				if (founded.length >= 3) return ran(409, { error: 'over-limit' });
				station.founderId = input.userId;
				them.role = 'founder';
				mine.role = 'member';
				return ran(200, { station });
			}
			if (input.action === 'accept') {
				Object.assign(mine, { role: 'member', joinedAt: now });
				return ran(200, { member: mine });
			}
			if (input.action === 'decline' || input.action === 'leave') {
				if (mine.role === 'founder' || station?.founderId === 'u1')
					return ran(403, { error: 'founder-stays' });
				state.tables.station_members = members().filter((m) => m !== mine);
				return ran(200, {});
			}
		}

		if (peopleArea === '/letters') {
			if (!state.signedIn) return ran(401, { error: 'not-signed-in' });
			const input = JSON.parse((body as { body: string }).body) as Record<string, string>;
			const letter = state.tables.letters.find((l) => l.$id === input.letterId);
			const words = state.tables.letter_bodies.find((b) => b.$id === input.letterId);
			if (input.action === 'send') {
				const sent = row({
					$id: input.letterId,
					stationId: input.stationId,
					fromId: 'u1',
					toId: input.toId,
					opensAt: input.opensAt,
					openedAt: null,
					$createdAt: now
				});
				const text = row({
					$id: input.letterId,
					letterId: input.letterId,
					text: input.text,
					photoId: input.photoId ?? null,
					$createdAt: now
				});
				state.tables.letters.unshift(sent);
				state.tables.letter_bodies.unshift(text);
				return ran(200, { letter: sent, body: text });
			}
			if (!letter || !words) return ran(404, { error: 'not-found' });
			if (input.action === 'open') {
				if (Date.parse(letter.opensAt as string) > Date.now())
					return ran(409, { error: 'not-yet', nextAt: letter.opensAt });
				letter.openedAt ??= now;
				return ran(200, { letter, body: words });
			}
			if (letter.openedAt) return ran(409, { error: 'opened' });
			if (input.action === 'change') {
				words.text = input.text;
				return ran(200, { body: words });
			}
			if (input.action === 'takeBack') {
				state.tables.letters = state.tables.letters.filter((l) => l !== letter);
				state.tables.letter_bodies = state.tables.letter_bodies.filter((b) => b !== words);
				return ran(200, {});
			}
		}

		if (peopleArea === '/profiles') {
			if (!state.signedIn) return ran(401, { error: 'not-signed-in' });
			const input = JSON.parse((body as { body: string }).body) as Record<string, unknown>;
			const fields = { name: input.name, handle: input.handle, hue: input.hue };
			if (state.tables.profiles.some((p) => p.handle === input.handle && p.$id !== user.$id))
				return ran(409, { error: 'handle-taken' });
			const mine = state.tables.profiles.find((p) => p.$id === user.$id);
			if (mine) Object.assign(mine, fields, { $updatedAt: now });
			else
				state.tables.profiles.push(
					row({ $id: user.$id, ...fields, ship: 'kestrel', showPath: false, $createdAt: now })
				);
			return ran(200, { profile: state.tables.profiles.find((p) => p.$id === user.$id) });
		}

		// Deleting your account (D-044), as Fn people at /account does it, then signed out.
		if (peopleArea === '/account') {
			if (!state.signedIn) return refuse(401, 'general_unauthorized_scope');
			const input = JSON.parse((body as { body: string }).body) as Record<string, unknown>;
			if (input.action !== 'delete')
				return ran(400, { error: 'invalid', problems: { action: 'action' } });
			const me = user.$id;
			const t = state.tables;
			const keep = (name: string, drop: (r: Row) => boolean) => {
				t[name] = (t[name] ?? []).filter((r) => !drop(r));
			};
			// a station of yours someone else is in is handed over first: nothing goes
			const mineBuilt = t.stations.filter((st) => st.founderId === me);
			const shared = mineBuilt
				.filter((st) =>
					members().some(
						(m) =>
							m.stationId === st.$id &&
							m.userId !== me &&
							(m.role === 'member' || m.role === 'founder')
					)
				)
				.map((st) => st.$id);
			if (shared.length > 0) return ran(409, { error: 'hand-over-first', stationIds: shared });
			const closed = new Set(mineBuilt.map((st) => st.$id));
			// a note of yours someone else replied to stays as a removed note (D-045)
			for (const n of t.notes)
				if (
					n.authorId === me &&
					!closed.has(String(n.place).slice(3)) &&
					t.replies.some((r) => r.noteId === n.$id && r.authorId !== me)
				) {
					keep('links', (x) => x.fromNoteId === n.$id);
					Object.assign(n, { text: '', photoId: null, authorId: '_gone', removed: true });
				}
			const myNotes = new Set(t.notes.filter((n) => n.authorId === me).map((n) => n.$id));
			for (const n of t.notes) if (closed.has(String(n.place).slice(3))) myNotes.add(n.$id);
			keep('replies', (x) => x.authorId === me || myNotes.has(String(x.noteId)));
			// a removed note left with no reply goes, with the links to it
			for (const n of t.notes)
				if (n.removed === true && !t.replies.some((r) => r.noteId === n.$id)) myNotes.add(n.$id);
			keep(
				'links',
				(x) =>
					x.authorId === me ||
					myNotes.has(String(x.fromNoteId)) ||
					myNotes.has(String(x.toNoteId)) ||
					closed.has(String(x.toPlace).slice(3))
			);
			keep('notes', (x) => myNotes.has(x.$id));
			// the stub's watches are all yours (others' on a closed station would go too)
			keep('watches', () => true);
			// an opened letter you wrote stays with its recipient, its writer no longer here
			for (const l of t.letters) if (l.fromId === me && l.openedAt) l.fromId = '_gone';
			const gone = new Set(
				t.letters.filter((l) => l.toId === me || (l.fromId === me && !l.openedAt)).map((l) => l.$id)
			);
			keep('letter_bodies', (x) => gone.has(x.$id));
			keep('letters', (x) => gone.has(x.$id));
			keep('station_members', (x) => x.userId === me || closed.has(String(x.stationId)));
			keep('stations', (x) => closed.has(x.$id));
			keep('profiles', (x) => x.$id === me);
			state.signedIn = false;
			return ran(200, { deleted: true });
		}

		if (
			peopleArea !== undefined &&
			!['/profiles', '/stations', '/letters', '/account'].includes(peopleArea)
		)
			return ran(404, { error: 'not-found' });

		return refuse(501, `not stubbed: ${method} ${path}${peopleArea ? ` at ${peopleArea}` : ''}`);
	});

	return { state, calls };
}

/** Posts made to Fn notes, as the function read them. */
export function notesRuns(calls: Call[]): Record<string, unknown>[] {
	return calls
		.filter((c) => c.path === '/functions/notes/executions')
		.map((c) => JSON.parse((c.body as { body: string }).body) as Record<string, unknown>);
}
