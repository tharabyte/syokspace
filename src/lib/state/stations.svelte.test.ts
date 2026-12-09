import { describe, expect, it, vi } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import type { ProfileRow, StationMemberRow, StationRow } from '#lib/data/types.ts';
import type { NewStation, StationChange } from '#lib/data/stations.ts';
import { Stations, type StationsDeps } from './stations.svelte.ts';

const NOW = Date.parse('2026-12-06T12:00:00.000Z');
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

const station = (id: string, name: string, founderId: string, visibility = 'private') =>
	({
		$id: id,
		$createdAt: at(600),
		name,
		place: 'star:91262',
		model: 'rotor-nexus',
		hue: 270,
		visibility,
		founderId
	}) as StationRow;
const member = (stationId: string, userId: string, role: string, minutesAgo = 60) =>
	({
		$id: `m-${stationId}-${userId}`,
		$createdAt: at(minutesAgo),
		stationId,
		userId,
		role,
		joinedAt: role === 'invited' ? null : at(minutesAgo)
	}) as StationMemberRow;
const profile = (id: string, name: string) =>
	({ $id: id, name, handle: id, hue: 200 }) as ProfileRow;

const roof = station('roof', 'Rooftop watchers', 'siti');
/** Your rows as the server holds them after you answer Rooftop watchers. */
const answered = (role: string | null) =>
	vi
		.fn()
		.mockResolvedValueOnce([
			member('roof', 'rin', 'invited', 10),
			member('night', 'rin', 'founder', 600)
		])
		.mockResolvedValue([
			...(role ? [member('roof', 'rin', role, 0)] : []),
			member('night', 'rin', 'founder', 600)
		]);
const night = station('night', 'Night shift', 'rin');
const haze = station('haze', 'Haze watch', 'mei', 'public');

function deps(over: Partial<StationsDeps> = {}): StationsDeps {
	return {
		listVisibleStations: vi.fn(() => Promise.resolve([roof, night, haze])),
		myMemberships: vi.fn(() =>
			Promise.resolve([
				member('roof', 'rin', 'invited', 10),
				member('night', 'rin', 'founder', 600),
				member('haze', 'rin', 'member', 300)
			])
		),
		listMembers: vi.fn((id: string) =>
			Promise.resolve(
				id === 'night'
					? [member('night', 'rin', 'founder'), member('night', 'mei', 'member')]
					: [
							member('haze', 'mei', 'founder'),
							member('haze', 'rin', 'member'),
							member('haze', 'kairi', 'invited')
						]
			)
		),
		getProfiles: vi.fn((ids: readonly string[]) =>
			Promise.resolve(
				new Map(
					ids
						.filter((id) => ['siti', 'mei', 'kairi'].includes(id))
						.map((id) => [id, profile(id, id[0].toUpperCase() + id.slice(1))])
				)
			)
		),
		newStationId: vi.fn(() => 'new1'),
		foundStation: vi.fn((input: NewStation) =>
			Promise.resolve({
				station: { ...station(input.stationId, input.name, 'rin'), place: input.place },
				member: member(input.stationId, 'rin', 'founder', 0)
			})
		),
		acceptInvite: vi.fn((id: string) => Promise.resolve(member(id, 'rin', 'member', 0))),
		declineInvite: vi.fn(() => Promise.resolve()),
		leaveStation: vi.fn(() => Promise.resolve()),
		watchStations: vi.fn(() => () => undefined),
		...over
	};
}

function setup(over: Partial<StationsDeps> = {}, me: string | null = 'rin') {
	const d = deps(over);
	const showStations = vi.fn();
	const say = vi.fn();
	const askSignIn = vi.fn();
	const handedYou = vi.fn();
	let who = me;
	const stations = new Stations({
		deps: d,
		me: () => who,
		sky: () => ({ showStations }),
		say,
		askSignIn,
		handedYou,
		now: () => NOW
	});
	return { stations, d, showStations, say, askSignIn, handedYou, signOut: () => (who = null) };
}

