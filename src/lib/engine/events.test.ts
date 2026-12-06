import { describe, expect, it, vi } from 'vitest';
import { Emitter } from './events.ts';

type Events = { ping: { n: number }; ready: undefined };

describe('engine events', () => {
	// Fails if a listener stops hearing events, or keeps hearing them after unsubscribing
	// (a screen that has gone would still get updates).
	it('delivers to listeners until they unsubscribe', () => {
		const e = new Emitter<Events>();
		const got: number[] = [];
		const off = e.on('ping', (p) => got.push(p.n));
		e.emit('ping', { n: 1 });
		off();
		e.emit('ping', { n: 2 });
		expect(got).toEqual([1]);
	});

	// Fails if one broken listener stops the others (and the frame loop) from running.
	it('keeps going when a listener throws', () => {
		const e = new Emitter<Events>();
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		let heard = false;
		e.on('ready', () => {
			throw new Error('boom');
		});
		e.on('ready', () => (heard = true));
		e.emit('ready', undefined);
		expect(heard).toBe(true);
		spy.mockRestore();
	});
});
