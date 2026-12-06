// Keyboard, mouse, wheel and touch on the sky. The engine owns these; the UI's thumb stick
// steers through steer(). W/S or the wheel set speed, drag or arrows steer, Space stops.
// Up means up: ArrowUp, a drag up and the stick pushed up all lift the nose (pitch +1).
import { MathUtils } from 'three';
import type { Flight } from './flight.ts';

export interface InputHandlers {
	/** a click or tap that did not drag: pick what is under it */
	tap(clientX: number, clientY: number): void;
	/** the pilot touched the flight controls: the autopilot lets go */
	control(): void;
	/** Space: stop */
	stop(): void;
}

interface Look {
	yaw: number;
	pitch: number;
	held: boolean;
}

const FLIGHT_KEYS = new Set([
	'KeyW',
	'KeyS',
	'KeyA',
	'KeyD',
	'KeyQ',
	'KeyE',
	'ArrowUp',
	'ArrowDown',
	'ArrowLeft',
	'ArrowRight',
	'ShiftLeft',
	'ShiftRight',
	'Space'
]);

/** Drags shorter than this are taps, px. */
const TAP = 6;

/** A softer centre for sticks: small moves turn gently. */
const curve = (v: number) => Math.sign(v) * v * v;

export class Input {
	private readonly keys = new Set<string>();
	private drag: {
		id: number;
		x0: number;
		y0: number;
		x: number;
		y: number;
		moved: number;
		look: boolean;
	} | null = null;
	private readonly touches = new Map<number, { x: number; y: number }>();
	private pinch = 0;
	private stickX = 0;
	private stickY = 0;
	/** throttle change waiting for the next frame (wheel, pinch) */
	private throttleNudge = 0;
	private readonly off: (() => void)[] = [];

	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly look: Look,
		private readonly on: InputHandlers
	) {
		const listen = <K extends keyof HTMLElementEventMap>(
			target: HTMLElement | Window,
			type: K,
			fn: (e: HTMLElementEventMap[K]) => void,
			opts?: AddEventListenerOptions
		) => {
			const f = fn as EventListener;
			target.addEventListener(type, f, opts);
			this.off.push(() => target.removeEventListener(type, f, opts));
		};
		listen(window, 'keydown', (e) => this.keydown(e));
		listen(window, 'keyup', (e) => this.keys.delete(e.code));
		listen(window, 'blur', () => this.keys.clear());
		listen(canvas, 'contextmenu', (e) => e.preventDefault());
		listen(canvas, 'pointerdown', (e) => this.down(e));
		listen(canvas, 'pointermove', (e) => this.move(e));
		listen(canvas, 'pointerup', (e) => this.up(e, true));
		listen(canvas, 'pointercancel', (e) => this.up(e, false));
		listen(canvas, 'wheel', (e) => this.wheel(e), { passive: false });
	}

	/** The thumb stick: x right, y nose up, each -1..1; (0, 0) lets go. */
	steer(x: number, y: number): void {
		this.stickX = MathUtils.clamp(Number.isFinite(x) ? x : 0, -1, 1);
		this.stickY = MathUtils.clamp(Number.isFinite(y) ? y : 0, -1, 1);
		if (this.stickX || this.stickY) this.on.control();
	}

	/** Feeds the controls into the flight, once per frame. */
	apply(dt: number, f: Flight): void {
		const k = this.keys;
		if (k.has('KeyW')) f.throttle = Math.min(1, f.throttle + dt * 0.55);
		if (k.has('KeyS')) f.throttle = Math.max(0, f.throttle - dt * 0.75);
		if (this.throttleNudge) {
			f.throttle = MathUtils.clamp(f.throttle + this.throttleNudge, 0, 1);
			this.throttleNudge = 0;
		}
		const dr = this.drag;
		if (dr && !dr.look && dr.moved > TAP) {
			const r = Math.max(1, Math.min(this.canvas.clientWidth, this.canvas.clientHeight) * 0.22);
			f.input.yaw = curve(MathUtils.clamp((dr.x - dr.x0) / r, -1, 1));
			f.input.pitch = -curve(MathUtils.clamp((dr.y - dr.y0) / r, -1, 1));
		} else if (this.stickX || this.stickY) {
			f.input.yaw = curve(this.stickX);
			f.input.pitch = curve(this.stickY);
		} else {
			f.input.yaw =
				(k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) -
				(k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
			// up lifts the nose, as a drag up and the stick pushed up do
			f.input.pitch = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
		}
		f.input.roll = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
		f.boost = k.has('ShiftLeft') || k.has('ShiftRight');
	}

	/** Typing, or a dialog open over the sky: the keys are not for the ship. */
	private typing(): boolean {
		if (document.querySelector('[aria-modal="true"], [data-scope="dialog"][data-part="content"]'))
			return true;
		const a = document.activeElement;
		return (
			a instanceof HTMLElement &&
			(a.tagName === 'INPUT' ||
				a.tagName === 'TEXTAREA' ||
				a.tagName === 'SELECT' ||
				a.isContentEditable)
		);
	}

	private keydown(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey || e.altKey || !FLIGHT_KEYS.has(e.code) || this.typing()) return;
		e.preventDefault();
		if (e.code === 'Space') {
			this.on.stop();
			return;
		}
		if (!e.code.startsWith('Shift')) this.on.control();
		this.keys.add(e.code);
	}

	private down(e: PointerEvent) {
		this.canvas.setPointerCapture(e.pointerId);
		if (e.pointerType === 'touch') {
			this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (this.touches.size === 2) {
				this.drag = null;
				this.pinch = this.pinchSpan();
				return;
			}
		}
		if (this.drag) return;
		const look = e.button === 2;
		this.drag = {
			id: e.pointerId,
			x0: e.clientX,
			y0: e.clientY,
			x: e.clientX,
			y: e.clientY,
			moved: 0,
			look
		};
		if (look) this.look.held = true;
	}

	private move(e: PointerEvent) {
		const t = this.touches.get(e.pointerId);
		if (t) {
			t.x = e.clientX;
			t.y = e.clientY;
		}
		if (this.touches.size === 2) {
			const d = this.pinchSpan();
			if (this.pinch > 0 && d > 0) {
				this.on.control();
				this.throttleNudge += Math.log(d / this.pinch) * 0.9;
			}
			this.pinch = d;
			return;
		}
		const dr = this.drag;
		if (!dr || dr.id !== e.pointerId) return;
		const dx = e.clientX - dr.x;
		const dy = e.clientY - dr.y;
		const wasTap = dr.moved <= TAP;
		dr.moved += Math.abs(dx) + Math.abs(dy);
		dr.x = e.clientX;
		dr.y = e.clientY;
		if (dr.look) {
			this.look.yaw = MathUtils.clamp(this.look.yaw - dx * 0.006, -Math.PI, Math.PI);
			this.look.pitch = MathUtils.clamp(this.look.pitch - dy * 0.006, -1.2, 1.2);
		} else if (wasTap && dr.moved > TAP) this.on.control();
	}

	private up(e: PointerEvent, finished: boolean) {
		this.touches.delete(e.pointerId);
		if (this.touches.size < 2) this.pinch = 0;
		const dr = this.drag;
		if (!dr || dr.id !== e.pointerId) return;
		this.drag = null;
		this.look.held = false;
		if (finished && dr.moved <= TAP && !dr.look) this.on.tap(e.clientX, e.clientY);
	}

	private wheel(e: WheelEvent) {
		e.preventDefault();
		this.on.control();
		const unit = e.deltaMode === 1 ? 16 : 1;
		this.throttleNudge -= e.deltaY * unit * (e.ctrlKey ? 0.006 : 0.0011);
	}

	private pinchSpan(): number {
		let a: { x: number; y: number } | null = null;
		for (const t of this.touches.values()) {
			if (!a) a = t;
			else return Math.hypot(a.x - t.x, a.y - t.y);
		}
		return 0;
	}

	dispose(): void {
		for (const f of this.off) f();
		this.off.length = 0;
		this.keys.clear();
	}
}
