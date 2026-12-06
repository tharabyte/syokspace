import { describe, expect, it, vi } from 'vitest';
import type { Engine, EngineEvents, EngineOptions } from '#lib/engine/api.ts';
import { SkySession } from './sky.svelte.ts';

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
		flyToSomewhere: vi.fn(() => 'star:97649'),
		select: vi.fn(),
		placeName: vi.fn(() => null),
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
		expect(sky.flight.reading).toBe('to Altair');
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
});
