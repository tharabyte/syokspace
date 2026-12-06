// Station models: loaded once per model when first needed and shared by every station using
// it (the geometry and textures; each station has its own lightly tinted materials).
// Models are bundled in static/models/stations/ (docs/credits/), shrunk with meshopt.
import { Box3, Color, Group, Mesh, MeshStandardMaterial, Vector3, type Material } from 'three';
import { gltfLoader } from './shipModel.ts';
import type { StationModelName } from './stations.ts';

/** How far a station's materials lean towards its hue: a light touch, the model stays itself. */
const TINT = 0.18;

/** model url -> the model, centred, its longest side 1 */
const templates = new Map<string, Promise<Group>>();

export function stationModelUrl(model: StationModelName, modelBase: string): string {
	return `${modelBase.replace(/\/+$/, '')}/stations/${model}.glb`;
}

/** The shared model, loaded on the first call; a failed load is tried again on the next. */
export function loadStationModel(model: StationModelName, modelBase: string): Promise<Group> {
	const url = stationModelUrl(model, modelBase);
	let p = templates.get(url);
	if (p) return p;
	p = gltfLoader()
		.loadAsync(url)
		.then((gltf) => {
			const m = gltf.scene;
			const box = new Box3().setFromObject(m);
			const size = box.getSize(new Vector3());
			const scale = 1 / Math.max(size.x, size.y, size.z, 1e-9);
			m.scale.setScalar(scale);
			m.position.copy(box.getCenter(new Vector3())).multiplyScalar(-scale);
			const root = new Group();
			root.add(m);
			return root;
		});
	p.catch(() => templates.delete(url));
	templates.set(url, p);
	return p;
}

export interface StationInstance {
	root: Group;
	dispose(): void;
}

/** A station drawn from a shared model, tinted lightly towards `hue` (0..359). */
export function makeStation(template: Group, hue: number): StationInstance {
	const root = template.clone(true);
	const tint = new Color().setHSL((((hue % 360) + 360) % 360) / 360, 0.6, 0.6);
	const own: Material[] = [];
	const mine = (m: Material) => {
		const c = m.clone();
		if (c instanceof MeshStandardMaterial) c.color.lerp(tint, TINT);
		own.push(c);
		return c;
	};
	root.traverse((o) => {
		if (!(o instanceof Mesh)) return;
		o.material = Array.isArray(o.material)
			? (o.material as Material[]).map(mine)
			: mine(o.material as Material);
	});
	return {
		root,
		dispose() {
			for (const m of own) m.dispose();
		}
	};
}
