import { describe, expect, it, vi } from 'vitest';
import { DataError } from '#lib/data/errors.ts';
import type { WatchRow } from '#lib/data/types.ts';
import { WATCHES_MAX } from '#lib/limits.ts';
import { Watching, type WatchingDeps } from './watching.svelte.ts';

const row = (id: string, place: string) => ({ $id: id, place }) as WatchRow;

function deps(over: Partial<WatchingDeps> = {}): WatchingDeps {
	return {
		listWatches: vi.fn(() => Promise.resolve([row('w1', 'star:91262')])),
		watchPlace: vi.fn((place: string) => Promise.resolve(row('w-new', place))),
		unwatch: vi.fn(() => Promise.resolve()),
		...over
	};
}

const setup = (over: Partial<WatchingDeps> = {}) => {
	const d = deps(over);
	const say = vi.fn();
	const askSignIn = vi.fn();
	let me: string | null = 'rin';
	const watching = new Watching({ deps: d, me: () => me, say, askSignIn });
	return { watching, d, say, askSignIn, signOut: () => (me = null) };
};

describe('Watching', () => {
	it('knows the places you watch once loaded', async () => {
		const { watching } = setup();
		expect(watching.has('star:91262')).toBe(false);
		await watching.load();
		expect(watching.has('star:91262')).toBe(true);
		expect(watching.places).toEqual(['star:91262']);
	});

	it('watches a place at once and keeps it when Appwrite agrees', async () => {
		const { watching, d } = setup();
		await watching.load();
		const done = watching.toggle('star:97649');
		expect(watching.has('star:97649')).toBe(true);
		await done;
		expect(d.watchPlace).toHaveBeenCalledWith('star:97649', 'rin');
		expect(watching.has('star:97649')).toBe(true);
	});

	it('stops watching a place by its row', async () => {
		const { watching, d } = setup();
		await watching.load();
		await watching.toggle('star:91262');
		expect(d.unwatch).toHaveBeenCalledWith('w1');
		expect(watching.has('star:91262')).toBe(false);
	});

	it('puts it back and says so when the change is refused', async () => {
		const { watching, say } = setup({
			watchPlace: vi.fn(() => Promise.reject(new DataError('offline')))
		});
		await watching.load();
		await watching.toggle('star:97649');
		expect(watching.has('star:97649')).toBe(false);
		expect(say).toHaveBeenCalledWith('You are offline. Check your connection and try again.');
	});

	it('ignores a second tap on the same place while the first is on its way', async () => {
		let finish: (r: WatchRow) => void = () => undefined;
		const { watching, d } = setup({
			watchPlace: vi.fn(() => new Promise<WatchRow>((resolve) => (finish = resolve)))
		});
		await watching.load();
		const first = watching.toggle('star:97649');
		await watching.toggle('star:97649');
		expect(watching.busy('star:97649')).toBe(true);
		finish(row('w2', 'star:97649'));
		await first;
		expect(d.watchPlace).toHaveBeenCalledTimes(1);
		expect(d.unwatch).not.toHaveBeenCalled();
		expect(watching.has('star:97649')).toBe(true);
	});

	it('asks a guest to sign in instead', async () => {
		const { watching, d, askSignIn, signOut } = setup();
		signOut();
		await watching.toggle('star:97649');
		expect(askSignIn).toHaveBeenCalled();
		expect(d.watchPlace).not.toHaveBeenCalled();
	});

	it('forgets everything on sign-out', async () => {
		const { watching } = setup();
		await watching.load();
		watching.clear();
		expect(watching.places).toEqual([]);
	});

	it('a load that fails leaves nothing watched and says nothing', async () => {
		const { watching, say } = setup({
			listWatches: vi.fn(() => Promise.reject(new DataError('offline')))
		});
		await watching.load();
		expect(watching.places).toEqual([]);
		expect(say).not.toHaveBeenCalled();
	});

	it('watches at most WATCHES_MAX places, and says so without asking Appwrite', async () => {
		const many = Array.from({ length: WATCHES_MAX }, (_, i) => row(`w${i}`, `star:${i}`));
		const { watching, d, say } = setup({ listWatches: vi.fn(() => Promise.resolve(many)) });
		await watching.load();
		await watching.toggle('star:91262');
		expect(watching.has('star:91262')).toBe(false);
		expect(d.watchPlace).not.toHaveBeenCalled();
		expect(say).toHaveBeenCalledWith(
			'You watch as many places as you can. Stop watching one first.'
		);
		await watching.toggle('star:0');
		expect(d.unwatch).toHaveBeenCalledWith('w0');
	});

	it('forgets a place stopped elsewhere (Watched places) without asking Appwrite', async () => {
		const { watching, d } = setup();
		await watching.load();
		watching.forget('star:91262');
		expect(watching.has('star:91262')).toBe(false);
		expect(d.unwatch).not.toHaveBeenCalled();
	});
});
