import { describe, expect, it, vi } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import type { WatchedPlace } from '#lib/data/watches.ts';
import { WatchedList, type WatchedDeps } from './watched.svelte.ts';

const place = (rowId: string, key: string, name: string | null): WatchedPlace => ({
	rowId,
	place: key,
	name,
	since: '2026-12-01T00:00:00.000Z'
});

const VEGA = place('w1', 'star:91262', 'Vega');
const ALTAIR = place('w2', 'star:97649', 'Altair');
const ROOF = place('w3', 'st:roof', 'Rooftop watchers');
const GONE = place('w4', 'st:gone', null);

function setup(over: Partial<WatchedDeps> = {}) {
	const deps: WatchedDeps = {
		listWatchedPlaces: vi.fn(() => Promise.resolve([VEGA, ALTAIR, ROOF, GONE])),
		unwatch: vi.fn(() => Promise.resolve()),
		...over
	};
	const nameOf = vi.fn((key: string) => (key === 'star:91262' ? 'Vega' : null));
	const say = vi.fn();
	const onStopped = vi.fn();
	const list = new WatchedList({ deps, nameOf, say, onStopped });
	return { list, deps, nameOf, say, onStopped };
}

describe('WatchedList', () => {
	it('reads the places you watch with their names, from the sky', async () => {
		const { list, deps, nameOf } = setup();
		expect(list.loading).toBe(true);
		await list.load();
		expect(deps.listWatchedPlaces).toHaveBeenCalledWith(nameOf);
		expect(list.loading).toBe(false);
		expect(list.shown.map((p) => p.place)).toEqual([
			'star:91262',
			'star:97649',
			'st:roof',
			'st:gone'
		]);
	});

	it('searches every place by name, ignoring case and accents', async () => {
		const { list } = setup({
			listWatchedPlaces: vi.fn(() =>
				Promise.resolve([VEGA, ALTAIR, place('w9', 'star:1', 'Alpha Centauri')])
			)
		});
		await list.load();
		list.query = 'ALT';
		expect(list.shown.map((p) => p.name)).toEqual(['Altair']);
		list.query = 'al';
		expect(list.shown.map((p) => p.name)).toEqual(['Altair', 'Alpha Centauri']);
		list.query = 'véga';
		expect(list.shown.map((p) => p.name)).toEqual(['Vega']);
		list.query = '  ';
		expect(list.shown).toHaveLength(3);
	});

	it('says when the places did not load, and reads them again', async () => {
		const { list, deps } = setup({
			listWatchedPlaces: vi.fn(() => Promise.reject(new DataError('offline')))
		});
		await list.load();
		expect(list.error).toBe('You are offline. Check your connection and try again.');
		vi.mocked(deps.listWatchedPlaces).mockResolvedValueOnce([VEGA]);
		await list.load();
		expect(list.error).toBeNull();
		expect(list.shown).toEqual([VEGA]);
	});

	it('stops watching a place at once, and tells the bell', async () => {
		const { list, deps, onStopped } = setup();
		await list.load();
		const done = list.stop('w2');
		expect(list.shown.map((p) => p.rowId)).toEqual(['w1', 'w3', 'w4']);
		await done;
		expect(deps.unwatch).toHaveBeenCalledWith('w2');
		expect(onStopped).toHaveBeenCalledWith('star:97649');
	});

	it('puts it back and says so when stopping is refused', async () => {
		const { list, say, onStopped } = setup({
			unwatch: vi.fn(() => Promise.reject(new DataError('unknown')))
		});
		await list.load();
		await list.stop('w1');
		expect(list.shown.map((p) => p.rowId)).toEqual(['w1', 'w2', 'w3', 'w4']);
		expect(say).toHaveBeenCalledWith('Watching did not change. Try again.');
		expect(onStopped).not.toHaveBeenCalled();
	});
});
