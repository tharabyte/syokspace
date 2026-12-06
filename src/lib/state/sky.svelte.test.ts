import { describe, expect, it, vi } from 'vitest';
import type { Engine, EngineEvents, EngineOptions, PlaceInfo } from '#lib/engine/api.ts';
import { PASSED_MAX, SkySession } from './sky.svelte.ts';

const PLACES: Record<string, PlaceInfo> = {
	'star:91262': {
		key: 'star:91262',
		name: 'Vega',
		kind: 'star',
		constellation: 'Lyra',
		lyFromSun: 25
	},
	'star:97649': {
		key: 'star:97649',
		name: 'Altair',
		kind: 'star',
		constellation: 'Aquila',
		lyFromSun: 16.7
	}
};

type Handlers = { [K in keyof EngineEvents]?: ((e: EngineEvents[K]) => void)[] };

/** A stand-in engine: records commands, lets the test fire events. */
function fakeEngine(startResult: 'ready' | 'failed' = 'ready') {
	const handlers: Handlers = {};
	const emit = <K extends keyof EngineEvents>(event: K, e: EngineEvents[K]) =>
		handlers[event]?.forEach((fn) => fn(e));
	const engine = {
		on: vi.fn(<K extends keyof EngineEvents>(event: K, fn: (e: EngineEvents[K]) => void) => {
			((handlers[event] ??= []) as ((e: EngineEvents[K]) => void)[]).push(fn);
			return () => {
				const list = handlers[event] as unknown[];
				list.splice(list.indexOf(fn), 1);
			};
		}),
		start: vi.fn(() => {
			emit('progress', { step: 3, fraction: 0.5 });
			if (startResult === 'ready') emit('ready', undefined);
			else emit('failed', { message: 'no WebGL' });
			return Promise.resolve();
		}),
		setThrottle: vi.fn(),
		steer: vi.fn(),
		stop: vi.fn(),
		flyTo: vi.fn(),
		flyToSomewhere: vi.fn((candidates?: string[]) => candidates?.[0] ?? 'star:97649'),
		select: vi.fn(),
		placeName: vi.fn(() => null),
		describe: vi.fn((key: string): PlaceInfo | null => PLACES[key] ?? null),
		distanceTo: vi.fn((key: string): number | null => (key in PLACES ? 12.5 : null)),
		findPlaces: vi.fn((query: string): PlaceInfo[] =>
			Object.values(PLACES).filter((p) => query && p.name.toLowerCase().includes(query))
		),
		showLinks: vi.fn(),
		resize: vi.fn(),
		dispose: vi.fn()
	} satisfies Engine;
	return { engine, emit };
}

const options = {} as EngineOptions;

