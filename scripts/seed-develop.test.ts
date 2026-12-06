import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { linkRowId, PUBLIC_READ } from '../appwrite/functions/notes/src/handler.ts';
import { TABLES } from '../src/lib/data/ids.ts';
import { parseGalaxies, parseStars } from '../src/lib/engine/data.ts';
import { describePlace } from '../src/lib/engine/find.ts';
import { Universe } from '../src/lib/engine/universe.ts';
import { LINKS_PER_NOTE, NOTES_PER_DAY } from '../src/lib/limits.ts';
import { checkNote, checkReply, isAppwriteId } from '../src/lib/note.ts';
import { checkProfile, HUES } from '../src/lib/profile.ts';
import { SAMPLE_LABEL, samplePlan, type PlannedRow } from './sample-travellers.ts';
import {
	DEVELOP_ENDPOINT,
	DEVELOP_PROJECT,
	checkTarget,
	removeSample,
	seedSample,
	type SeedApi
} from './seed-develop.ts';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const DAY = 24 * 3600 * 1000;
const plan = samplePlan(NOW);
const at = (row: PlannedRow) => Date.parse(row.data.$createdAt as string);

const dir = new URL('../static/data/', import.meta.url);
const bytes = (f: string): ArrayBuffer => new Uint8Array(readFileSync(new URL(f, dir))).buffer;
const json = (f: string): unknown => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const universe = new Universe(
	parseStars(
		json('meta.json'),
		bytes('stars.f32'),
		bytes('ids.u32'),
		bytes('spect.u8'),
		json('names.json'),
		json('keys.json')
	),
	parseGalaxies(json('galaxies.json'), bytes('galaxies.f32'))
);

describe('the sample travellers', () => {
	// Fails if a sample person could not have been made by Fn profiles (bad handle, hue, name).
	it('are about 8 people whose profiles pass the profile rules', () => {
		expect(plan.users.length).toBeGreaterThanOrEqual(6);
		expect(plan.profiles.map((p) => p.id)).toEqual(plan.users.map((u) => u.id));
		for (const p of plan.profiles) {
			const { handle, name, hue } = p.data as { handle: string; name: string; hue: number };
			expect(checkProfile({ handle, name, hue }), handle).toEqual({
				ok: true,
				value: { handle, name, hue }
			});
			expect(HUES).toContain(hue);
			expect(p.permissions).toEqual([]);
		}
		expect(new Set(plan.profiles.map((p) => p.data.handle)).size).toBe(plan.profiles.length);
	});

	// Fails if a sample id could collide with a real one or is not an Appwrite id.
	it('use fixed Appwrite ids that say they are samples, each once', () => {
		const rows = [...plan.profiles, ...plan.notes, ...plan.replies];
		for (const row of rows) expect(isAppwriteId(row.id) && row.id.startsWith('sample-')).toBe(true);
		for (const user of plan.users) expect(user.id).toMatch(/^sample-[a-z0-9]+$/);
		const all = [...rows, ...plan.links].map((r) => r.id);
		expect(new Set(all).size).toBe(all.length);
	});
});

