// Your ship as you see it: the model, its lights, the chase camera and the speed streaks, in a
// small scene drawn over the universe. Where the ship is and how it moves lives in flight.ts.
import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Color,
	DirectionalLight,
	Euler,
	Group,
	HemisphereLight,
	LineBasicMaterial,
	LineSegments,
	MathUtils,
	PerspectiveCamera,
	PMREMGenerator,
	Quaternion,
	Scene,
	SRGBColorSpace,
	Vector3,
	type WebGLRenderer
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Flight } from './flight.ts';
import { makeShip, SHIPS, type Livery, type ShipInstance, type ShipKind } from './shipModel.ts';

// Lighting colours (not interface colours), as the test build tuned them, in sRGB.
const srgb = (r: number, g: number, b: number) => new Color().setRGB(r, g, b, SRGBColorSpace);
const KEY_LIGHT = () => srgb(1, 0.945, 0.863);
const FILL_SKY = () => srgb(0.624, 0.69, 0.91);
const FILL_GROUND = () => srgb(0.188, 0.208, 0.302);
const RIM_LIGHT = () => srgb(0.624, 0.769, 1);
const DUST = () => srgb(0.749, 0.827, 1);

/** Guests: dim white lights and plain blue engines. */
export const GUEST_LIVERY: Livery = {
	color: new Color(0.8, 0.82, 0.86),
	lights: 0.45,
	engine: new Color(0.5, 0.72, 1)
};

/** How fast the ship looks like it moves, 0..1: the log of real speed, so every scale feels like motion. */
export function visualSpeed01(pcPerSec: number): number {
	return pcPerSec > 0 ? MathUtils.clamp((Math.log10(pcPerSec) + 7) / 6, 0, 1) : 0;
}

const STREAKS = 260;

export class ShipView {
	readonly scene = new Scene();
	readonly camera = new PerspectiveCamera(60, 1, 0.5, 9000);
	/** the orientation the universe is seen with (the camera's, in universe axes) */
	readonly viewQuat = new Quaternion();
	/** camera orbit from the right mouse button */
	readonly look = { yaw: 0, pitch: 0, held: false };
	ready = false;

	private readonly group = new Group();
	private readonly model = new Group();
	private inst: ShipInstance | null = null;
	private camScale = 1;
	private camScaleTarget = 1;
	private readonly keyLight = new DirectionalLight(KEY_LIGHT(), 2.4);
	private readonly streaks: LineSegments<BufferGeometry, LineBasicMaterial>;
	private readonly streakPos = new Float32Array(STREAKS * 6);
	private readonly envTexture;
	private time = 0;
	private idle = 1;
	private glow = 0;
	private heat = 0;
	private flare = 0;
	private lit = false;
	private bank = 0;

	private readonly camQuat = new Quaternion();
	private readonly orbit = new Quaternion();
	private readonly rel = new Quaternion();
	private readonly tq = new Quaternion();
	private readonly euler = new Euler(0, 0, 0, 'YXZ');
	private readonly tv = new Vector3();

	constructor(
		renderer: WebGLRenderer,
		private readonly reducedMotion: boolean
	) {
		const pmrem = new PMREMGenerator(renderer);
		this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
		pmrem.dispose();
		this.scene.environment = this.envTexture;
		this.scene.environmentIntensity = 0.85;
		this.scene.add(this.keyLight, this.keyLight.target);
		this.scene.add(new HemisphereLight(FILL_SKY(), FILL_GROUND(), 1.5));
		const rim = new DirectionalLight(RIM_LIGHT(), 1.9);
		rim.position.set(-4, 3, 8);
		this.scene.add(rim);
		this.group.add(this.model);
		this.scene.add(this.group);

		// speed streaks: faint dust rushing past when moving fast
		for (let i = 0; i < STREAKS; i++) this.respawnStreak(i * 6, (Math.random() - 0.5) * 260);
		const g = new BufferGeometry();
		g.setAttribute('position', new BufferAttribute(this.streakPos, 3));
		this.streaks = new LineSegments(
			g,
			new LineBasicMaterial({
				color: DUST(),
				transparent: true,
				opacity: 0,
				blending: AdditiveBlending,
				depthWrite: false
			})
		);
		this.streaks.frustumCulled = false;
		this.scene.add(this.streaks);
	}

	get length(): number {
		return this.inst?.length ?? 10;
	}

	/** Loads the hull; resolves once it is in the scene. */
	async load(kind: ShipKind, livery: Livery, modelBase: string): Promise<void> {
		const inst = await makeShip(kind, livery, modelBase);
		if (this.inst) {
			this.model.remove(this.inst.root);
			this.inst.dispose();
		}
		this.inst = inst;
		this.model.add(inst.root);
		// frame the ship by its widest side, so a wide hull does not fill the screen
		this.camScaleTarget = Math.max(SHIPS[kind].length, inst.size.x * 0.9) / 10;
		if (!this.ready) this.camScale = this.camScaleTarget;
		this.ready = true;
	}