describe('SkySession', () => {
	it('shows progress, then welcomes you when the engine is ready', async () => {
		const { engine } = fakeEngine('ready');
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		expect(sky.step).toBe(3);
		expect(sky.progress).toBe(0.5);
		expect(sky.phase).toBe('welcome');
	});

	it('shows the failed loader, and trying again builds a fresh engine', async () => {
		const first = fakeEngine('failed');
		const second = fakeEngine('ready');
		const load = vi.fn().mockResolvedValueOnce(first.engine).mockResolvedValueOnce(second.engine);
		const sky = new SkySession(options, load);
		await sky.start();
		expect(sky.phase).toBe('failed');
		await sky.start();
		expect(first.engine.dispose).toHaveBeenCalled();
		expect(sky.phase).toBe('welcome');
	});

	it('clamps the throttle to 0..1 before the engine sees it', async () => {
		const { engine } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		sky.setThrottle(1.7);
		expect(engine.setThrottle).toHaveBeenLastCalledWith(1);
		sky.setThrottle(-0.2);
		expect(engine.setThrottle).toHaveBeenLastCalledWith(0);
	});

	it('stop sets the throttle to zero', async () => {
		const { engine } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		sky.setThrottle(0.8);
		sky.stop();
		expect(sky.throttle).toBe(0);
		expect(engine.stop).toHaveBeenCalled();
	});

	it('words where you are and how you fly from engine reports', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		emit('where', {
			near: 'Vega',
			nearKey: 'star:91262',
			lyFromSun: 25,
			region: 'Milky Way',
			regionKey: null
		});
		emit('flight', {
			mode: 'autopilot',
			speedLyPerSec: 3,
			throttle: 1,
			target: { key: 'star:97649', name: 'Altair', lyToGo: 14 }
		});
		expect(sky.where).toEqual({ near: 'Near Vega', sub: '25 ly from the Sun' });
		expect(sky.flight.reading).toBe('14 ly to go');
		expect(sky.autopilot).toBe(true);
	});

	it('stops listening and frees the engine on dispose', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		sky.dispose();
		emit('where', {
			near: 'Vega',
			nearKey: 'star:91262',
			lyFromSun: 25,
			region: 'Milky Way',
			regionKey: null
		});
		expect(engine.dispose).toHaveBeenCalled();
		expect(sky.where.near).toBe('Open space');
	});

	// Fails if the selection is not kept, or tapping empty sky leaves the last place selected.
	it('keeps what was picked in the sky, and clears it on empty sky', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		emit('select', { key: 'star:91262', name: 'Vega' });
		expect(sky.selected).toEqual({ key: 'star:91262', name: 'Vega' });
		emit('select', { key: null, name: null });
		expect(sky.selected).toBeNull();
	});

	// Fails if select() only tells the engine: it does not emit for select() calls, so the
	// screens would never see the selection change.
	it('select() tells the engine and sets the selection itself', async () => {
		const { engine } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		sky.select('star:97649');
		expect(engine.select).toHaveBeenLastCalledWith('star:97649');
		expect(sky.selected).toEqual({ key: 'star:97649', name: 'Altair' });
		sky.select('star:404');
		expect(sky.selected).toBeNull();
		sky.select(null);
		expect(engine.select).toHaveBeenLastCalledWith(null);
		expect(sky.selected).toBeNull();
	});

	// Fails if the screens cannot tell which place you are beside.
	it('knows the key of the place you are beside', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		expect(sky.nearKey).toBeNull();
		emit('where', {
			near: 'Vega',
			nearKey: 'star:91262',
			lyFromSun: 25,
			region: '',
			regionKey: null
		});
		expect(sky.nearKey).toBe('star:91262');
	});

	// Fails if places passed are lost, repeated, out of order or grow without end.
	it('remembers places passed this visit, newest first, once each, at most PASSED_MAX', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		const where = (nearKey: string | null) =>
			emit('where', { near: nearKey, nearKey, lyFromSun: 1, region: '', regionKey: null });
		where('star:1');
		where('star:1');
		where(null);
		emit('arrive', { key: 'gal:0', name: 'Andromeda Galaxy' });
		where('star:2');
		where('star:1');
		expect(sky.passed).toEqual(['star:1', 'star:2', 'gal:0']);
		for (let i = 0; i < PASSED_MAX + 5; i++) emit('arrive', { key: `star:${100 + i}`, name: '' });
		expect(sky.passed).toHaveLength(PASSED_MAX);
		expect(sky.passed[0]).toBe(`star:${100 + PASSED_MAX + 4}`);
		sky.dispose();
		expect(sky.passed).toEqual([]);
	});

	// Fails if the notes screens cannot describe, find, link or fly to places through the session.
	it('passes describe, find, links and fly to through to the engine', async () => {
		const { engine } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		expect(sky.describe('star:91262')?.constellation).toBe('Lyra');
		expect(sky.findPlaces('veg', 3).map((p) => p.name)).toEqual(['Vega']);
		expect(engine.findPlaces).toHaveBeenLastCalledWith('veg', 3);
		const lines = [{ from: 'star:0', to: 'star:91262' }];
		sky.showLinks(lines);
		expect(engine.showLinks).toHaveBeenLastCalledWith(lines);
		sky.flyTo('star:97649');
		expect(engine.flyTo).toHaveBeenLastCalledWith('star:97649');
	});

	// Fails if Find cannot say how far a place is, or "take me somewhere" ignores the list it gives.
	it('passes distances and take me somewhere, with or without places to pick from', async () => {
		const { engine } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		expect(sky.distanceTo('star:91262')).toBe(12.5);
		expect(engine.distanceTo).toHaveBeenLastCalledWith('star:91262');
		expect(sky.distanceTo('star:404')).toBeNull();
		expect(sky.somewhere(['gal:12', 'star:91262'])).toBe('gal:12');
		expect(engine.flyToSomewhere).toHaveBeenLastCalledWith(['gal:12', 'star:91262']);
		expect(sky.somewhere()).toBe('star:97649');
		expect(engine.flyToSomewhere).toHaveBeenLastCalledWith(undefined);
	});

	// Fails if take me somewhere reaches an engine whose sky has not loaded: it throws there.
	it('does not ask an engine that is not ready to fly somewhere', async () => {
		const { engine } = fakeEngine('failed');
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		expect(() => sky.somewhere(['star:91262'])).not.toThrow();
		expect(sky.somewhere()).toBeNull();
		expect(engine.flyToSomewhere).not.toHaveBeenCalled();
	});

	// Fails if a screen that asks before the sky has loaded gets an error instead of nothing.
	it('answers safely before the engine exists', () => {
		const sky = new SkySession(options, () => new Promise<Engine>(() => {}));
		expect(sky.describe('star:91262')).toBeNull();
		expect(sky.findPlaces('vega')).toEqual([]);
		expect(() => sky.showLinks([{ from: 'star:0', to: 'star:91262' }])).not.toThrow();
		expect(() => sky.flyTo('star:91262')).not.toThrow();
		expect(sky.distanceTo('star:91262')).toBeNull();
		expect(sky.somewhere(['star:91262'])).toBeNull();
		sky.select('star:91262');
		expect(sky.selected).toBeNull();
		expect(sky.nearKey).toBeNull();
		expect(sky.passed).toEqual([]);
	});
});