describe('the sample notes', () => {
	// Fails if a note sits on a key the sky does not know, or carries a name the sky does not show.
	it('are about 40, on real places, each with the name the sky gives it', () => {
		expect(plan.notes.length).toBeGreaterThanOrEqual(35);
		for (const note of plan.notes) {
			const info = describePlace(universe, note.data.place as string);
			expect(info?.name, note.data.place as string).toBe(note.data.placeName);
		}
		const kinds = new Set(plan.notes.map((n) => (n.data.place as string).split(':')[0]));
		expect(kinds).toEqual(new Set(['star', 'gal']));
	});

	// Fails if a text could not have passed Fn notes, or breaks the copy rules (em dash, !, emoji).
	it('read like people wrote them through the app', () => {
		for (const row of [...plan.notes, ...plan.replies]) {
			const text = row.data.text as string;
			const check = 'place' in row.data ? checkNote(row.data) : checkReply(row.data);
			expect(check.ok, text).toBe(true);
			expect(text).not.toMatch(/[—!]|\p{Extended_Pictographic}/u);
			expect(text).not.toMatch(/syokspace/i);
		}
	});

	// Fails if a sample note could be changed or deleted by anyone, unlike a real one.
	it('carry exactly the permissions Fn notes gives', () => {
		for (const row of [...plan.notes, ...plan.replies, ...plan.links])
			expect(row.permissions).toEqual([PUBLIC_READ]);
	});

	// Fails if the notes bunch up at one moment, sit in the future, or break notes a day.
	it('spread over the last two weeks, at most NOTES_PER_DAY a day each', () => {
		const times = plan.notes.map(at);
		for (const t of times) {
			expect(t).toBeLessThan(NOW.getTime());
			expect(t).toBeGreaterThan(NOW.getTime() - 14 * DAY);
		}
		expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(10 * DAY);
		for (const note of plan.notes) {
			const mine = plan.notes.filter(
				(n) => n.data.authorId === note.data.authorId && Math.abs(at(n) - at(note)) < DAY
			);
			expect(mine.length).toBeLessThanOrEqual(NOTES_PER_DAY);
		}
	});

	// Fails if a profile says someone started flying after their first note.
	it('come after their writer started flying', () => {
		const since = new Map(plan.profiles.map((p) => [p.id, at(p)]));
		for (const row of [...plan.notes, ...plan.replies])
			expect(at(row)).toBeGreaterThan(since.get(row.data.authorId as string)!);
	});
});

describe('the sample replies and links', () => {
	const notes = new Map(plan.notes.map((n) => [n.id, n]));

	// Fails if a reply hangs off a note that is not there, or comes before it.
	it('reply to sample notes, after them', () => {
		expect(plan.replies.length).toBeGreaterThanOrEqual(8);
		for (const r of plan.replies) {
			const note = notes.get(r.data.noteId as string);
			expect(note, r.id).toBeDefined();
			expect(at(r)).toBeGreaterThan(at(note!));
			expect(at(r)).toBeLessThan(NOW.getTime());
		}
	});

	// Fails if a link could not have been made through Fn notes: not your note, an unknown
	// place, a missing note, past LINKS_PER_NOTE, or an id other than the one the function fixes.
	it('link like Fn notes links', () => {
		expect(plan.links.length).toBeGreaterThanOrEqual(6);
		const from = new Map<string, number>();
		for (const l of plan.links) {
			const note = notes.get(l.data.fromNoteId as string)!;
			expect(note).toBeDefined();
			expect(l.data.authorId).toBe(note.data.authorId);
			from.set(note.id, (from.get(note.id) ?? 0) + 1);
			const toNoteId = l.data.toNoteId as string | null;
			const toPlace = l.data.toPlace as string | null;
			expect([toNoteId, toPlace].filter(Boolean)).toHaveLength(1);
			if (toNoteId) {
				expect(notes.get(toNoteId)).toBeDefined();
				expect(at(l)).toBeGreaterThan(at(notes.get(toNoteId)!));
				expect(l.id).toBe(linkRowId(note.id, { toNoteId, toPlace: null }));
			} else {
				expect(describePlace(universe, toPlace!)).not.toBeNull();
				expect(l.id).toBe(linkRowId(note.id, { toNoteId: null, toPlace: toPlace! }));
			}
			expect(at(l)).toBeGreaterThanOrEqual(at(note));
		}
		for (const n of from.values()) expect(n).toBeLessThanOrEqual(LINKS_PER_NOTE);
	});
});

