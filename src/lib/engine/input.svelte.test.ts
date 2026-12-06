import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi, type Mock } from 'vitest';
import { Vector3 } from 'three';
import { Flight } from './flight.ts';
import { Input, type InputHandlers } from './input.ts';

let canvas: HTMLCanvasElement;
let look: { yaw: number; pitch: number; held: boolean };
let on: {
	tap: Mock<InputHandlers['tap']>;
	control: Mock<InputHandlers['control']>;
	stop: Mock<InputHandlers['stop']>;
};
let input: Input;
let flight: Flight;

beforeEach(() => {
	canvas = document.createElement('canvas');
	// 400 px square: a drag of 88 px (0.22 of the short side) is full stick
	canvas.style.cssText = 'display: block; width: 400px; height: 400px';
	// synthetic pointers are not active pointers, so capturing them would throw
	canvas.setPointerCapture = () => {};
	document.body.appendChild(canvas);
	look = { yaw: 0, pitch: 0, held: false };
	on = { tap: vi.fn<InputHandlers['tap']>(), control: vi.fn(), stop: vi.fn() };
	input = new Input(canvas, look, on);
	flight = new Flight();
});

afterEach(() => {
	input.dispose();
	canvas.remove();
});

function key(type: 'keydown' | 'keyup', code: string, init: KeyboardEventInit = {}) {
	const e = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...init });
	window.dispatchEvent(e);
	return e;
}

function pointer(type: string, x: number, y: number, init: PointerEventInit = {}) {
	canvas.dispatchEvent(
		new PointerEvent(type, {
			pointerId: 1,
			pointerType: 'mouse',
			clientX: x,
			clientY: y,
			bubbles: true,
			cancelable: true,
			...init
		})
	);
}

describe('keys', () => {
	// Fails if W stops opening the throttle or S stops closing it, or their rates change.
	it('W opens the throttle and S closes it', () => {
		key('keydown', 'KeyW');
		input.apply(1, flight);
		expect(flight.throttle).toBeCloseTo(0.55);
		input.apply(1, flight);
		expect(flight.throttle).toBe(1);
		key('keyup', 'KeyW');
		key('keydown', 'KeyS');
		input.apply(0.5, flight);
		expect(flight.throttle).toBeCloseTo(0.625);
		input.apply(2, flight);
		expect(flight.throttle).toBe(0);
	});

	// Fails if an arrow or A/D/Q/E is mapped to the wrong axis or the wrong way round: up
	// lifts the nose (pitch +1, as the thumb stick pushed up), down drops it.
	it('arrows and A/D steer, Q/E roll, Shift boosts', () => {
		const axes = (code: string) => {
			key('keydown', code);
			input.apply(0.016, flight);
			key('keyup', code);
			const { yaw, pitch, roll } = flight.input;
			return { yaw, pitch, roll, boost: flight.boost };
		};
		expect(axes('ArrowRight')).toEqual({ yaw: 1, pitch: 0, roll: 0, boost: false });
		expect(axes('ArrowLeft')).toEqual({ yaw: -1, pitch: 0, roll: 0, boost: false });
		expect(axes('KeyD')).toMatchObject({ yaw: 1 });
		expect(axes('KeyA')).toMatchObject({ yaw: -1 });
		expect(axes('ArrowUp')).toEqual({ yaw: 0, pitch: 1, roll: 0, boost: false });
		expect(axes('ArrowDown')).toEqual({ yaw: 0, pitch: -1, roll: 0, boost: false });
		expect(axes('KeyE')).toMatchObject({ roll: 1 });
		expect(axes('KeyQ')).toMatchObject({ roll: -1 });
		expect(axes('ShiftLeft')).toMatchObject({ boost: true });
		// nothing held: everything lets go
		input.apply(0.016, flight);
		expect(flight.input).toEqual({ yaw: 0, pitch: 0, roll: 0 });
		expect(flight.boost).toBe(false);
	});

	// Fails if flight keys stop taking the controls from the autopilot, or Shift starts to.
	it('a flight key takes control; Shift alone does not', () => {
		key('keydown', 'ShiftLeft');
		expect(on.control).not.toHaveBeenCalled();
		key('keydown', 'ArrowUp');
		expect(on.control).toHaveBeenCalledTimes(1);
	});

	// Fails if Space stops stopping the ship, or is held as a steering key.
	it('Space stops', () => {
		const e = key('keydown', 'Space');
		expect(on.stop).toHaveBeenCalledTimes(1);
		expect(e.defaultPrevented).toBe(true);
	});

	// Fails if browser shortcuts (Ctrl+W, Cmd+S) or other keys are swallowed by the sky.
	it('leaves shortcuts and other keys to the browser', () => {
		expect(key('keydown', 'KeyW', { ctrlKey: true }).defaultPrevented).toBe(false);
		expect(key('keydown', 'KeyS', { metaKey: true }).defaultPrevented).toBe(false);
		expect(key('keydown', 'KeyZ').defaultPrevented).toBe(false);
		input.apply(1, flight);
		expect(flight.throttle).toBe(0);
		expect(on.control).not.toHaveBeenCalled();
	});

	// Fails if a key stays held after the window loses focus (the ship would fly on by itself).
	it('lets go of every key when the window loses focus', () => {
		key('keydown', 'KeyW');
		window.dispatchEvent(new Event('blur'));
		input.apply(1, flight);
		expect(flight.throttle).toBe(0);
	});
});

