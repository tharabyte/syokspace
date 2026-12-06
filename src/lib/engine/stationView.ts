// Stations as you see them: their models in a small scene of their own, drawn over the universe
// and under your ship. The scene's unit is a station's size and its camera sits at the eye, so
// depth stays precise at any distance from the Sun. Only stations within STATION_DRAW_PC are
// drawn; their models load the first time one comes that near.
import {
	DirectionalLight,
	HemisphereLight,
	PerspectiveCamera,
	Scene,
	SRGBColorSpace,
	Color,
	type Quaternion,
	type Texture,
	type Vector3
} from 'three';
import { loadStationModel, makeStation, type StationInstance } from './stationModel.ts';
import { STATION_DRAW_PC, STATION_SIZE_PC, type StationPlace } from './stations.ts';

/** How fast a station turns, radians a second: once in about two and a half minutes. */
const SPIN = 0.04;

interface Item {
	place: StationPlace;
	inst: StationInstance | null;
	state: 'idle' | 'loading' | 'ready' | 'failed' | 'dropped';
}

export class StationView {
	readonly scene = new Scene();
	readonly camera = new PerspectiveCamera(60, 1, 0.01, (STATION_DRAW_PC / STATION_SIZE_PC) * 1.5);
	private items: Item[] = [];
	private readonly light = new DirectionalLight(
		new Color().setRGB(1, 0.945, 0.863, SRGBColorSpace),
		2.2
	);
	private disposed = false;

	constructor(
		private readonly modelBase: string,
		environment: Texture | null
	) {
		this.scene.environment = environment;
		this.scene.environmentIntensity = 0.6;
		this.scene.add(this.light);
		this.scene.add(
			new HemisphereLight(
				new Color().setRGB(0.624, 0.69, 0.91, SRGBColorSpace),
				new Color().setRGB(0.188, 0.208, 0.302, SRGBColorSpace),
				0.9
			)
		);
	}

	/** The stations to draw, replacing the last set; a station kept keeps its model. */
	set(list: readonly StationPlace[]): void {
		const next: Item[] = [];
		for (const place of list) {
			const kept = this.items.find(
				(i) =>
					i.place.key === place.key && i.place.model === place.model && i.place.hue === place.hue
			);
			if (kept) kept.place = place;
			next.push(kept ?? { place, inst: null, state: 'idle' });
		}
		for (const old of this.items) if (!next.includes(old)) this.drop(old);
		this.items = next;
	}

	resize(aspect: number, fov: number): void {
		this.camera.aspect = aspect;
		this.camera.fov = fov;
		this.camera.updateProjectionMatrix();
	}

	/**
	 * Places the stations around the eye (pc from the Sun), seen along `quat`, turned by `time`
	 * (seconds). True when one is drawn.
	 */
	update(eye: Vector3, quat: Quaternion, time: number): boolean {
		this.camera.quaternion.copy(quat);
		this.camera.updateMatrixWorld();
		let any = false;
		let nearest = Infinity;
		for (let j = 0; j < this.items.length; j++) {
			const item = this.items[j];
			const p = item.place.pos;
			const dx = p.x - eye.x;
			const dy = p.y - eye.y;
			const dz = p.z - eye.z;
			const d = Math.hypot(dx, dy, dz);
			const near = d < STATION_DRAW_PC;
			if (near && item.state === 'idle') this.load(item);
			const inst = item.inst;
			if (!inst) continue;
			inst.root.visible = near;
			if (!near) continue;
			any = true;
			inst.root.position.set(dx / STATION_SIZE_PC, dy / STATION_SIZE_PC, dz / STATION_SIZE_PC);
			inst.root.rotation.y = item.place.spin + time * SPIN;
			if (d < nearest) {
				// lit by the star it sits beside
				nearest = d;
				const s = item.place.besidePos;
				this.light.position.set(s.x - p.x, s.y - p.y, s.z - p.z).normalize();
			}
		}
		return any;
	}

	private load(item: Item) {
		item.state = 'loading';
		loadStationModel(item.place.model, this.modelBase).then(
			(template) => {
				if (this.disposed || item.state !== 'loading') return;
				item.inst = makeStation(template, item.place.hue);
				item.inst.root.visible = false;
				this.scene.add(item.inst.root);
				item.state = 'ready';
			},
			(err: unknown) => {
				// without its model a station still has its label
				console.warn(err);
				if (item.state === 'loading') item.state = 'failed';
			}
		);
	}

	private drop(item: Item) {
		if (item.inst) {
			this.scene.remove(item.inst.root);
			item.inst.dispose();
			item.inst = null;
		}
		item.state = 'dropped';
	}

	dispose(): void {
		this.disposed = true;
		for (const item of this.items) this.drop(item);
		this.items = [];
	}
}
