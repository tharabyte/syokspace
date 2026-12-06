import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProfileRow } from '#lib/data/types.ts';
import type { PlaceInfo } from '#lib/engine/api.ts';
import {
	PEOPLE_WAIT_MS,
	RESULTS_MAX,
	SearchSession,
	type FindDeps,
	type FindSky
} from './find.svelte.ts';

const PLACES: PlaceInfo[] = [
	{
		key: 'gal:m31',
		name: 'Andromeda Galaxy',
		kind: 'galaxy',
		constellation: null,
		lyFromSun: 2.5e6
	},
	{ key: 'star:80763', name: 'Antares', kind: 'star', constellation: 'Scorpius', lyFromSun: 550 }
];

const person = (id: string, name: string, handle: string, hue = 20): ProfileRow =>
	({ $id: id, $createdAt: '2026-11-02T00:00:00.000Z', name, handle, hue }) as ProfileRow;

function fakeSky(over: Partial<FindSky> = {}) {
	return {
		findPlaces: vi.fn((q: string, limit: number = 8) =>
			PLACES.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, limit)
		),
		distanceTo: vi.fn((key: string) => (key === 'star:80763' ? 550 : 2.5e6)),
		...over
	};
}

function fakeDeps(over: Partial<FindDeps> = {}) {
	return {
		searchProfiles: vi.fn((q: string) =>
			Promise.resolve(q.startsWith('an') ? [person('anan', 'Anan', 'anan')] : [])
		),
		countNotesAt: vi.fn((keys: string[]) =>
			Promise.resolve(new Map(keys.map((k) => [k, k === 'gal:m31' ? 31 : 0])))
		),
		...over
	} satisfies FindDeps;
}