	/** Lights the ship from a star: `dir` points from the ship to the light, in universe axes. */
	setLight(dir: Vector3, color: Color, strength: number): void {
		this.tq.copy(this.viewQuat).invert();
		this.keyLight.position.copy(dir).applyQuaternion(this.tq).multiplyScalar(50);
		this.keyLight.color.copy(color);
		this.keyLight.intensity = strength;
	}

	resize(aspect: number, fov: number): void {
		this.camera.aspect = aspect;
		this.camera.fov = fov;
		this.camera.updateProjectionMatrix();
	}

	update(dt: number, f: Flight): void {
		// bank into turns
		this.bank += (f.angVel.y * 0.45 - this.bank) * (1 - Math.exp(-dt * 4));
		this.model.rotation.z = this.bank;
		this.model.rotation.x = f.angVel.x * 0.12;

		// engines: push builds quickly and drops faster; the nozzles stay hot for a while
		const want = f.thrust;
		this.glow += (want - this.glow) * (1 - Math.exp(-dt * (want > this.glow ? 5 : 8)));
		if (!this.lit && want > 0.12) {
			this.lit = true;
			this.flare = 1;
		} else if (this.lit && want < 0.03 && this.glow < 0.04) this.lit = false;
		this.flare *= Math.exp(-dt * 7);
		this.heat = Math.max(this.glow, this.heat * Math.exp(-dt * 0.55));

		// holding still: a slow drift, as if keeping station (not with reduced motion)
		this.time += dt;
		const still = !this.reducedMotion && f.speed < 1e-9 && f.thrust < 0.05 ? 1 : 0;
		this.idle += (still - this.idle) * (1 - Math.exp(-dt * 1.2));
		const t = this.time;
		const u = this.length / 10;
		this.model.position.set(
			Math.sin(t * 0.31) * 0.08 * u * this.idle,
			Math.sin(t * 0.7) * 0.18 * u * this.idle,
			0
		);
		this.model.rotation.z += Math.sin(t * 0.5) * 0.022 * this.idle;
		this.model.rotation.x += Math.sin(t * 0.4 + 1) * 0.014 * this.idle;
		this.inst?.update(t, this.glow, this.heat, this.flare, f.boost);
		this.camScale += (this.camScaleTarget - this.camScale) * (1 - Math.exp(-dt * 3));
		this.updateStreaks(dt, f.speed);
		this.updateCamera(dt, f.quat);
	}

	private respawnStreak(i: number, z: number) {
		const a = this.streakPos;
		const x = (Math.random() - 0.5) * 220;
		const y = (Math.random() - 0.5) * 140;
		a[i] = a[i + 3] = x;
		a[i + 1] = a[i + 4] = y;
		a[i + 2] = a[i + 5] = z;
	}

	private updateStreaks(dt: number, speed: number) {
		const v = visualSpeed01(speed);
		this.streaks.material.opacity = v * 0.5;
		if (v <= 0) return;
		const move = (40 + 260 * v) * dt;
		const len = 2 + 26 * v * v;
		const a = this.streakPos;
		for (let i = 0; i < a.length; i += 6) {
			const z = a[i + 2] + move;
			if (z > 130) this.respawnStreak(i, z - 260);
			else a[i + 2] = z;
			a[i + 5] = a[i + 2] - len;
		}
		this.streaks.geometry.attributes.position.needsUpdate = true;
	}

	/** A lagging chase camera: it follows the ship's orientation softly, with the optional orbit. */
	private updateCamera(dt: number, quat: Quaternion) {
		this.camQuat.slerp(quat, 1 - Math.exp(-dt * 5));
		if (!this.look.held) {
			this.look.yaw *= Math.exp(-dt * 3);
			this.look.pitch *= Math.exp(-dt * 3);
		}
		this.orbit.setFromEuler(this.euler.set(this.look.pitch, this.look.yaw, 0, 'YXZ'));
		// the ship lives in the camera-aligned frame: turn it by the difference
		this.rel.copy(this.camQuat).invert().multiply(quat);
		this.group.quaternion.copy(this.orbit).invert().multiply(this.rel);
		// pulled back so the ship sits small in the frame; bigger hulls, further back
		const k = (this.camera.aspect < 1 ? 1.55 : 1) * this.camScale;
		this.camera.position.set(0, 7.6 * k, 36 * k);
		this.camera.quaternion.identity();
		this.camera.lookAt(this.tv.set(0, 6.2 * k, -12 * k));
		this.camera.updateMatrixWorld();
		this.viewQuat.copy(this.camQuat).multiply(this.orbit);
	}

	dispose(): void {
		this.inst?.dispose();
		this.streaks.geometry.dispose();
		this.streaks.material.dispose();
		this.envTexture.dispose();
	}
}