describe('typing', () => {
	// Fails if typing a note (in an input, a textarea, an editable block) flies the ship, or
	// the keys are swallowed so the letters never reach the field.
	for (const make of [
		() => document.createElement('input'),
		() => document.createElement('textarea'),
		() => {
			const d = document.createElement('div');
			d.contentEditable = 'true';
			return d;
		}
	])
		it(`ignores flight keys while a ${make().tagName.toLowerCase()} has focus`, () => {
			const field = make();
			document.body.appendChild(field);
			onTestFinished(() => field.remove());
			field.focus();
			expect(document.activeElement).toBe(field);
			const e = key('keydown', 'KeyW');
			key('keydown', 'Space');
			input.apply(1, flight);
			expect(e.defaultPrevented).toBe(false);
			expect(flight.throttle).toBe(0);
			expect(on.control).not.toHaveBeenCalled();
			expect(on.stop).not.toHaveBeenCalled();
			field.blur();
			key('keydown', 'KeyW');
			input.apply(1, flight);
			expect(flight.throttle).toBeGreaterThan(0);
		});

	// Fails if the ship flies while a dialog is open over the sky.
	it('ignores flight keys while a dialog is open', () => {
		const dialog = document.createElement('div');
		dialog.setAttribute('aria-modal', 'true');
		document.body.appendChild(dialog);
		onTestFinished(() => dialog.remove());
		key('keydown', 'KeyW');
		input.apply(1, flight);
		expect(flight.throttle).toBe(0);
	});
});

describe('pointer', () => {
	// Fails if the drag-to-steer curve changes: half stick turns a quarter (soft centre), the
	// edge turns fully, dragging down pitches the nose down, and it clamps past the edge.
	it('steers by drag along a soft curve', () => {
		pointer('pointerdown', 200, 200);
		pointer('pointermove', 244, 244);
		input.apply(0.016, flight);
		expect(flight.input.yaw).toBeCloseTo(0.25);
		expect(flight.input.pitch).toBeCloseTo(-0.25);
		pointer('pointermove', 200 - 88, 200 - 88);
		input.apply(0.016, flight);
		expect(flight.input.yaw).toBeCloseTo(-1);
		expect(flight.input.pitch).toBeCloseTo(1);
		pointer('pointermove', 200 + 500, 200);
		input.apply(0.016, flight);
		expect(flight.input.yaw).toBe(1);
		expect(on.control).toHaveBeenCalledTimes(1);
		pointer('pointerup', 700, 200);
		input.apply(0.016, flight);
		expect(flight.input.yaw).toBe(0);
		expect(on.tap).not.toHaveBeenCalled();
	});

	// Fails if a click picks nothing, or a tiny wobble while clicking steers instead of picking.
	it('a click without a drag is a tap', () => {
		pointer('pointerdown', 120, 80);
		pointer('pointermove', 122, 81);
		input.apply(0.016, flight);
		expect(flight.input.yaw).toBe(0);
		pointer('pointerup', 122, 81);
		expect(on.tap).toHaveBeenCalledWith(122, 81);
		expect(on.control).not.toHaveBeenCalled();
	});

	// Fails if the right button steers the ship instead of looking around it.
	it('the right button looks around instead of steering', () => {
		pointer('pointerdown', 200, 200, { button: 2 });
		expect(look.held).toBe(true);
		pointer('pointermove', 250, 200, { button: 2 });
		input.apply(0.016, flight);
		expect(flight.input.yaw).toBe(0);
		expect(look.yaw).toBeCloseTo(-0.3);
		pointer('pointerup', 250, 200, { button: 2 });
		expect(look.held).toBe(false);
		expect(on.tap).not.toHaveBeenCalled();
	});
});

