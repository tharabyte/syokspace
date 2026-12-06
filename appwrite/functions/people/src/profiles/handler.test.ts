import { describe, expect, it } from 'vitest';
import {
	ConflictError,
	FIRST_SHIP,
	handleProfiles,
	type NewProfile,
	type ProfileRequest,
	type ProfileStore,
	type StoredProfile
} from './handler.ts';

// An in-memory profiles table that refuses a taken handle the way the unique
// index does, and records every write so a test can see what was sent.
function fakeStore(rows: StoredProfile[] = []) {
	const table = new Map(rows.map((r) => [r.$id, { ...r }]));
	const writes: { op: 'create' | 'update'; id: string; data: object; permissions?: string[] }[] =
		[];
	const handleTaken = (handle: string, by: string) =>
		[...table.values()].some((r) => r.handle === handle && r.$id !== by);

	const store: ProfileStore = {
		get: (id) => Promise.resolve(table.has(id) ? { ...table.get(id)! } : null),
		create: (id, data, permissions) => {
			writes.push({ op: 'create', id, data, permissions });
			if (table.has(id) || handleTaken(data.handle, id)) return Promise.reject(new ConflictError());
			const row = { $id: id, ...data };
			table.set(id, row);
			return Promise.resolve({ ...row });
		},
		update: (id, data) => {
			writes.push({ op: 'update', id, data });
			if (handleTaken(data.handle, id)) return Promise.reject(new ConflictError());
			const row = { ...table.get(id)!, ...data };
			table.set(id, row);
			return Promise.resolve({ ...row });
		}
	};
	return { store, table, writes };
}

const rin = { name: 'Rin', handle: 'rin', hue: 220 };

function call(
	req: Partial<ProfileRequest>,
	store: ProfileStore,
	logged: string[] = []
): ReturnType<typeof handleProfiles> {
	return handleProfiles(
		{ method: 'POST', userId: 'user-rin', bodyText: JSON.stringify(rin), ...req },
		{ store, logError: (message) => logged.push(message) }
	);
}

