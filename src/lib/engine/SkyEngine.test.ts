// The engine's commands, without WebGL: the sky is built from a small catalogue and handed to
// the engine as if it had loaded, so commands that only need the universe can be checked.
import { describe, expect, it } from 'vitest';
import type { EngineEvents } from './api.ts';
import { parseGalaxies, parseStars } from './data.ts';
import type { Flight } from './flight.ts';
import { SkyEngine } from './SkyEngine.ts';
import { Universe } from './universe.ts';

/** The Sun and Sirius (HIP 32349), and one galaxy. */
function universe() {
	const f32 = new Float32Array([0.000005, 0, 0, 4.85, 0.656, -0.494, -0.758, 2.479, 1.45, 0.009]);
	const stars = parseStars(
		{ count: 2, sol: 0, constellations: {} },
		f32.buffer,
		new Uint32Array([0, 0, 32349, 48915]).buffer,
		new Uint8Array([4, 2]).buffer,
		[
			{ i: 0, p: 'Sol', m: -26.7 },
			{ i: 1, p: 'Sirius', m: -1.44 }
		],
		{}
	);
	const g = new Float32Array([300000, 400000, -570000, 46000, 3, 0.4, -24.4]);
	const cat = parseGalaxies({ count: 1, ungc: 1, names: { '0': 'Andromeda Galaxy' } }, g.buffer);
	return new Universe(stars, cat);
}

/** An engine whose sky has "loaded" (no renderer), and the flight events it sends. */
function loaded() {
	const engine = new SkyEngine({
		canvas: {} as HTMLCanvasElement,
		labels: {} as HTMLElement,
		dataBase: '/data',
		reducedMotion: true
	});
	Object.assign(engine, { universe: universe() });
	const flights: EngineEvents['flight'][] = [];
	engine.on('flight', (e) => flights.push(e));
	const flight = (engine as unknown as { flight: Flight }).flight;
	return { engine, flights, flight };
}

describe('flying home', () => {
	// Fails if Home (H, the brand) does not set the autopilot for the Sun.
	it('flyHome sets the autopilot for the Sun', () => {
		const { engine, flights } = loaded();
		engine.flyHome();
		expect(flights.at(-1)).toMatchObject({
			mode: 'autopilot',
			target: { key: 'star:0', name: 'Sun' }
		});
	});

	// Fails if F (fly to the place open) stops working through flyTo with that place's key.
	it('flyTo flies to the place open', () => {
		const { engine, flights } = loaded();
		engine.flyTo('star:32349');
		expect(flights.at(-1)).toMatchObject({
			mode: 'autopilot',
			target: { key: 'star:32349', name: 'Sirius' }
		});
	});

	// Fails if flyHome throws or flies before the sky has loaded.
	it('does nothing before the sky has loaded', () => {
		const engine = new SkyEngine({
			canvas: {} as HTMLCanvasElement,
			labels: {} as HTMLElement,
			dataBase: '/data',
			reducedMotion: true
		});
		const flights: unknown[] = [];
		engine.on('flight', (e) => flights.push(e));
		engine.flyHome();
		expect(flights).toEqual([]);
	});
});

describe('what the sound needs', () => {
	// Fails if flight events stop carrying how hard the engines push and the boost: the engine
	// hum could not follow them.
	it('flight events carry thrust and boost', () => {
		const { engine, flights, flight } = loaded();
		flight.thrust = 0.6;
		flight.boost = true;
		engine.stop();
		expect(flights.at(-1)).toMatchObject({ thrust: 0.6, boost: true });
	});
});

describe('the detail setting', () => {
	// Fails if a setting given before the sky has a renderer is lost, or a renderer is
	// reported as known before there is one.
	it('keeps the setting until the renderer is made', () => {
		const { engine } = loaded();
		expect(engine.detailMode()).toBe('auto');
		engine.setDetail('low');
		expect(engine.detailMode()).toBe('low');
		expect(engine.softwareRenderer()).toBeNull();
	});
});