/** An in-memory Appwrite holding users and rows, recording what the seed did. */
function memory() {
	const users = new Map<string, { name: string; labels: string[] }>();
	const tables = new Map<string, Map<string, PlannedRow>>();
	const created: string[] = [];
	const writes: string[] = [];
	const table = (id: string) => tables.get(id) ?? tables.set(id, new Map()).get(id)!;
	const api: SeedApi = {
		getUser: (id) => Promise.resolve(users.get(id) ?? null),
		createUser: (id, name) => {
			if (users.has(id)) return Promise.reject(new Error('409'));
			users.set(id, { name, labels: [] });
			created.push(id);
			return Promise.resolve();
		},
		setLabels: (id, labels) => {
			users.get(id)!.labels = labels;
			return Promise.resolve();
		},
		getRow: (tableId, id) => {
			const row = table(tableId).get(id);
			return Promise.resolve(row ? { $id: row.id, ...row.data } : null);
		},
		profileIdsWithHandle: (handle) =>
			Promise.resolve(
				[...table(TABLES.profiles).values()]
					.filter((r) => r.data.handle === handle)
					.map((r) => r.id)
			),
		upsertRow: (tableId, row) => {
			table(tableId).set(row.id, row);
			writes.push(row.id);
			return Promise.resolve();
		},
		sampleUserIds: () =>
			Promise.resolve(
				[...users].filter(([, u]) => u.labels.includes(SAMPLE_LABEL)).map(([id]) => id)
			),
		deleteRowsWhere: (tableId, column, values) => {
			const t = table(tableId);
			for (const [id, row] of t)
				if (values.includes(column === '$id' ? id : (row.data[column] as string))) t.delete(id);
			return Promise.resolve();
		},
		deleteUser: (id) => {
			users.delete(id);
			return Promise.resolve();
		}
	};
	/** A row someone else wrote, as it would be on the project. */
	const put = (tableId: string, id: string, data: Record<string, unknown>) =>
		table(tableId).set(id, { id, data, permissions: [] });
	return { api, users, tables, created, writes, put };
}

/** Whether nothing at all was made or written. */
function untouched(m: ReturnType<typeof memory>): void {
	expect(m.created).toEqual([]);
	expect(m.writes).toEqual([]);
	for (const u of m.users.values()) expect(u.labels).not.toContain(SAMPLE_LABEL);
}

