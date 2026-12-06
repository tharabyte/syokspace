// The ships, as models. Models are CC BY 4.0 from Sketchfab (docs/credits/models.md), shrunk
// with glTF-Transform (meshopt). Guests fly the Kestrel with dim white lights.
import {
	AdditiveBlending,
	Box3,
	Color,
	CylinderGeometry,
	DataTexture,
	DoubleSide,
	Group,
	LinearFilter,
	Mesh,
	MeshStandardMaterial,
	Object3D,
	RGBAFormat,
	ShaderMaterial,
	Sprite,
	SpriteMaterial,
	SRGBColorSpace,
	Vector3,
	type BufferGeometry,
	type Material
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export type ShipKind = 'kestrel' | 'nemesis' | 'heron' | 'atlas' | 'guardian';

/** x and y are fractions of the hull's width and height, z of its length (+0.5 is the tail). */
type At = [x: number, y: number, z: number];

export interface ShipSpec {
	/** length in ship-scene units (the chase camera is framed for about 10) */
	length: number;
	/** turn about Y so the nose points along -Z */
	yaw: number;
	/** engine nozzles: position and radius as a share of the length */
	engines: [x: number, y: number, z: number, r: number][];
	/** the port navigation light; starboard mirrors it */
	nav: At;
	strobe: At;
}

export const GUEST_SHIP: ShipKind = 'kestrel';

export const SHIPS: Record<ShipKind, ShipSpec> = {
	kestrel: {
		length: 11,
		yaw: Math.PI,
		engines: [
			[-0.325, 0.04, 0.18, 0.03],
			[0.325, 0.04, 0.18, 0.03],
			[-0.125, 0.3, 0.12, 0.016],
			[0.125, 0.3, 0.12, 0.016]
		],
		nav: [-0.49, -0.25, 0.17],
		strobe: [0, 0.45, 0.25]
	},
	nemesis: {
		length: 8,
		yaw: Math.PI / 2,
		engines: [
			[-0.058, 0.02, 0.37, 0.028],
			[0.058, 0.02, 0.37, 0.028]
		],
		nav: [-0.49, 0.1, 0.02],
		strobe: [0, 0.4, 0.3]
	},
	guardian: {
		length: 13,
		yaw: -Math.PI / 2,
		engines: [
			[-0.415, 0.12, 0.42, 0.04],
			[0, -0.045, 0.4, 0.046],
			[0.41, 0.12, 0.42, 0.04]
		],
		nav: [-0.49, 0.12, 0.1],
		strobe: [0, 0.5, 0]
	},
	atlas: {
		length: 11,
		yaw: Math.PI,
		engines: [
			[-0.43, -0.03, 0.23, 0.04],
			[0.43, -0.03, 0.23, 0.04]
		],
		nav: [-0.49, 0.05, 0],
		strobe: [0, 0.48, 0.48]
	},
	heron: {
		length: 16,
		yaw: Math.PI,
		engines: [[0, 0.3, 0.5, 0.035]],
		nav: [-0.45, 0, -0.2],
		strobe: [0, 0.45, 0.45]
	}
};

export interface Livery {
	/** lights colour */
	color: Color;
	/** how strongly the lit panels glow */
	lights: number;
	/** engine colour */
	engine: Color;
}

// Navigation lights follow the maritime convention (red to port, green to starboard, white
// strobe): physical signal colours, not interface colours.
const NAV_PORT = new Color(1, 0.23, 0.19);
const NAV_STARBOARD = new Color(0.2, 1, 0.42);
const NAV_STROBE = new Color(1, 1, 1);
// A cooling nozzle glows like hot metal.
const EMBER = new Color(1.0, 0.42, 0.16);
const WHITE = new Color(1, 1, 1);

interface Template {
	root: Group;
	size: Vector3;
}
const templates = new Map<string, Promise<Template>>();
let loader: GLTFLoader | null = null;

/** The one glTF loader, with the meshopt decoder every bundled model needs. */
export function gltfLoader(): GLTFLoader {
	loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
	return loader;
}

function loadTemplate(kind: ShipKind, modelBase: string): Promise<Template> {
	const url = `${modelBase.replace(/\/+$/, '')}/ships/${kind}.glb`;
	let p = templates.get(url);
	if (p) return p;
	p = gltfLoader()
		.loadAsync(url)
		.then((gltf) => {
			const spec = SHIPS[kind];
			const m = gltf.scene;
			m.traverse((o) => {
				if (!(o instanceof Mesh)) return;
				const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[];
				for (const mat of mats) {
					if (!(mat instanceof MeshStandardMaterial)) continue;
					if (mat.map) mat.map.anisotropy = 8;
					mat.envMapIntensity = 1;
					// remember which parts glow (lit panels, engine rings): only those take the livery
					mat.userData.glows = !!mat.emissiveMap || mat.emissive.getHex() !== 0;
				}
			});
			// turn first, then measure, so width, height and length are the ship's own
			const turn = new Group();
			turn.add(m);
			turn.rotation.y = spec.yaw;
			turn.updateMatrixWorld(true);
			const box = new Box3().setFromObject(turn);
			const size = box.getSize(new Vector3());
			const scale = spec.length / size.z;
			turn.scale.setScalar(scale);
			turn.position.copy(box.getCenter(new Vector3())).multiplyScalar(-scale);
			const root = new Group();
			root.add(turn);
			return { root, size: size.multiplyScalar(scale) };
		});
	templates.set(url, p);
	return p;
}

let glowTex: DataTexture | null = null;
/** A soft round glow, made in code (no canvas, no colour strings). */
function glowTexture(): DataTexture {
	if (glowTex) return glowTex;
	const n = 64;
	const data = new Uint8Array(n * n * 4);
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) {
			const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
			// the same falloff as a radial gradient through 1, 0.8, 0.22 and 0
			const a =
				r < 0.18
					? 1 - (r / 0.18) * 0.2
					: r < 0.45
						? 0.8 - ((r - 0.18) / 0.27) * 0.58
						: r < 1
							? 0.22 * (1 - (r - 0.45) / 0.55)
							: 0;
			const i = (y * n + x) * 4;
			data[i] = data[i + 1] = data[i + 2] = 255;
			data[i + 3] = Math.round(a * 255);
		}
	glowTex = new DataTexture(data, n, n, RGBAFormat);
	glowTex.colorSpace = SRGBColorSpace;
	glowTex.magFilter = glowTex.minFilter = LinearFilter;
	glowTex.needsUpdate = true;
	return glowTex;
}