describe('Stations', () => {
	it('puts every station you may see in the sky, beside its place', async () => {
		const { stations, showStations } = setup();
		await stations.load();
		expect(showStations).toHaveBeenLastCalledWith([
			{
				id: 'roof',
				name: 'Rooftop watchers',
				beside: 'star:91262',
				model: 'rotor-nexus',
				hue: 270
			},
			{ id: 'night', name: 'Night shift', beside: 'star:91262', model: 'rotor-nexus', hue: 270 },
			{ id: 'haze', name: 'Haze watch', beside: 'star:91262', model: 'rotor-nexus', hue: 270 }
		]);
	});

	it('reads no memberships for a guest', async () => {
		const { stations, d } = setup({}, null);
		await stations.load();
		expect(d.myMemberships).not.toHaveBeenCalled();
		expect(stations.invitations).toEqual([]);
		expect(stations.yours).toEqual([]);
	});

	it('knows your invitations, with who invited you, and the stations you are in', async () => {
		const { stations } = setup();
		await stations.load();
		expect(stations.invitations.map((i) => [i.station.name, i.from])).toEqual([
			['Rooftop watchers', 'Siti']
		]);
		expect(stations.yours.map((s) => [s.station.name, s.role])).toEqual([
			['Night shift', 'founder'],
			['Haze watch', 'member']
		]);
		expect(stations.roleAt('roof')).toBe('invited');
		expect(stations.roleAt('night')).toBe('founder');
		expect(stations.roleAt('other')).toBeNull();
		expect(stations.founded).toBe(1);
	});

	it('shows a few faces of the people in a station you are invited to, never the invited', async () => {
		const { stations } = setup({
			listMembers: vi.fn(() =>
				Promise.resolve([
					member('roof', 'siti', 'founder'),
					member('roof', 'mei', 'member'),
					member('roof', 'rin', 'invited'),
					member('roof', 'kairi', 'invited')
				])
			)
		});
		await stations.load();
		// Siti invited you: her name says so, so her face is not shown again
		expect(stations.facesOf('roof')).toEqual([{ name: 'Mei', hue: 200 }]);
		expect(stations.facesOf('night')).toEqual([]);
	});

	it('shows no faces when its people could not be read', async () => {
		const { stations } = setup({
			listMembers: vi.fn(() => Promise.reject(new DataError('not-allowed')))
		});
		await stations.load();
		expect(stations.facesOf('roof')).toEqual([]);
		expect(stations.error).toBeNull();
	});

	it('words an invitation as an update', async () => {
		const { stations } = setup();
		await stations.load();
		expect(stations.updates((key) => (key === 'star:91262' ? 'Vega' : null))).toEqual([
			{
				id: 'invite:roof',
				kind: 'invite',
				title: 'Siti invited you',
				sub: 'Rooftop watchers, beside Vega',
				end: '10m',
				at: at(10)
			}
		]);
	});

	it('accepts an invitation and reads the stations again', async () => {
		const { stations, d } = setup({ myMemberships: answered('member') });
		await stations.load();
		expect(await stations.accept('roof')).toBe(true);
		expect(d.acceptInvite).toHaveBeenCalledWith('roof');
		expect(stations.roleAt('roof')).toBe('member');
		expect(d.myMemberships).toHaveBeenCalledTimes(2);
	});

	it('declines an invitation: it goes', async () => {
		const { stations, d } = setup({ myMemberships: answered(null) });
		await stations.load();
		await stations.decline('roof');
		expect(d.declineInvite).toHaveBeenCalledWith('roof');
		expect(stations.invitations).toEqual([]);
	});

	it('says why an answer was refused, and keeps the invitation', async () => {
		const { stations, say } = setup({
			acceptInvite: vi.fn(() => Promise.reject(new DataError('too-many')))
		});
		await stations.load();
		expect(await stations.accept('roof')).toBe(false);
		expect(say).toHaveBeenCalledWith('This station is full. Nobody more can be invited.');
		expect(stations.roleAt('roof')).toBe('invited');
	});

	it('founds a station beside a star under one id, and puts it in the sky', async () => {
		const { stations, d, showStations } = setup();
		await stations.load();
		const draft = stations.newFound({ key: 'star:97649', name: 'Altair' });
		expect(draft.visibility).toBe('private');
		draft.name = '  Balcony   club ';
		draft.model = 'station-a12';
		const made = await stations.found(draft);
		expect(d.foundStation).toHaveBeenCalledWith({
			stationId: 'new1',
			name: 'Balcony club',
			place: 'star:97649',
			model: 'station-a12',
			visibility: 'private'
		});
		expect(made?.$id).toBe('new1');
		expect(stations.roleAt('new1')).toBe('founder');
		const marks = showStations.mock.lastCall![0] as { id: string }[];
		expect(marks.map((m) => m.id)).toContain('new1');
	});

	it('refuses an empty name before it asks', async () => {
		const { stations, d } = setup();
		await stations.load();
		const draft = stations.newFound({ key: 'star:97649', name: 'Altair' });
		expect(await stations.found(draft)).toBeNull();
		expect(draft.error).toBe('Your station needs a name. Write one first.');
		expect(d.foundStation).not.toHaveBeenCalled();
	});

	it('refuses past the stations one person can found, in words', async () => {
		const { stations, d } = setup({
			myMemberships: vi.fn(() =>
				Promise.resolve(['a', 'b', 'c'].map((id) => member(id, 'rin', 'founder')))
			)
		});
		await stations.load();
		const draft = stations.newFound({ key: 'star:97649', name: 'Altair' });
		draft.name = 'Fourth';
		expect(await stations.found(draft)).toBeNull();
		expect(draft.error).toBe('You keep 3 stations, the most anyone can.');
		expect(d.foundStation).not.toHaveBeenCalled();
	});

	it('keeps the id to try again when it cannot tell if the station was founded', async () => {
		const foundStation = vi
			.fn<StationsDeps['foundStation']>()
			.mockRejectedValueOnce(new DataError('offline'))
			.mockImplementation((input) =>
				Promise.resolve({
					station: station(input.stationId, input.name, 'rin'),
					member: member(input.stationId, 'rin', 'founder')
				})
			);
		const { stations, d } = setup({ foundStation });
		await stations.load();
		const draft = stations.newFound({ key: 'star:97649', name: 'Altair' });
		draft.name = 'Balcony club';
		expect(await stations.found(draft)).toBeNull();
		expect(draft.error).toBe(
			'We could not tell if your station was founded. Try again; it will not be founded twice.'
		);
		await stations.found(draft);
		expect(foundStation.mock.calls.map((c) => c[0].stationId)).toEqual(['new1', 'new1']);
		expect(d.newStationId).toHaveBeenCalledOnce();
	});

	it('leaves a station and reads the stations again', async () => {
		const { stations, d } = setup();
		await stations.load();
		expect(await stations.leave('haze')).toBe(true);
		expect(d.leaveStation).toHaveBeenCalledWith('haze');
		expect(d.myMemberships).toHaveBeenCalledTimes(2);
	});

	it('knows the people you share a station with, and where', async () => {
		const { stations } = setup();
		await stations.load();
		await stations.loadFellows();
		expect(stations.sharedWith('mei')).toEqual(['night', 'haze']);
		expect(stations.sharedWith('kairi')).toEqual([]);
		expect(stations.sharedWith('rin')).toEqual([]);
	});

	it('reads again a moment after a station or a member changes', async () => {
		vi.useFakeTimers();
		let heard: ((c: StationChange) => void) | undefined;
		const { stations, d } = setup({
			watchStations: vi.fn((on: (c: StationChange) => void) => {
				heard = on;
				return () => undefined;
			})
		});
		stations.start();
		await vi.runAllTimersAsync();
		heard?.({
			kind: 'member',
			event: 'create',
			row: member('x', 'rin', 'invited')
		});
		await vi.runAllTimersAsync();
		expect(d.listVisibleStations).toHaveBeenCalled();
		vi.useRealTimers();
	});

	it('forgets your memberships on sign-out, and shows a guest only what a guest sees', async () => {
		const { stations, signOut, d } = setup();
		await stations.load();
		signOut();
		await stations.clear();
		expect(stations.memberships).toBeNull();
		expect(stations.fellows).toBeNull();
		expect(d.listVisibleStations).toHaveBeenCalledTimes(2);
	});

	describe('only the newest answer counts', () => {
		/** A promise to settle by hand. */
		function later<T>() {
			let settle!: (value: T) => void;
			const promise = new Promise<T>((r) => (settle = r));
			return { promise, settle };
		}

		it('a guest read answering late does not undo the read made once signed in', async () => {
			const guest = later<StationRow[]>();
			const d = deps({
				listVisibleStations: vi
					.fn<StationsDeps['listVisibleStations']>()
					.mockReturnValueOnce(guest.promise)
					.mockResolvedValue([roof, night, haze])
			});
			let who: string | null = null;
			const stations = new Stations({
				deps: d,
				me: () => who,
				sky: () => undefined,
				say: vi.fn(),
				askSignIn: vi.fn(),
				now: () => NOW
			});
			const first = stations.load();
			who = 'rin';
			await stations.load();
			expect(stations.roleAt('night')).toBe('founder');
			guest.settle([haze]);
			await first;
			expect(stations.roleAt('night')).toBe('founder');
			expect(stations.visible).toHaveLength(3);
		});

		it('a read started before an answer does not undo it', async () => {
			const stale = later<StationMemberRow[]>();
			const myMemberships = vi
				.fn<StationsDeps['myMemberships']>()
				.mockResolvedValueOnce([member('roof', 'rin', 'invited', 10)])
				.mockReturnValueOnce(stale.promise)
				.mockResolvedValue([member('roof', 'rin', 'member', 0)]);
			const { stations } = setup({ myMemberships });
			await stations.load();
			const live = stations.load();
			await stations.accept('roof');
			stale.settle([member('roof', 'rin', 'invited', 10)]);
			await live;
			expect(stations.roleAt('roof')).toBe('member');
		});

		it('a station founded as you sign out is not kept for the next person', async () => {
			const made = later<{ station: StationRow; member: StationMemberRow }>();
			const { stations, signOut } = setup({ foundStation: vi.fn(() => made.promise) });
			await stations.load();
			const draft = stations.newFound({ key: 'star:97649', name: 'Altair' });
			draft.name = 'Balcony club';
			const founding = stations.found(draft);
			await Promise.resolve();
			signOut();
			await stations.clear();
			made.settle({
				station: station('new1', 'Balcony club', 'rin'),
				member: member('new1', 'rin', 'founder', 0)
			});
			expect(await founding).toBeNull();
			expect(stations.memberships).toBeNull();
			expect(stations.station('new1')).toBeNull();
		});

		it('an answer landing after sign-out writes nothing', async () => {
			const accepted = later<StationMemberRow>();
			const { stations, signOut } = setup({ acceptInvite: vi.fn(() => accepted.promise) });
			await stations.load();
			const answering = stations.accept('roof');
			await Promise.resolve();
			signOut();
			await stations.clear();
			accepted.settle(member('roof', 'rin', 'member', 0));
			expect(await answering).toBe(false);
			expect(stations.memberships).toBeNull();
		});
	});
});