describe('SearchSession', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('finds places at once, as many as RESULTS_MAX, and opens', () => {
		const sky = fakeSky();
		const search = new SearchSession({ sky: () => sky, deps: fakeDeps() });
		search.query = 'an';
		expect(sky.findPlaces).toHaveBeenCalledWith('an', RESULTS_MAX);
		expect(search.places.map((p) => p.name)).toEqual(['Andromeda Galaxy', 'Antares']);
		expect(search.open).toBe(true);
		expect(search.active).toBe(0);
	});

	it('looks for people only once the typing has paused', async () => {
		const deps = fakeDeps();
		const search = new SearchSession({ sky: () => fakeSky(), deps });
		search.query = 'a';
		search.query = 'an';
		expect(deps.searchProfiles).not.toHaveBeenCalled();
		expect(search.searching).toBe(true);
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(deps.searchProfiles).toHaveBeenCalledTimes(1);
		expect(deps.searchProfiles).toHaveBeenCalledWith('an', RESULTS_MAX);
		expect(search.people.map((p) => p.name)).toEqual(['Anan']);
		expect(search.searching).toBe(false);
	});

	it('looks for people by handle without the @, and for no places then', async () => {
		const deps = fakeDeps();
		const sky = fakeSky();
		const search = new SearchSession({ sky: () => sky, deps });
		search.query = '@an';
		expect(search.places).toEqual([]);
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(deps.searchProfiles).toHaveBeenCalledWith('an', RESULTS_MAX);
	});

	it('keeps people found for older words out', async () => {
		let answer: (rows: ProfileRow[]) => void = () => {};
		const deps = fakeDeps({
			searchProfiles: vi.fn(
				(q: string) =>
					new Promise<ProfileRow[]>((resolve) => {
						if (q === 'an') answer = resolve;
						else resolve([person('siti', 'Siti', 'siti')]);
					})
			)
		});
		const search = new SearchSession({ sky: () => fakeSky(), deps });
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		search.query = 'si';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		answer([person('anan', 'Anan', 'anan')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(search.people.map((p) => p.name)).toEqual(['Siti']);
	});

	it('words a place by kind and distance from the ship, with its notes when there are any', async () => {
		const search = new SearchSession({ sky: () => fakeSky(), deps: fakeDeps() });
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		const [galaxy, star] = search.places;
		expect(search.placeSub(galaxy)).toBe('Galaxy · 2.5 million ly');
		expect(search.placeSub(star)).toBe('Star in Scorpius · 550 ly');
		expect(search.placeEnd(galaxy)).toBe('31 notes');
		expect(search.placeEnd(star)).toBeUndefined();
	});

	it('leaves the distance out when the sky cannot tell it', () => {
		const search = new SearchSession({
			sky: () => fakeSky({ distanceTo: () => null }),
			deps: fakeDeps()
		});
		expect(search.placeSub(PLACES[1])).toBe('Star in Scorpius');
	});

	it('says nothing is there only once people have been looked for too', async () => {
		const search = new SearchSession({ sky: () => fakeSky(), deps: fakeDeps() });
		search.query = 'zzz';
		expect(search.empty).toBe(false);
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(search.empty).toBe(true);
	});

	it('moves through places then people with the arrow keys, round the ends', async () => {
		const search = new SearchSession({ sky: () => fakeSky(), deps: fakeDeps() });
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(search.items.map((i) => i.id)).toEqual([
			'place:gal:m31',
			'place:star:80763',
			'person:anan'
		]);
		search.move(1);
		search.move(1);
		expect(search.activeItem?.id).toBe('person:anan');
		search.move(1);
		expect(search.activeItem?.id).toBe('place:gal:m31');
		search.move(-1);
		expect(search.activeItem?.id).toBe('person:anan');
	});

	it('gives what is active to pick, and keeps the words until the pick goes through', () => {
		const search = new SearchSession({ sky: () => fakeSky(), deps: fakeDeps() });
		search.query = 'an';
		search.move(1);
		const picked = search.pick();
		expect(picked).toMatchObject({ kind: 'place', place: { name: 'Antares' } });
		expect(search.open).toBe(true);
		expect(search.query).toBe('an');
		search.clear();
		expect(search.open).toBe(false);
		expect(search.query).toBe('');
	});

	it('closes on Escape and opens again on the same words', () => {
		const search = new SearchSession({ sky: () => fakeSky(), deps: fakeDeps() });
		search.query = 'an';
		search.close();
		expect(search.open).toBe(false);
		expect(search.query).toBe('an');
		search.reopen();
		expect(search.open).toBe(true);
	});

	it('is closed for blank words', () => {
		const search = new SearchSession({ sky: () => fakeSky(), deps: fakeDeps() });
		search.query = '   ';
		expect(search.open).toBe(false);
		search.reopen();
		expect(search.open).toBe(false);
	});

	it('shows people found even when the note counts did not load', async () => {
		const search = new SearchSession({
			sky: () => fakeSky(),
			deps: fakeDeps({ countNotesAt: () => Promise.reject(new Error('offline')) })
		});
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(search.people).toHaveLength(1);
		expect(search.placeEnd(search.places[0])).toBeUndefined();
	});

	it('groups the results for the list: places with their line and notes, people with their handle', async () => {
		const search = new SearchSession({ sky: () => fakeSky(), deps: fakeDeps() });
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(search.groups()).toEqual([
			{
				label: 'Places',
				options: [
					{
						id: 'place:gal:m31',
						title: 'Andromeda Galaxy',
						sub: 'Galaxy · 2.5 million ly',
						end: '31 notes',
						icon: 'place'
					},
					{
						id: 'place:star:80763',
						title: 'Antares',
						sub: 'Star in Scorpius · 550 ly',
						end: undefined,
						icon: 'place'
					}
				]
			},
			{
				label: 'People',
				options: [
					{ id: 'person:anan', title: 'Anan', sub: '@anan', person: { name: 'Anan', hue: 20 } }
				]
			}
		]);
	});

	it('looks for nobody once closed, and looks again when opened', async () => {
		const deps = fakeDeps();
		const search = new SearchSession({ sky: () => fakeSky(), deps });
		search.query = 'an';
		search.close();
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(deps.searchProfiles).not.toHaveBeenCalled();
		search.reopen();
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(deps.searchProfiles).toHaveBeenCalledTimes(1);
		expect(search.people).toHaveLength(1);
	});

	it('writes nothing once disposed', async () => {
		let answer: (rows: ProfileRow[]) => void = () => {};
		const deps = fakeDeps({
			searchProfiles: vi.fn(() => new Promise<ProfileRow[]>((resolve) => (answer = resolve)))
		});
		const search = new SearchSession({ sky: () => fakeSky(), deps });
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		search.dispose();
		answer([person('anan', 'Anan', 'anan')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(search.people).toEqual([]);
		expect(search.searching).toBe(true);
	});

	it('ends the search when the data did not load, says so, and tries again next time', async () => {
		const load = vi
			.fn<() => Promise<FindDeps>>()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValue(fakeDeps());
		const search = new SearchSession({ sky: () => fakeSky(), deps: load });
		search.query = 'zz';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(search.searching).toBe(false);
		expect(search.empty).toBe(true);
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(load).toHaveBeenCalledTimes(2);
		expect(search.people).toHaveLength(1);
	});

	it('says nothing for a lone @', async () => {
		const search = new SearchSession({ sky: () => fakeSky(), deps: fakeDeps() });
		search.query = '@';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(search.empty).toBe(false);
		expect(search.items).toEqual([]);
	});

	it('counts the notes afresh for each new search and each time it opens', async () => {
		const deps = fakeDeps();
		const search = new SearchSession({ sky: () => fakeSky(), deps });
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		search.query = 'ant';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		// Antares was counted for these words already
		expect(deps.countNotesAt).toHaveBeenCalledTimes(1);
		search.clear();
		search.query = 'an';
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(deps.countNotesAt).toHaveBeenCalledTimes(2);
		search.close();
		search.reopen();
		await vi.advanceTimersByTimeAsync(PEOPLE_WAIT_MS);
		expect(deps.countNotesAt).toHaveBeenCalledTimes(3);
	});
});