// The flame behind a nozzle: an open tube, widest at the nozzle, bright along its middle and
// fading towards the tip and the edges; white-hot near the nozzle, the engine colour further out.
const plumeVertex = /* glsl */ `
	varying float vAlong;
	varying vec3 vN;
	varying vec3 vV;
	void main() {
		vAlong = position.z;
		vec4 mv = modelViewMatrix * vec4(position, 1.0);
		vN = normalize(normalMatrix * normal);
		vV = normalize(-mv.xyz);
		gl_Position = projectionMatrix * mv;
	}
`;
const plumeFragment = /* glsl */ `
	uniform vec3 uColor;
	uniform float uPower;
	uniform float uTime;
	uniform float uSeed;
	uniform float uHot;
	varying float vAlong;
	varying vec3 vN;
	varying vec3 vV;
	void main() {
		float facing = abs(dot(normalize(vN), normalize(vV)));
		float body = pow(facing, 1.6) * pow(1.0 - vAlong, 1.5);
		float flick = 0.86 + 0.14 * sin(vAlong * 26.0 - uTime * 41.0 + uSeed) * sin(uTime * 17.0 + uSeed * 3.0);
		vec3 hot = mix(vec3(1.0, 0.96, 0.9), uColor, smoothstep(0.0, uHot, vAlong + (1.0 - facing) * 0.5));
		gl_FragColor = vec4(hot, clamp(body * flick * uPower, 0.0, 1.0));
	}
`;

let plumeGeo: BufferGeometry | null = null;
function plumeGeometry(): BufferGeometry {
	// a tube along +Z from the nozzle (z = 0, radius 1) to the tip (z = 1, radius 0.3)
	plumeGeo ??= new CylinderGeometry(0.3, 1, 1, 24, 1, true)
		.rotateX(Math.PI / 2)
		.translate(0, 0, 0.5);
	return plumeGeo;
}

function plumeMaterial(hotSpan: number): ShaderMaterial {
	return new ShaderMaterial({
		uniforms: {
			uColor: { value: new Color() },
			uPower: { value: 0 },
			uTime: { value: 0 },
			uSeed: { value: Math.random() * 100 },
			uHot: { value: hotSpan }
		},
		vertexShader: plumeVertex,
		fragmentShader: plumeFragment,
		transparent: true,
		depthWrite: false,
		blending: AdditiveBlending,
		side: DoubleSide
	});
}

interface Nozzle {
	r: number;
	core: Sprite;
	halo: Sprite;
	flame: Mesh<BufferGeometry, ShaderMaterial>;
	inner: Mesh<BufferGeometry, ShaderMaterial>;
}

export interface ShipInstance {
	root: Group;
	radius: number;
	length: number;
	/** width, height, length in ship-scene units */
	size: Vector3;
	/** lights and engines: `thrust` how hard they push now, `heat` how hot the nozzles still are, `flare` the burst on lighting */
	update(time: number, thrust: number, heat: number, flare: number, boost: boolean): void;
	setLivery(l: Livery): void;
	dispose(): void;
}