describe('a station handed to you (6.9)', () => {
	const before = [member('haze', 'rin', 'member', 300), member('night', 'rin', 'founder', 600)];
	const after = [member('haze', 'rin', 'founder', 300), member('night', 'rin', 'founder', 600)];

	it('says so once, naming who kept it before, and lists it in Updates', async () => {
		const visible = vi
			.fn()
			.mockResolvedValueOnce([night, haze])
			.mockResolvedValue([night, { ...haze, founderId: 'rin' }]);
		const myMemberships = vi.fn().mockResolvedValueOnce(before).mockResolvedValue(after);
		const { stations, handedYou } = setup({ listVisibleStations: visible, myMemberships });
		await stations.load();
		expect(handedYou).not.toHaveBeenCalled();
		await stations.load();
		expect(handedYou).toHaveBeenCalledOnce();
		expect(handedYou).toHaveBeenCalledWith({ ...haze, founderId: 'rin' }, 'Mei');
		await stations.load();
		expect(handedYou).toHaveBeenCalledOnce();
		expect(stations.updates((key) => (key === 'star:91262' ? 'Vega' : null))).toContainEqual({
			id: 'station:haze',
			kind: 'station',
			title: 'Mei handed you Haze watch. You keep it now.',
			sub: 'Station beside Vega',
			end: 'just now',
			at: new Date(NOW).toISOString()
		});
	});

	it('is not said for a station you found, nor on the first read', async () => {
		const myMemberships = vi.fn().mockResolvedValue(after);
		const { stations, handedYou } = setup({
			listVisibleStations: vi.fn(() => Promise.resolve([night, { ...haze, founderId: 'rin' }])),
			myMemberships
		});
		await stations.load();
		await stations.load();
		expect(handedYou).not.toHaveBeenCalled();
		expect(stations.updates(() => null).some((u) => u.kind === 'station')).toBe(false);
	});
});

describe('stations you keep, before deleting your account (9.5)', () => {
	it('splits them into those others are in (hand over first) and those only you are in (close)', async () => {
		const alone = station('diary', 'Sky diary', 'rin');
		const { stations } = setup({
			listVisibleStations: vi.fn(() => Promise.resolve([night, haze, alone])),
			myMemberships: vi.fn(() =>
				Promise.resolve([
					member('night', 'rin', 'founder', 600),
					member('haze', 'rin', 'member', 300),
					member('diary', 'rin', 'founder', 100)
				])
			),
			listMembers: vi.fn((id: string) =>
				Promise.resolve(
					id === 'night'
						? [member('night', 'rin', 'founder'), member('night', 'mei', 'member')]
						: id === 'diary'
							? [member('diary', 'rin', 'founder'), member('diary', 'kairi', 'invited')]
							: [member('haze', 'mei', 'founder'), member('haze', 'rin', 'member')]
				)
			)
		});
		await stations.load();
		expect(stations.kept).toBeNull();
		await stations.loadFellows();
		expect(stations.kept).toEqual({ handOver: [night], closes: [alone] });
	});
});