describe('wheel', () => {
	const wheel = (deltaY: number, init: WheelEventInit = {}) => {
		const e = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...init });
		canvas.dispatchEvent(e);
		return e;
	};

	// Fails if the wheel stops nudging the throttle (up is faster), the nudge is applied twice,
	// or the page scrolls instead.
	it('nudges the throttle once, on the next frame', () => {
		const e = wheel(-100);
		expect(e.defaultPrevented).toBe(true);
		expect(on.control).toHaveBeenCalledTimes(1);
		input.apply(0.016, flight);
		expect(flight.throttle).toBeCloseTo(0.11);
		input.apply(0.016, flight);
		expect(flight.throttle).toBeCloseTo(0.11);
		wheel(100);
		input.apply(0.016, flight);
		expect(flight.throttle).toBeCloseTo(0);
	});

	// Fails if line-mode wheels (16 px a line) or trackpad pinch (Ctrl) are scaled wrongly, or
	// the throttle leaves 0..1.
	it('scales by line mode and pinch, and stays in range', () => {
		wheel(-1, { deltaMode: 1 });
		input.apply(0.016, flight);
		expect(flight.throttle).toBeCloseTo(16 * 0.0011);
		flight.throttle = 0;
		wheel(-10, { ctrlKey: true });
		input.apply(0.016, flight);
		expect(flight.throttle).toBeCloseTo(0.06);
		wheel(-10000);
		input.apply(0.016, flight);
		expect(flight.throttle).toBe(1);
		wheel(10000);
		input.apply(0.016, flight);
		expect(flight.throttle).toBe(0);
	});
});

describe('up means up', () => {
	// Fails if the keys, a drag and the thumb stick disagree about which way is up: each pushed
	// up must lift the nose (positive pitch) and turn the ship's nose towards the top of the screen.
	it('ArrowUp, a drag up and the stick pushed up all lift the nose', () => {
		const pitchOf = (act: () => void, release: () => void) => {
			const f = new Flight();
			act();
			input.apply(0.016, f);
			release();
			// the nose rises: forward (-Z) tips towards +Y after a step
			for (let i = 0; i < 10; i++) f.step(0.05);
			return { pitch: f.input.pitch, noseY: new Vector3(0, 0, -1).applyQuaternion(f.quat).y };
		};
		const keyUp = pitchOf(
			() => key('keydown', 'ArrowUp'),
			() => key('keyup', 'ArrowUp')
		);
		const dragUp = pitchOf(
			() => {
				pointer('pointerdown', 200, 200);
				pointer('pointermove', 200, 120);
			},
			() => pointer('pointerup', 200, 120)
		);
		const stickUp = pitchOf(
			() => input.steer(0, 1),
			() => input.steer(0, 0)
		);
		for (const r of [keyUp, dragUp, stickUp]) {
			expect(r.pitch).toBeGreaterThan(0);
			expect(r.noseY).toBeGreaterThan(0);
		}
	});
});

describe('thumb stick', () => {
	// Fails if the on-screen stick stops steering through the same soft curve, or bad values
	// (NaN, out of range) reach the flight.
	it('steers through the curve and ignores bad values', () => {
		input.steer(0.5, -0.5);
		expect(on.control).toHaveBeenCalledTimes(1);
		input.apply(0.016, flight);
		expect(flight.input.yaw).toBeCloseTo(0.25);
		expect(flight.input.pitch).toBeCloseTo(-0.25);
		input.steer(Number.NaN, 7);
		input.apply(0.016, flight);
		expect(flight.input.yaw).toBe(0);
		expect(flight.input.pitch).toBe(1);
	});
});

describe('dispose', () => {
	// Fails if listeners outlive the sky (keys would still fly a disposed ship).
	it('stops listening', () => {
		input.dispose();
		key('keydown', 'KeyW');
		wheel();
		input.apply(1, flight);
		expect(flight.throttle).toBe(0);
		expect(on.control).not.toHaveBeenCalled();
		function wheel() {
			canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
		}
	});
});
