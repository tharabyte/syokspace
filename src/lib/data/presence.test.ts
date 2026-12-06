import { AppwriteException, Channel, Permission, Query, Role } from 'appwrite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from './errors.ts';

// The one Appwrite client (./client.ts) is replaced by recording fakes.
const fake = vi.hoisted(() => ({
	upsertPresence: vi.fn(),
	subscribe: vi.fn(),
	list: vi.fn(),
	remove: vi.fn()
}));
vi.mock('./client.ts', () => ({
	realtime: { upsertPresence: fake.upsertPresence, subscribe: fake.subscribe },
	presences: { list: fake.list, delete: fake.remove }
}));

const { FLYING, FLYING_READ, fly, land, listFlying, readFlyer, watchFlying } =
	await import('./presence.ts');

const presence = (
	userId: string,
	metadata: unknown,
	updated = '2026-12-06T12:00:00.000+00:00'
) => ({
	$id: userId,
	userId,
	status: FLYING,
	metadata,
	$updatedAt: updated
});

beforeEach(() => {
	vi.resetAllMocks();
});

describe('fly', () => {
	it('says where you are and how you move, under your own id, for anyone signed in', async () => {
		fake.upsertPresence.mockResolvedValue(undefined);
		await fly('rin', { p: [1, 2, 3], v: [0, 0, -0.5] });
		expect(fake.upsertPresence).toHaveBeenCalledWith({
			presenceId: 'rin',
			status: FLYING,
			metadata: { p: [1, 2, 3], v: [0, 0, -0.5] },
			permissions: [Permission.read(Role.users())]
		});
	});

	it('words a refusal as a DataError', async () => {
		fake.upsertPresence.mockRejectedValue(
			new AppwriteException('no', 401, 'general_unauthorized_scope')
		);
		await expect(fly('rin', { p: [0, 0, 0], v: [0, 0, 0] })).rejects.toBeInstanceOf(DataError);
	});
});

describe('readFlyer', () => {
	it('reads position, velocity and when, from a presence', () => {
		expect(readFlyer(presence('aina', { p: [1, 2, 3], v: [0.5, 0, 0] }))).toEqual({
			userId: 'aina',
			p: [1, 2, 3],
			v: [0.5, 0, 0],
			at: Date.parse('2026-12-06T12:00:00.000+00:00')
		});
	});

	it('drops what anyone could have written wrong: not numbers, not three, not finite', () => {
		expect(readFlyer(presence('a', { p: [1, 2], v: [0, 0, 0] }))).toBeNull();
		expect(readFlyer(presence('a', { p: [1, 2, '3'], v: [0, 0, 0] }))).toBeNull();
		expect(readFlyer(presence('a', { p: [1, 2, Infinity], v: [0, 0, 0] }))).toBeNull();
		expect(readFlyer(presence('a', { p: [1, 2, 3] }))).toBeNull();
		expect(readFlyer(presence('a', null))).toBeNull();
		expect(
			readFlyer({ ...presence('a', { p: [1, 2, 3], v: [0, 0, 0] }), status: 'away' })
		).toBeNull();
	});
});

describe('listFlying', () => {
	it('lists who is flying, keeping only what reads', async () => {
		fake.list.mockResolvedValue({
			total: 2,
			presences: [presence('aina', { p: [1, 2, 3], v: [0, 0, 0] }), presence('bad', { p: 'x' })]
		});
		const flying = await listFlying();
		expect(flying.map((f) => f.userId)).toEqual(['aina']);
		expect(fake.list).toHaveBeenCalledWith({
			queries: [Query.equal('status', [FLYING]), Query.limit(FLYING_READ)]
		});
	});

	it('words a failure as a DataError', async () => {
		fake.list.mockRejectedValue(new TypeError('Failed to fetch'));
		await expect(listFlying()).rejects.toMatchObject({ code: 'offline' });
	});
});

describe('watchFlying', () => {
	type Handler = (event: { events: string[]; payload: unknown }) => void;

	it('hands on moves and landings, and stops', async () => {
		const unsubscribe = vi.fn(() => Promise.resolve());
		fake.subscribe.mockResolvedValue({ unsubscribe });
		const moved: string[] = [];
		const gone: string[] = [];
		const stop = watchFlying(
			(f) => moved.push(f.userId),
			(id) => gone.push(id)
		);
		const [channels, handler] = fake.subscribe.mock.calls[0] as [unknown[], Handler];
		expect(channels.map(String)).toEqual([String(Channel.presences())]);
		handler({
			events: ['presences.aina.upsert'],
			payload: presence('aina', { p: [1, 2, 3], v: [0, 0, 0] })
		});
		handler({
			events: ['presences.bo.update'],
			payload: presence('bo', { p: [1, 2, 3], v: [0, 0, 0] })
		});
		handler({ events: ['presences.bad.upsert'], payload: presence('bad', { p: 'x' }) });
		handler({ events: ['presences.cy.delete'], payload: presence('cy', null) });
		expect(moved).toEqual(['aina', 'bo']);
		expect(gone).toEqual(['bad', 'cy']);
		stop();
		handler({
			events: ['presences.aina.upsert'],
			payload: presence('aina', { p: [1, 2, 3], v: [0, 0, 0] })
		});
		expect(moved).toHaveLength(2);
		await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
	});
});

describe('land', () => {
	it('removes your presence; one already gone is fine', async () => {
		fake.remove.mockRejectedValueOnce(new AppwriteException('gone', 404, 'presence_not_found'));
		await expect(land('rin')).resolves.toBeUndefined();
		expect(fake.remove).toHaveBeenCalledWith({ presenceId: 'rin' });
	});
});
