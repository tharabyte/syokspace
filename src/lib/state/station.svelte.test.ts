import { describe, expect, it, vi } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import type { ProfileRow, StationMemberRow, StationRow } from '#lib/data/types.ts';
import { StationView, type StationViewDeps } from './station.svelte.ts';

const roof = {
	$id: 'roof',
	name: 'Rooftop watchers',
	place: 'star:91262',
	model: 'rotor-nexus',
	hue: 270,
	visibility: 'private',
	founderId: 'rin'
} as StationRow;
const member = (userId: string, role: string, minutesAgo = 60) =>
	({
		$id: `m-${userId}`,
		$createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
		stationId: 'roof',
		userId,
		role,
		joinedAt: null
	}) as StationMemberRow;
const profile = (id: string, name: string, hue = 200) =>
	({ $id: id, name, handle: id, hue }) as ProfileRow;
const PEOPLE = [
	profile('rin', 'Rin', 40),
	profile('siti', 'Siti'),
	profile('mei', 'Mei'),
	profile('kairi', 'Kairi')
];

function deps(over: Partial<StationViewDeps> = {}): StationViewDeps {
	return {
		listMembers: vi.fn(() =>
			Promise.resolve([
				member('rin', 'founder', 600),
				member('siti', 'member', 300),
				member('kairi', 'invited', 10)
			])
		),
		getProfiles: vi.fn((ids: readonly string[]) =>
			Promise.resolve(new Map(PEOPLE.filter((p) => ids.includes(p.$id)).map((p) => [p.$id, p])))
		),
		searchProfiles: vi.fn(() => Promise.resolve([profile('siti', 'Siti'), profile('mei', 'Mei')])),
		inviteToStation: vi.fn(({ userId }: { userId: string }) =>
			Promise.resolve(member(userId, 'invited', 0))
		),
		handOver: vi.fn((_id: string, userId: string) =>
			Promise.resolve({ ...roof, founderId: userId })
		),
		...over
	};
}

function setup(over: Partial<StationViewDeps> = {}, me = 'rin') {
	const d = deps(over);
	const say = vi.fn();
	const changed = vi.fn();
	const view = new StationView('roof', {
		deps: d,
		me: () => me,
		station: () => roof,
		roleAt: () => null,
		say,
		changed
	});
	return { view, d, say, changed };
}

describe('StationView', () => {
	it('reads its people: the founder keeps it, and only the founder sees who is invited', async () => {
		const { view } = setup();
		await view.load();
		expect(view.role).toBe('founder');
		expect(view.people.map((p) => [p.name, p.role])).toEqual([
			['Rin', 'founder'],
			['Siti', 'member'],
			['Kairi', 'invited']
		]);
		expect(view.faces.map((f) => f.name)).toEqual(['Rin', 'Siti']);
	});

	it('hides invited people from a member', async () => {
		const { view } = setup({}, 'siti');
		await view.load();
		expect(view.role).toBe('member');
		expect(view.people.map((p) => p.name)).toEqual(['Rin', 'Siti']);
	});

	it('knows your role from the stations you are in when its rows are not yours to read', async () => {
		const d = deps({ listMembers: vi.fn(() => Promise.resolve([])) });
		const view = new StationView('roof', {
			deps: d,
			me: () => 'aina',
			station: () => roof,
			roleAt: () => 'invited',
			say: vi.fn()
		});
		await view.load();
		expect(view.role).toBe('invited');
	});

	it('finds people to invite, leaving out those already in', async () => {
		vi.useFakeTimers();
		const { view, d } = setup();
		await view.load();
		view.query = '@s';
		await vi.runAllTimersAsync();
		expect(d.searchProfiles).toHaveBeenCalledWith('@s', 5 + 3);
		expect(view.found.map((p) => p.name)).toEqual(['Mei']);
		vi.useRealTimers();
	});

	it('invites someone: they show as invited at once', async () => {
		const { view, d, say } = setup();
		await view.load();
		await view.invite(profile('mei', 'Mei'));
		expect(d.inviteToStation).toHaveBeenCalledWith({ stationId: 'roof', userId: 'mei' });
		expect(view.people.find((p) => p.name === 'Mei')?.role).toBe('invited');
		expect(say).toHaveBeenCalledWith('Mei is invited.');
	});

	it('invites someone even when the answer holds no row', async () => {
		const { view, say } = setup({
			inviteToStation: vi.fn(() => Promise.resolve(null as unknown as StationMemberRow))
		});
		await view.load();
		await view.invite(profile('mei', 'Mei'));
		expect(view.inviteError).toBeNull();
		expect(view.people.find((p) => p.name === 'Mei')?.role).toBe('invited');
		expect(say).toHaveBeenCalledWith('Mei is invited.');
	});

	it('says why an invitation was refused', async () => {
		const { view } = setup({
			inviteToStation: vi.fn(() => Promise.reject(new DataError('already-in')))
		});
		await view.load();
		await view.invite(profile('mei', 'Mei'));
		expect(view.inviteError).toBe('They are in this station already, or invited.');
	});

	it('says when its people did not load', async () => {
		const { view } = setup({ listMembers: vi.fn(() => Promise.reject(new DataError('offline'))) });
		await view.load();
		expect(view.error).toBe('You are offline. Check your connection and try again.');
	});
});

