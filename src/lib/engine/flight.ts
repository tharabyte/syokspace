// Flight dynamics: where the ship is, where it points and how fast it goes. Pure maths, no
// rendering, so it runs in tests. Positions are parsecs, speeds parsecs per second.
// Speed grows by a fixed factor per second, so leaving a star feels like a launch at any scale,
// and drops at once when the surroundings say slow down.
import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { PlaceKey } from './places.ts';

export type FlightMode = 'still' | 'cruise' | 'autopilot';

export interface Autopilot {
	key: PlaceKey;
	target: Vector3;
	/** how far from the target it stops, pc */
	arrive: number;
	/** the arrival has been announced; the ship is gliding the last stretch */
	reached: boolean;
}

interface Push {
	/** speed lower bound to grow from */
	floor?: number;
	/** growth per second (e-folds) */
	rate?: number;
	/** slowing per second (e-folds) when the wanted speed drops */
	brake?: number;
	/** turn towards this orientation instead of following the stick */
	face?: Quaternion | null;
}

const ZERO = new Vector3();
const UP = new Vector3(0, 1, 0);

export class Flight {
	/** position in the universe, pc, double precision */
	readonly pos = new Vector3();
	/** orientation; forward is -Z */
	readonly quat = new Quaternion();
	/** pc/s */
	speed = 0;
	/** 0..1, set by the pilot */
	throttle = 0;
	boost = false;
	/** stick, -1..1: yaw right, pitch nose up, roll right */
	readonly input = { yaw: 0, pitch: 0, roll: 0 };
	/** turn rate, rad/s about the ship's own axes */
	readonly angVel = new Vector3();
	/** the speed the surroundings allow, pc/s: about the distance to the nearest star */
	scale = 0.01;
	/** how hard the engines push, 0..1 (for the look of the ship) */
	thrust = 0;
	autopilot: Autopilot | null = null;

	private readonly to = new Vector3();
	private readonly up = new Vector3();
	private readonly fwd = new Vector3();
	private readonly face = new Quaternion();
	private readonly dq = new Quaternion();
	private readonly euler = new Euler(0, 0, 0, 'YXZ');
	private readonly m = new Matrix4();
	private readonly turn = new Vector3();
	private readonly push: Push = {};

	get mode(): FlightMode {
		if (this.autopilot && !this.autopilot.reached) return 'autopilot';
		if (this.throttle > 0 || this.speed > this.scale * 0.01) return 'cruise';
		return 'still';
	}

	forward(out: Vector3): Vector3 {
		return out.set(0, 0, -1).applyQuaternion(this.quat);
	}

	/** The speed full manual flight settles at right now. */
	cruiseSpeed(): number {
		return this.throttle * this.throttle * this.scale * 0.9 * (this.boost ? 4 : 1);
	}

	flyTo(key: PlaceKey, target: Vector3, arrive: number): void {
		this.autopilot = { key, target: target.clone(), arrive, reached: false };
		this.throttle = 0;
	}

	/** The pilot touched the controls: the autopilot lets go. */
	takeControl(): void {
		this.autopilot = null;
	}

	stop(): void {
		this.autopilot = null;
		this.throttle = 0;
	}

	/** Distance left to where the autopilot stops, pc; 0 without a target. */
	distanceToGo(): number {
		const ap = this.autopilot;
		return ap ? Math.max(0, this.pos.distanceTo(ap.target) - ap.arrive) : 0;
	}

	/** One step of `dt` seconds. Returns 'arrived' on the step the autopilot gets there. */
	step(dt: number): 'arrived' | null {
		const ap = this.autopilot;
		const p = this.push;
		p.floor = undefined;
		p.rate = undefined;
		p.brake = undefined;
		p.face = null;
		if (!ap) {
			this.move(dt, this.cruiseSpeed(), this.throttle);
			return null;
		}
		const remaining = this.pos.distanceTo(ap.target) - ap.arrive;
		let arrived: 'arrived' | null = null;
		// Arriving is a glide, not a stop: the speed follows the distance left, so it eases down
		// over a few seconds. The arrival is announced a little before the end.
		if (!ap.reached && remaining <= ap.arrive * 0.06) {
			ap.reached = true;
			arrived = 'arrived';
		}
		if (ap.reached && (remaining <= ap.arrive * 0.003 || this.speed <= 0)) {
			this.autopilot = null;
			this.move(dt, 0, 0);
		} else if (ap.reached) {
			p.brake = 2.4;
			this.move(dt, Math.max(0, remaining) * 0.9, 0.05);
		} else {
			const dir = this.to.subVectors(ap.target, this.pos).normalize();
			this.up.set(0, 1, 0).applyQuaternion(this.quat);
			if (Math.abs(this.up.dot(dir)) > 0.999) this.up.copy(UP);
			this.face.setFromRotationMatrix(this.m.lookAt(ZERO, dir, this.up));
			const align = this.forward(this.fwd).dot(dir);
			// speed follows the distance left; braking is gentle, so there is no overshoot
			const go = remaining * 0.8;
			const want = align > 0.995 ? go * 1.15 : align > 0.9 ? go * 0.02 * (align - 0.9) * 10 : 0;
			p.floor = Math.min(this.scale * 0.3, remaining * 0.05);
			p.rate = 2.4;
			p.brake = 2.4;
			p.face = this.face;
			this.move(dt, want, want < this.speed ? 0.3 : want > 0 ? 0.85 : 0.1);
		}
		return arrived;
	}

	private move(dt: number, want: number, thrust: number): void {
		const p = this.push;
		const rate = 1.15;
		this.turn.set(this.input.pitch * rate * 0.85, -this.input.yaw * rate, -this.input.roll * 1.8);
		this.angVel.lerp(this.turn, 1 - Math.exp(-dt * 5));
		if (p.face) {
			this.quat.slerp(p.face, 1 - Math.exp(-dt * 2.4));
			this.angVel.multiplyScalar(Math.exp(-dt * 6));
		} else {
			this.euler.set(this.angVel.x * dt, this.angVel.y * dt, this.angVel.z * dt, 'YXZ');
			this.quat.multiply(this.dq.setFromEuler(this.euler)).normalize();
		}

		if (want <= 0) {
			this.speed *= Math.exp(-dt * 3.5);
			if (this.speed < 1e-14) this.speed = 0;
		} else if (want < this.speed) {
			this.speed = Math.max(want, this.speed * Math.exp(-dt * (p.brake ?? 9)));
		} else {
			const base = Math.max(this.speed, p.floor ?? want * 0.05);
			this.speed = Math.min(want, base * Math.exp((p.rate ?? 1.6) * dt));
		}
		this.pos.addScaledVector(this.forward(this.fwd), this.speed * dt);
		this.thrust = MathUtils.clamp(thrust, 0, 1);
	}
}
