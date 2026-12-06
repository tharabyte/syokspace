import { describe, expect, it, vi } from 'vitest';
import type {
	Engine,
	EngineEvents,
	EngineOptions,
	PlaceInfo,
	StationMark
} from '#lib/engine/api.ts';
import { memoryStorage } from './device.ts';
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
		showShips: vi.fn(),
		showStations: vi.fn(),
		follow: vi.fn(),
		shipState: vi.fn(() => ({
			p: [1, 2, 3] as [number, number, number],
			v: [0, 0, -1] as [number, number, number]
		})),
		flyHome: vi.fn(),
		setDetail: vi.fn(),
		detailMode: vi.fn(() => 'auto' as const),
		softwareRenderer: vi.fn(() => null),
		resize: vi.fn(),
		dispose: vi.fn()
	} satisfies Engine;
	return { engine, emit };
}

const options = {} as EngineOptions;

const station: StationMark = {
	id: '66f1c0ffee',
	name: 'Harbour',
	beside: 'star:91262',
	model: 'rotor-nexus',
	hue: 200
};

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
			regionKey: null,
			othersNear: false
		});
		emit('flight', {
			mode: 'autopilot',
			speedLyPerSec: 3,
			throttle: 1,
			thrust: 0.85,
			boost: false,
			target: { key: 'star:97649', name: 'Altair', lyToGo: 14 },
			following: null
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
			regionKey: null,
			othersNear: false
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
			regionKey: null,
			othersNear: false
		});
		expect(sky.nearKey).toBe('star:91262');
	});

	// Fails if places passed are lost, repeated, out of order or grow without end.
	it('remembers places passed this visit, newest first, once each, at most PASSED_MAX', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		const where = (nearKey: string | null) =>
			emit('where', {
				near: nearKey,
				nearKey,
				lyFromSun: 1,
				region: '',
				regionKey: null,
				othersNear: false
			});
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

	it('passes ships and following through, and knows whose ship you follow', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		const ship = { id: 'aina', name: 'Aina', hue: 200, p: [0, 0, 0], v: [0, 0, 0], at: 0 } as const;
		sky.showShips([{ ...ship, p: [0, 0, 0], v: [0, 0, 0] }]);
		expect(engine.showShips).toHaveBeenCalledWith([expect.objectContaining({ id: 'aina' })]);
		sky.follow('aina');
		expect(engine.follow).toHaveBeenCalledWith('aina');
		emit('flight', {
			mode: 'autopilot',
			speedLyPerSec: 1,
			target: null,
			throttle: 0,
			thrust: 0,
			boost: false,
			following: { id: 'aina' }
		});
		expect(sky.following).toBe('aina');
		expect(sky.flight.mode).toBe('following');
		expect(sky.shipState()).toEqual({ p: [1, 2, 3], v: [0, 0, -1] });
		sky.dispose();
		expect(sky.following).toBeNull();
	});

	// Fails if the ships sent before the sky loads are lost: presence can arrive first.
	it('keeps ships given before the engine exists, and hands them over when it does', async () => {
		const { engine } = fakeEngine();
		let resolve: (e: Engine) => void = () => {};
		const sky = new SkySession(options, () => new Promise<Engine>((r) => (resolve = r)));
		const started = sky.start();
		sky.showShips([{ id: 'aina', name: 'Aina', hue: 200, p: [0, 0, 0], v: [0, 0, 0], at: 0 }]);
		expect(sky.shipState()).toBeNull();
		resolve(engine);
		await started;
		expect(engine.showShips).toHaveBeenCalledWith([expect.objectContaining({ id: 'aina' })]);
	});

	// Fails if stations are not handed to the sky, or a new list does not replace the last.
	it('passes stations through to the engine', async () => {
		const { engine } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		sky.showStations([station]);
		expect(engine.showStations).toHaveBeenLastCalledWith([station]);
		sky.showStations([]);
		expect(engine.showStations).toHaveBeenLastCalledWith([]);
	});

	// Fails if the stations given while the sky loads are lost: the list can arrive first.
	it('keeps stations given before the engine exists, and hands them over when it does', async () => {
		const { engine } = fakeEngine();
		let resolve: (e: Engine) => void = () => {};
		const sky = new SkySession(options, () => new Promise<Engine>((r) => (resolve = r)));
		const started = sky.start();
		sky.showStations([station]);
		resolve(engine);
		await started;
		expect(engine.showStations).toHaveBeenCalledWith([station]);
		// and again for a fresh engine after trying again
		const second = fakeEngine();
		const again = new SkySession(options, () => Promise.resolve(second.engine));
		again.showStations([station]);
		await again.start();
		expect(second.engine.showStations).toHaveBeenCalledWith([station]);
	});

	// Fails if the throttle still shows the old setting after following hands the controls back.
	it('shows the engine throttle when following starts or ends', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		sky.setThrottle(0.6);
		const flight = (following: { id: string } | null) =>
			emit('flight', {
				mode: 'cruise',
				speedLyPerSec: 1,
				target: null,
				throttle: 0,
				thrust: 0,
				boost: false,
				following
			});
		flight({ id: 'aina' });
		expect(sky.throttle).toBe(0);
		sky.setThrottle(0.4);
		flight({ id: 'aina' });
		expect(sky.throttle).toBe(0.4);
		flight(null);
		expect(sky.throttle).toBe(0);
	});

	// Fails if the dock shows Take me somewhere pressed while you ride along behind a ship.
	it('is not on autopilot while following, though the engine steers', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine));
		await sky.start();
		emit('flight', {
			mode: 'autopilot',
			speedLyPerSec: 1,
			target: null,
			throttle: 0,
			thrust: 0,
			boost: false,
			following: { id: 'aina' }
		});
		expect(sky.autopilot).toBe(false);
	});

	// Fails if Home (H, the brand) cannot reach the engine through the session.
	it('flies home to the Sun', async () => {
		const { engine } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine), memoryStorage());
		sky.flyHome();
		await sky.start();
		sky.flyHome();
		expect(engine.flyHome).toHaveBeenCalledOnce();
	});

	// Fails if the detail setting is not passed to the engine before it starts, not remembered
	// on this device, or an unknown stored value reaches the engine.
	it('remembers the detail setting and gives it to the engine before it starts', async () => {
		const store = memoryStorage({ 'syokspace:detail': 'low' });
		const { engine } = fakeEngine();
		engine.start.mockImplementation(() => {
			expect(engine.setDetail).toHaveBeenCalledWith('low');
			return Promise.resolve();
		});
		const sky = new SkySession(options, () => Promise.resolve(engine), store);
		expect(sky.detail).toBe('low');
		await sky.start();
		sky.setDetail('high');
		expect(sky.detail).toBe('high');
		expect(engine.setDetail).toHaveBeenLastCalledWith('high');
		expect(store.kept['syokspace:detail']).toBe('high');
		expect(
			new SkySession(options, undefined, memoryStorage({ 'syokspace:detail': 'max' })).detail
		).toBe('auto');
	});

	// Fails if the screens cannot tell that the sky is drawn without a GPU.
	it('knows when the renderer draws on the CPU', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine), memoryStorage());
		await sky.start();
		expect(sky.software).toBeNull();
		emit('detail', { scale: 0.5, frameMs: 50, mode: 'auto', software: true });
		expect(sky.software).toBe(true);
	});

	// Fails if the sound effects stop hearing the engine: the hum follows thrust and boost, the
	// chime rings on arriving, and the hum falls silent when the sky goes.
	it('passes what the sound needs to the effects', async () => {
		const { engine, emit } = fakeEngine();
		const sky = new SkySession(options, () => Promise.resolve(engine), memoryStorage());
		const effects = { hum: vi.fn(), arrived: vi.fn() };
		sky.effects = effects;
		await sky.start();
		emit('flight', {
			mode: 'cruise',
			speedLyPerSec: 0.1,
			throttle: 0.5,
			thrust: 0.5,
			boost: true,
			target: null,
			following: null
		});
		expect(effects.hum).toHaveBeenLastCalledWith(0.5, true);
		emit('arrive', { key: 'star:91262', name: 'Vega' });
		expect(effects.arrived).toHaveBeenCalledOnce();
		sky.dispose();
		expect(effects.hum).toHaveBeenLastCalledWith(0, false);
	});
});