describe('handing a station over (6.5 to 6.8)', () => {
	const members = () =>
		Promise.resolve([
			member('rin', 'founder', 600),
			member('siti', 'member', 300),
			member('mei', 'member', 200),
			member('kairi', 'invited', 10)
		]);

	it('is for its keeper, only once another member is in it', async () => {
		const alone = setup({
			listMembers: vi.fn(() =>
				Promise.resolve([member('rin', 'founder', 600), member('kairi', 'invited', 10)])
			)
		});
		await alone.view.load();
		expect(alone.view.canHandOver).toBe(false);
		const { view } = setup({ listMembers: vi.fn(members) });
		await view.load();
		expect(view.canHandOver).toBe(true);
		const member_ = setup({ listMembers: vi.fn(members) }, 'siti');
		await member_.view.load();
		expect(member_.view.canHandOver).toBe(false);
	});

	it('picks among members only, never you or someone invited, searched by name or handle', async () => {
		const { view } = setup({ listMembers: vi.fn(members) });
		await view.load();
		view.startHandOver();
		const handing = view.handing!;
		expect(view.candidates.map((p) => p.name)).toEqual(['Siti', 'Mei']);
		handing.query = '@me';
		expect(view.candidates.map((p) => p.name)).toEqual(['Mei']);
		handing.query = 'kai';
		expect(view.candidates).toEqual([]);
		view.stopHandOver();
		expect(view.handing).toBeNull();
	});

	it('asks first, then hands it over: you stay a member and it says who keeps it now', async () => {
		const { view, d, say, changed } = setup({ listMembers: vi.fn(members) });
		await view.load();
		view.startHandOver();
		const siti = view.candidates[0];
		view.pick(siti);
		expect(view.handing?.picked?.name).toBe('Siti');
		await view.confirmHandOver();
		expect(d.handOver).toHaveBeenCalledWith('roof', 'siti');
		expect(view.handing).toBeNull();
		expect(say).toHaveBeenCalledWith('Siti keeps Rooftop watchers now.');
		expect(changed).toHaveBeenCalledOnce();
		expect(d.listMembers).toHaveBeenCalledTimes(2);
	});

	it('is refused for someone who keeps the most stations already, and picks again', async () => {
		const { view, changed } = setup({
			listMembers: vi.fn(members),
			handOver: vi.fn(() => Promise.reject(new DataError('over-limit')))
		});
		await view.load();
		view.startHandOver();
		view.pick(view.candidates[1]);
		await view.confirmHandOver();
		expect(view.handing?.picked).toBeNull();
		expect(view.handing?.refused?.name).toBe('Mei');
		expect(changed).not.toHaveBeenCalled();
		view.pickAgain();
		expect(view.handing?.refused).toBeNull();
		expect(view.handing).not.toBeNull();
	});

	it('says why in the asking when it was refused otherwise', async () => {
		const { view } = setup({
			listMembers: vi.fn(members),
			handOver: vi.fn(() =>
				Promise.reject(new DataError('invalid', { problems: { userId: 'not-member' } }))
			)
		});
		await view.load();
		view.startHandOver();
		view.pick(view.candidates[0]);
		await view.confirmHandOver();
		expect(view.handing?.picked?.name).toBe('Siti');
		expect(view.handing?.error).toBe('That person is not a member any more. Pick someone else.');
		expect(view.handing?.busy).toBe(false);
	});
});