describe('seeding develop', () => {
	// Fails if the seed could write sample people into any project or region but develop.
	it('refuses every project and endpoint but develop', () => {
		expect(DEVELOP_PROJECT).toBe('6b14b7ea001781a2325a');
		expect(DEVELOP_ENDPOINT).toBe('https://sgp.cloud.appwrite.io/v1');
		expect(() => checkTarget(DEVELOP_ENDPOINT, DEVELOP_PROJECT)).not.toThrow();
		for (const id of ['', 'syokspace-prod', '6b14b7ea001781a2325b'])
			expect(() => checkTarget(DEVELOP_ENDPOINT, id)).toThrow(/develop/);
		for (const url of [
			'',
			'https://cloud.appwrite.io/v1',
			'https://fra.cloud.appwrite.io/v1',
			'http://sgp.cloud.appwrite.io/v1',
			'https://sgp.cloud.appwrite.io.example.com/v1'
		])
			expect(() => checkTarget(url, DEVELOP_PROJECT)).toThrow(/develop/);
	});

	// Fails if a second run doubles anything up, or a user is left without the sample label.
	it('makes everything once, labelled, however often it runs', async () => {
		const m = memory();
		await seedSample(m.api, plan);
		await seedSample(m.api, samplePlan(new Date(NOW.getTime() + DAY)));
		expect(m.created).toEqual(plan.users.map((u) => u.id));
		for (const u of m.users.values()) expect(u.labels).toEqual([SAMPLE_LABEL]);
		expect(m.tables.get(TABLES.profiles)?.size).toBe(plan.profiles.length);
		expect(m.tables.get(TABLES.notes)?.size).toBe(plan.notes.length);
		expect(m.tables.get(TABLES.replies)?.size).toBe(plan.replies.length);
		expect(m.tables.get(TABLES.links)?.size).toBe(plan.links.length);
	});

	// Fails if a real person who picked a sample id (a magic URL token lets a client choose
	// its user id) is adopted, labelled and written for.
	it('refuses, naming it, a user with a sample id who has no sample label', async () => {
		const m = memory();
		m.users.set(plan.users[0].id, { name: 'Someone', labels: ['admin'] });
		await expect(seedSample(m.api, plan)).rejects.toThrow(plan.users[0].id);
		expect(m.users.get(plan.users[0].id)?.labels).toEqual(['admin']);
		untouched(m);
	});

	// Fails if a row someone else wrote under a sample id (Fn notes takes any valid note id
	// from the app) is overwritten.
	it.each([
		[TABLES.notes, 'sample-n05', { authorId: 'real-user', text: 'mine' }],
		[TABLES.replies, 'sample-r02', { authorId: 'real-user', text: 'mine' }],
		[TABLES.links, plan.links[0].id, { authorId: 'real-user', fromNoteId: 'x' }],
		[TABLES.profiles, 'sample-aina', { handle: 'aina' }]
	])('refuses, writing nothing, when %s row %s is not a sample one', async (tableId, id, data) => {
		const m = memory();
		m.put(tableId, id, data);
		if (tableId === TABLES.profiles) {
			// a profile row under a sample id is only ever a sample user's
			await seedSample(m.api, plan);
			expect(m.tables.get(tableId)?.get(id)?.data.name).toBe('Aina Rahman');
			return;
		}
		await expect(seedSample(m.api, plan)).rejects.toThrow(id);
		expect(m.tables.get(tableId)?.get(id)?.data).toEqual(data);
		untouched(m);
	});

	// Fails if a taken handle is found only when its profile is written, leaving half a seed.
	it('refuses, writing nothing, when someone else holds a sample handle', async () => {
		const m = memory();
		m.put(TABLES.profiles, 'real-user', { handle: 'leomarsh', name: 'Leo' });
		await expect(seedSample(m.api, plan)).rejects.toThrow(/leomarsh/);
		untouched(m);
	});

	// Fails if --remove leaves sample rows or users behind, or touches anyone else's.
	it('removes the rows sample people wrote, their profiles, then them, and nothing else', async () => {
		const m = memory();
		await seedSample(m.api, plan);
		m.put(TABLES.notes, 'real-note', { authorId: 'real-user', place: 'star:0' });
		m.put(TABLES.profiles, 'real-user', {});
		m.users.set('real-user', { name: 'Real', labels: [] });
		const removed = await removeSample(m.api, plan);
		expect(removed).toBe(plan.users.length);
		expect([...m.users.keys()]).toEqual(['real-user']);
		expect([...m.tables.get(TABLES.notes)!.keys()]).toEqual(['real-note']);
		expect([...m.tables.get(TABLES.profiles)!.keys()]).toEqual(['real-user']);
		expect(m.tables.get(TABLES.replies)?.size).toBe(0);
		expect(m.tables.get(TABLES.links)?.size).toBe(0);
	});

	// Fails if the label alone is trusted: a user labelled sample by someone else, or a
	// sample-looking id the plan does not hold, is removed with everything they wrote.
	it('removes only labelled users whose id is a sample id in the plan', async () => {
		const m = memory();
		await seedSample(m.api, plan);
		for (const id of ['real-user', 'sample-zed'])
			m.users.set(id, { name: id, labels: [SAMPLE_LABEL] });
		m.put(TABLES.notes, 'real-note', { authorId: 'real-user' });
		m.put(TABLES.notes, 'zed-note', { authorId: 'sample-zed' });
		m.put(TABLES.profiles, 'sample-zed', {});
		expect(await removeSample(m.api, plan)).toBe(plan.users.length);
		expect([...m.users.keys()].sort()).toEqual(['real-user', 'sample-zed']);
		expect([...m.tables.get(TABLES.notes)!.keys()].sort()).toEqual(['real-note', 'zed-note']);
		expect([...m.tables.get(TABLES.profiles)!.keys()]).toEqual(['sample-zed']);
	});
});
