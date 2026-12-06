// Other travellers in the sky: where each ship was last heard and how it moves, carried on
// between reports, and following one. Pure maths, no rendering; the engine projects the
// picked ships and positions their tags. Positions are parsecs, velocities parsecs a second.
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Flight } from './flight.ts';

/** A traveller's ship, as the UI hands it over. */
export interface ShipMark {
	/** their user id */
	id: string;
	/** shown on the tag */
	name: string;
	/** 0..359, their colour */
	hue: number;
	/** where it was, pc from the Sun */
	p: [number, number, number];
	/** how it moved, pc/s */
	v: [number, number, number];
	/** when that was true (ms, Date.now()) */
	at: number;
}

/** A ship picked for a tag, where it is now. */
export interface ShipNow {
	id: string;
	name: string;
	hue: number;
	now: Vector3;
}

/** Most ships kept; more than this and the rest are left out. */
export const SHIPS_MAX = 200;
/** Most ship tags on screen at once. */
export const SHIP_TAGS_SHOWN = 12;
/** A ship not heard of for this long has gone (ms). Still ships report every 15 s. */
export const SHIP_STALE_MS = 45_000;
/** How far a ship is carried on from its last report at most (s). */
const CARRY_MAX_S = 10;
/** Others this close count as flying nearby, pc (about 33 ly). */
export const NEARBY_PC = 10;

interface Entry {
	id: string;
	name: string;
	hue: number;
	p: Vector3;
	v: Vector3;
	at: number;
	pick: ShipNow;
	dist: number;
}

export class Ships {
	private list: Entry[] = [];
	private readonly picked: ShipNow[] = [];
	private readonly order: Entry[] = [];

	/** Replaces every ship (not per frame). */
	set(marks: readonly ShipMark[]): void {
		this.list = marks.slice(0, SHIPS_MAX).map((m) => ({
			id: m.id,
			name: m.name,
			hue: m.hue,
			p: new Vector3(m.p[0], m.p[1], m.p[2]),
			v: new Vector3(m.v[0], m.v[1], m.v[2]),
			at: m.at,
			pick: { id: m.id, name: m.name, hue: m.hue, now: new Vector3() },
			dist: 0
		}));
	}

	has(id: string): boolean {
		return this.find(id) !== null;
	}

	private find(id: string): Entry | null {
		for (let i = 0; i < this.list.length; i++) if (this.list[i].id === id) return this.list[i];
		return null;
	}

	private carry(e: Entry, now: number, out: Vector3): Vector3 | null {
		if (now - e.at > SHIP_STALE_MS) return null;
		const s = Math.min(CARRY_MAX_S, Math.max(0, (now - e.at) / 1000));
		return out.copy(e.p).addScaledVector(e.v, s);
	}

	/** Where a ship is now, into `out`; null if it is not known or has gone stale. */
	position(id: string, now: number, out: Vector3): Vector3 | null {
		const e = this.find(id);
		return e ? this.carry(e, now, out) : null;
	}

	/** How a ship moves, into `out`; null if it is not known. */
	velocity(id: string, out: Vector3): Vector3 | null {
		const e = this.find(id);
		return e ? out.copy(e.v) : null;
	}

	/**
	 * The ships to tag: the one you follow first, then the closest to `eye`, at most
	 * SHIP_TAGS_SHOWN. The array and its items are reused on the next call.
	 */
	closest(eye: Vector3, now: number, following: string | null): readonly ShipNow[] {
		const picked = this.picked;
		const order = this.order;
		picked.length = 0;
		order.length = 0;
		for (let i = 0; i < this.list.length; i++) {
			const e = this.list[i];
			if (!this.carry(e, now, e.pick.now)) continue;
			if (e.id === following) {
				picked.push(e.pick);
				continue;
			}
			e.dist = e.pick.now.distanceToSquared(eye);
			// insertion into the order, keeping only as many as could be shown
			let k = order.length;
			if (k >= SHIP_TAGS_SHOWN && e.dist >= order[k - 1].dist) continue;
			if (k < SHIP_TAGS_SHOWN) order.push(e);
			else k--;
			while (k > 0 && order[k - 1].dist > e.dist) {
				order[k] = order[k - 1];
				k--;
			}
			order[k] = e;
		}
		for (let i = 0; i < order.length && picked.length < SHIP_TAGS_SHOWN; i++)
			picked.push(order[i].pick);
		return picked;
	}

	/** Whether any ship is within `r` pc of `eye`. */
	anyWithin(eye: Vector3, r: number, now: number): boolean {
		for (let i = 0; i < this.list.length; i++) {
			const e = this.list[i];
			if (this.carry(e, now, e.pick.now) && e.pick.now.distanceToSquared(eye) <= r * r) return true;
		}
		return false;
	}
}

/** The autopilot key while chasing a ship: never a place, so nothing is arrived at. */
export const FOLLOW_KEY = 'ship:follow';
/** Where you settle behind the ship you follow, pc (about 30,000 km). */
const KEEP_PC = 1e-9;
/**
 * Close enough to ride along: this many seconds of their travel, or CATCH_MIN_PC. The chase
 * settles about 2.6 s of their travel behind (half this, plus the speed it needs to keep up).
 */
const CATCH_S = 3;
const CATCH_MIN_PC = 1e-6;

const ZERO = new Vector3();
const UP = new Vector3(0, 1, 0);

/**
 * Following a ship: the autopilot chases it, then you ride along a little behind it, turned
 * the way it goes. Call before() ahead of Flight.step and after() once it has run.
 */
export class Follow {
	id: string | null = null;
	/** riding along, not chasing */
	locked = false;
	private readonly offset = new Vector3();
	private readonly keep = new Vector3();
	private readonly dir = new Vector3();
	private readonly m = new Matrix4();
	private readonly q = new Quaternion();

	start(id: string): void {
		this.id = id;
		this.locked = false;
	}

	stop(f: Flight): void {
		if (f.autopilot?.key === FOLLOW_KEY) f.autopilot = null;
		this.id = null;
		this.locked = false;
	}

	/** `t`: the ship's position now; `v`: its velocity. */
	before(f: Flight, t: Vector3, v: Vector3): void {
		if (!this.id || this.locked) return;
		const close = Math.max(v.length() * CATCH_S, CATCH_MIN_PC);
		if (f.pos.distanceTo(t) <= close) {
			this.locked = true;
			this.offset.subVectors(f.pos, t);
			f.autopilot = null;
			f.throttle = 0;
			return;
		}
		const ap = f.autopilot;
		if (ap?.key === FOLLOW_KEY) {
			ap.target.copy(t);
			ap.arrive = close * 0.5;
			ap.reached = false;
		} else f.flyTo(FOLLOW_KEY, t, close * 0.5);
	}

	after(f: Flight, t: Vector3, v: Vector3, dt: number): void {
		if (!this.id || !this.locked) return;
		const s = v.length();
		if (s > 0) this.keep.copy(v).multiplyScalar(-KEEP_PC / s);
		else if (this.offset.lengthSq() > 0) this.keep.copy(this.offset).setLength(KEEP_PC);
		else this.keep.set(0, 0, KEEP_PC);
		this.offset.lerp(this.keep, 1 - Math.exp(-dt * 0.7));
		f.pos.copy(t).add(this.offset);
		f.speed = s;
		f.thrust = s > 0 ? 0.4 : 0;
		if (s > 0) {
			this.dir.copy(v).divideScalar(s);
			this.q.setFromRotationMatrix(this.m.lookAt(ZERO, this.dir, UP));
			f.quat.slerp(this.q, 1 - Math.exp(-dt * 1.5));
		}
	}
}