describe('Fn people /profiles', () => {
	it('takes only POST', async () => {
		const { store, writes } = fakeStore();
		for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
			expect(await call({ method }, store)).toEqual({ status: 405, body: { error: 'method' } });
		}
		expect(writes).toEqual([]);
	});

	it('refuses a guest', async () => {
		const { store, writes } = fakeStore();
		expect(await call({ userId: '' }, store)).toEqual({
			status: 401,
			body: { error: 'not-signed-in' }
		});
		expect(writes).toEqual([]);
	});

	it('refuses a body that is not JSON, naming every field', async () => {
		const { store, writes } = fakeStore();
		expect(await call({ bodyText: 'name=Rin' }, store)).toEqual({
			status: 400,
			body: {
				error: 'invalid',
				problems: { name: 'name-empty', handle: 'handle-too-short', hue: 'hue' }
			}
		});
		expect(await call({ bodyText: '' }, store)).toMatchObject({ status: 400 });
		expect(await call({ bodyText: 'null' }, store)).toMatchObject({ status: 400 });
		expect(writes).toEqual([]);
	});

	it('refuses values the profile rules refuse, with the problems', async () => {
		const { store, writes } = fakeStore();
		const body = JSON.stringify({ name: 'Rin', handle: 'admin', hue: 41 });
		expect(await call({ bodyText: body }, store)).toEqual({
			status: 400,
			body: { error: 'invalid', problems: { handle: 'handle-reserved', hue: 'hue' } }
		});
		expect(writes).toEqual([]);
	});

	it('creates a first profile under the caller id, cleaned, with the first ship and no path shown', async () => {
		const { store, writes } = fakeStore();
		const body = JSON.stringify({ name: '  Rin  ', handle: '@Rin', hue: 220 });
		const answer = await call({ bodyText: body }, store);
		const expected: NewProfile = {
			name: 'Rin',
			handle: 'rin',
			hue: 220,
			ship: FIRST_SHIP,
			showPath: false
		};
		expect(FIRST_SHIP).toBe('kestrel');
		expect(answer).toEqual({ status: 200, body: { profile: { $id: 'user-rin', ...expected } } });
		expect(writes).toEqual([{ op: 'create', id: 'user-rin', data: expected, permissions: [] }]);
	});

	it('adds no row permissions: the table reads for anyone, and nobody may change the row directly', async () => {
		const { store, writes } = fakeStore();
		await call({}, store);
		expect(writes[0].permissions).toEqual([]);
	});

	it('changes only name, handle and hue of an existing profile, keeping ship and showPath', async () => {
		const { store, table, writes } = fakeStore([
			{ $id: 'user-rin', name: 'Rin', handle: 'rin', hue: 220, ship: 'heron', showPath: true }
		]);
		const body = JSON.stringify({ name: 'Rin Tan', handle: 'rin_tan', hue: 40 });
		const answer = await call({ bodyText: body }, store);
		expect(writes).toEqual([
			{ op: 'update', id: 'user-rin', data: { name: 'Rin Tan', handle: 'rin_tan', hue: 40 } }
		]);
		const saved = {
			$id: 'user-rin',
			name: 'Rin Tan',
			handle: 'rin_tan',
			hue: 40,
			ship: 'heron',
			showPath: true
		};
		expect(answer).toEqual({ status: 200, body: { profile: saved } });
		expect(table.get('user-rin')).toEqual(saved);
	});

	it('keeps your own handle when you change only your name', async () => {
		const { store } = fakeStore([
			{ $id: 'user-rin', name: 'Rin', handle: 'rin', hue: 220, ship: 'kestrel', showPath: false }
		]);
		const answer = await call({ bodyText: JSON.stringify({ ...rin, name: 'Rin T' }) }, store);
		expect(answer.status).toBe(200);
	});

	it('answers 409 handle-taken when someone else has the handle, on a first profile or a change', async () => {
		const other = {
			$id: 'user-ana',
			name: 'Ana',
			handle: 'rin',
			hue: 40,
			ship: 'kestrel',
			showPath: false
		};
		const first = fakeStore([other]);
		expect(await call({}, first.store)).toEqual({ status: 409, body: { error: 'handle-taken' } });
		expect(first.table.has('user-rin')).toBe(false);

		const mine = {
			$id: 'user-rin',
			name: 'Rin',
			handle: 'rinny',
			hue: 220,
			ship: 'kestrel',
			showPath: false
		};
		const change = fakeStore([other, mine]);
		expect(await call({}, change.store)).toEqual({ status: 409, body: { error: 'handle-taken' } });
		expect(change.table.get('user-rin')).toEqual(mine);
	});

	it('writes to the caller row only, whatever id the body claims', async () => {
		const { store, table, writes } = fakeStore();
		const body = JSON.stringify({ ...rin, $id: 'user-ana', userId: 'user-ana', id: 'user-ana' });
		const answer = await call({ bodyText: body }, store);
		expect(answer.status).toBe(200);
		expect(writes.map((w) => w.id)).toEqual(['user-rin']);
		expect([...table.keys()]).toEqual(['user-rin']);
		// only the checked fields reach the row
		expect(writes[0].data).toEqual({ ...rin, ship: FIRST_SHIP, showPath: false });
	});

	it('updates instead when a second tap made the row between the read and the create', async () => {
		const { store, table } = fakeStore();
		const racing: ProfileStore = {
			...store,
			// the first read misses the row a moment-earlier request is creating
			get: (() => {
				let first = true;
				return (id: string) => {
					if (first) {
						first = false;
						table.set(id, { $id: id, ...rin, ship: FIRST_SHIP, showPath: false });
						return Promise.resolve(null);
					}
					return store.get(id);
				};
			})()
		};
		const answer = await call({ bodyText: JSON.stringify({ ...rin, hue: 40 }) }, racing);
		expect(answer).toEqual({
			status: 200,
			body: { profile: { $id: 'user-rin', ...rin, hue: 40, ship: FIRST_SHIP, showPath: false } }
		});
	});

	it('answers 500 unknown for anything else, logging the cause but never sending it', async () => {
		const { store } = fakeStore();
		const broken: ProfileStore = {
			...store,
			get: () => Promise.reject(new Error('database on fire'))
		};
		const logged: string[] = [];
		const answer = await call({}, broken, logged);
		expect(answer).toEqual({ status: 500, body: { error: 'unknown' } });
		expect(JSON.stringify(answer)).not.toContain('fire');
		expect(logged.join('\n')).toContain('database on fire');
	});
});