/** A ship of this kind with its own materials, so its livery is its own. */
export async function makeShip(
	kind: ShipKind,
	livery: Livery,
	modelBase: string
): Promise<ShipInstance> {
	const t = await loadTemplate(kind, modelBase);
	const spec = SHIPS[kind];
	const root = t.root.clone(true);
	const materials: MeshStandardMaterial[] = [];
	const own = (m: Material) => {
		const c = m.clone();
		if (c instanceof MeshStandardMaterial) materials.push(c);
		return c;
	};
	root.traverse((o) => {
		if (!(o instanceof Mesh)) return;
		o.material = Array.isArray(o.material)
			? (o.material as Material[]).map(own)
			: own(o.material as Material);
	});
	const S = t.size;
	const local = ([x, y, z]: At) => new Vector3(x * S.x, y * S.y, z * S.z);
	const sprite = (color?: Color) => {
		const m = new SpriteMaterial({
			map: glowTexture(),
			transparent: true,
			blending: AdditiveBlending,
			depthWrite: false
		});
		if (color) m.color.copy(color);
		return new Sprite(m);
	};

	const nozzles: Nozzle[] = spec.engines.map(([x, y, z, rf]) => {
		const at = new Object3D();
		at.position.copy(local([x, y, z]));
		const r = rf * spec.length;
		const core = sprite();
		const halo = sprite();
		const flame = new Mesh(plumeGeometry(), plumeMaterial(0.55));
		const inner = new Mesh(plumeGeometry(), plumeMaterial(0.9));
		// the flame starts a touch inside the nozzle so it never shows a gap
		flame.position.z = inner.position.z = -r * 0.3;
		flame.frustumCulled = inner.frustumCulled = false;
		at.add(halo, flame, inner, core);
		root.add(at);
		return { r, core, halo, flame, inner };
	});

	const nav = (color: Color, p: Vector3, size: number) => {
		const s = sprite(color);
		s.position.copy(p);
		s.scale.setScalar(size);
		root.add(s);
		return s;
	};
	const u = spec.length / 10;
	const portAt = local(spec.nav);
	const port = nav(NAV_PORT, portAt, 0.8 * u);
	const starboard = nav(NAV_STARBOARD, portAt.clone().setX(-portAt.x), 0.8 * u);
	const strobe = nav(NAV_STROBE, local(spec.strobe), 1.1 * u);
	const phase = Math.random() * 10;
	const engineColor = new Color();
	const tmp = new Color();

	const power = (
		m: Mesh<BufferGeometry, ShaderMaterial>,
		p: number,
		push: number,
		flare: number,
		tt: number
	) => {
		const un = m.material.uniforms;
		un.uPower.value = (push * 0.9 + flare * 0.6) * p;
		un.uTime.value = tt;
		(un.uColor.value as Color).copy(engineColor);
	};

	const inst: ShipInstance = {
		root,
		length: spec.length,
		size: S.clone(),
		radius: Math.max(S.x, spec.length) * 0.46,
		update(time, thrust, heat, flare, boost) {
			const tt = time + phase;
			const steady = 0.55 + 0.2 * Math.sin(tt * 1.7);
			port.material.opacity = steady;
			starboard.material.opacity = steady;
			// double flash every 2.4 s
			const c = tt % 2.4;
			const on = c < 0.07 || (c > 0.22 && c < 0.29);
			strobe.material.opacity = on ? 1 : 0;
			strobe.scale.setScalar((on ? 2 : 1) * u);

			const push = thrust * (boost ? 1.35 : 1);
			// the nozzle burns in the engine colour; once it cuts out it cools through orange
			const burn = Math.min(1, thrust * 4 + heat * 0.6);
			for (let n = 0; n < nozzles.length; n++) {
				const e = nozzles[n];
				const flick = 1 + (Math.random() - 0.5) * 0.08 * thrust;
				tmp
					.copy(EMBER)
					.lerp(engineColor, burn)
					.lerp(WHITE, thrust * 0.55);
				e.core.material.color.copy(tmp);
				e.core.material.opacity = Math.min(1, 0.12 + heat * 0.5 + thrust * 0.45 + flare * 0.5);
				e.core.scale.setScalar(e.r * (1.8 + thrust * 0.8 + flare * 1.2) * flick);
				e.halo.material.color.copy(EMBER).lerp(engineColor, burn);
				e.halo.material.opacity = Math.min(1, heat * 0.12 + thrust * 0.22 + flare * 0.35);
				e.halo.scale.setScalar(e.r * (2.6 + thrust * 2.2 + flare * 4));
				const len = e.r * (2 + push * 13 + flare * 3) * flick;
				const show = push > 0.02 || flare > 0.02;
				e.flame.visible = e.inner.visible = show;
				if (!show) continue;
				e.flame.scale.set(e.r * 0.95, e.r * 0.95, len);
				e.inner.scale.set(e.r * 0.5, e.r * 0.5, len * 0.55);
				power(e.flame, 0.55, push, flare, tt);
				power(e.inner, 0.95, push, flare, tt);
			}
		},
		setLivery(l) {
			// only the parts that glow take the colour; the hull stays as it was painted
			for (const m of materials) {
				if (!m.userData.glows) continue;
				m.emissive.copy(l.color);
				m.emissiveIntensity = l.lights;
			}
			engineColor.copy(l.engine);
		},
		dispose() {
			for (const m of materials) m.dispose();
			for (const e of nozzles)
				for (const o of [e.core, e.halo, e.flame, e.inner]) o.material.dispose();
			for (const n of [port, starboard, strobe]) n.material.dispose();
		}
	};
	inst.setLivery(livery);
	inst.update(0, 0, 0, 0, false);
	return inst;
}
