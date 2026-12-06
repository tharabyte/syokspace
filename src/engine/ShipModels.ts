import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * The ships anyone can pick. Models are CC BY 4.0, from Sketchfab (credited in the Controls and
 * credits panel and docs/models/CREDITS.md), shrunk with glTF-Transform.
 * Signed in or not, you choose your ship. What differs is the livery: signed-in pilots carry
 * lights and engines in their own colour and their handle; guests fly with dim white lights.
 */
export type ShipKind = 'kestrel' | 'nemesis' | 'heron' | 'atlas' | 'guardian';

/**
 * Positions are in the ship's own frame once turned: nose towards -Z, tail towards +Z.
 * x and y are fractions of the hull's width and height, z of its length (+0.5 is the tail end).
 */
type At = [x: number, y: number, z: number];

export interface ShipSpec {
  name: string;
  role: string;
  /** length in ship-scene units (2 m each; the camera is framed for about 10) */
  length: number;
  /** turn the model about Y so its nose points along -Z */
  yaw: number;
  /** engine nozzles: position, and radius as a fraction of the length */
  engines: [x: number, y: number, z: number, r: number][];
  /** the port navigation light (red); starboard (green) mirrors it */
  nav: At;
  /** the white strobe */
  strobe: At;
  /** model and author, for the credits */
  credit: string;
}

export const ALL_SHIPS: ShipKind[] = ['kestrel', 'nemesis', 'guardian', 'atlas', 'heron'];

export const SHIPS: Record<ShipKind, ShipSpec> = {
  kestrel: {
    name: 'Kestrel', role: 'Heavy fighter', length: 11, yaw: Math.PI,
    engines: [[-0.325, 0.04, 0.18, 0.03], [0.325, 0.04, 0.18, 0.03], [-0.125, 0.3, 0.12, 0.016], [0.125, 0.3, 0.12, 0.016]],
    nav: [-0.49, -0.25, 0.17], strobe: [0, 0.45, 0.25],
    credit: '"Space Fighter" by Comrade1280',
  },
  nemesis: {
    name: 'Nemesis', role: 'Interceptor', length: 8, yaw: Math.PI / 2,
    engines: [[-0.058, 0.02, 0.37, 0.028], [0.058, 0.02, 0.37, 0.028]],
    nav: [-0.49, 0.1, 0.02], strobe: [0, 0.4, 0.3],
    credit: '"Aegis Nemesis" by Mark Bai',
  },
  guardian: {
    name: 'Guardian', role: 'Explorer', length: 13, yaw: -Math.PI / 2,
    engines: [[-0.415, 0.12, 0.42, 0.04], [0, -0.045, 0.4, 0.046], [0.41, 0.12, 0.42, 0.04]],
    nav: [-0.49, 0.12, 0.1], strobe: [0, 0.5, 0],
    credit: '"TMP Guardian Starfighter" by Robin Butler',
  },
  atlas: {
    name: 'Atlas', role: 'Dropship', length: 11, yaw: Math.PI,
    engines: [[-0.43, -0.03, 0.23, 0.04], [0.43, -0.03, 0.23, 0.04]],
    nav: [-0.49, 0.05, 0], strobe: [0, 0.48, 0.48],
    credit: '"Spaceship" by Thomas Andris',
  },
  heron: {
    name: 'Heron', role: 'Long-range cruiser', length: 16, yaw: Math.PI,
    engines: [[0, 0.3, 0.5, 0.035]],
    nav: [-0.45, 0, -0.2], strobe: [0, 0.45, 0.45],
    credit: '"Space Ship" by Comrade1280',
  },
};

export interface Livery {
  /** lights and engine colour */
  color: THREE.Color;
  /** how strongly the lights glow */
  lights: number;
  /** engine colour, when it differs from the lights */
  engine?: THREE.Color;
}

/** guests: dim white lights and plain blue engines */
export const GUEST_LIVERY: Livery = { color: new THREE.Color(0.8, 0.82, 0.86), lights: 0.45, engine: new THREE.Color(0.5, 0.72, 1) };

export function pilotLivery(hue: number): Livery {
  return { color: new THREE.Color().setHSL(hue / 360, 0.85, 0.62), lights: 1.9 };
}

interface Template { root: THREE.Group; size: THREE.Vector3 }
const cache = new Map<ShipKind, Promise<Template>>();
let loader: GLTFLoader | null = null;

function loadTemplate(kind: ShipKind): Promise<Template> {
  let p = cache.get(kind);
  if (p) return p;
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  p = loader.loadAsync(`${import.meta.env.BASE_URL}models/ships/${kind}.glb`).then((gltf) => {
    const spec = SHIPS[kind];
    const m = gltf.scene;
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats as THREE.MeshStandardMaterial[]) {
        if (mat.map) mat.map.anisotropy = 8;
        mat.envMapIntensity = 1;
        // remember which parts glow (lit panels, engine rings): only those take the pilot's colour
        mat.userData.glows = !!mat.emissiveMap || (mat.emissive && mat.emissive.getHex() !== 0);
      }
    });
    // turn first, then measure, so width, height and length are the ship's own
    const turn = new THREE.Group();
    turn.add(m);
    turn.rotation.y = spec.yaw;
    turn.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(turn);
    const size = box.getSize(new THREE.Vector3());
    const scale = spec.length / size.z;
    turn.scale.setScalar(scale);
    turn.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-scale);
    const root = new THREE.Group();
    root.add(turn);
    return { root, size: size.multiplyScalar(scale) };
  });
  cache.set(kind, p);
  return p;
}

export function preloadShips(kinds: ShipKind[]) {
  for (const k of kinds) loadTemplate(k).catch(() => {});
}

let glowTex: THREE.Texture | null = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.8)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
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
    // a quick shimmer running down the flame
    float flick = 0.86 + 0.14 * sin(vAlong * 26.0 - uTime * 41.0 + uSeed) * sin(uTime * 17.0 + uSeed * 3.0);
    vec3 hot = mix(vec3(1.0, 0.96, 0.9), uColor, smoothstep(0.0, uHot, vAlong + (1.0 - facing) * 0.5));
    gl_FragColor = vec4(hot, clamp(body * flick * uPower, 0.0, 1.0));
  }
`;
let plumeGeo: THREE.BufferGeometry | null = null;
function plumeGeometry() {
  if (plumeGeo) return plumeGeo;
  // a tube along +Z from the nozzle (z = 0, radius 1) to the tip (z = 1, radius 0.3)
  plumeGeo = new THREE.CylinderGeometry(0.3, 1, 1, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  return plumeGeo;
}
function plumeMaterial(hotSpan: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uPower: { value: 0 }, uTime: { value: 0 }, uSeed: { value: Math.random() * 100 }, uHot: { value: hotSpan } },
    vertexShader: plumeVertex, fragmentShader: plumeFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/** One engine: where its nozzle is, its glow, and its flame. */
export interface EngineNozzle {
  /** the nozzle's centre, a child of the ship's root */
  at: THREE.Object3D;
  /** nozzle radius in ship-scene units */
  r: number;
  core: THREE.Sprite;
  halo: THREE.Sprite;
  flame: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  inner: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

export interface ShipInstance {
  kind: ShipKind;
  root: THREE.Group;
  engines: EngineNozzle[];
  radius: number;
  length: number;
  materials: THREE.MeshStandardMaterial[];
  /** width, height, length in ship-scene units */
  size: THREE.Vector3;
  /**
   * Lights and engines, each frame. `thrust` 0..1 is how hard the engines push now; `heat` 0..1
   * is how hot the nozzles still are (it lags behind, so engines that just cut out still glow);
   * `flare` 0..1 is the brief burst when they light.
   */
  update(time: number, thrust: number, heat: number, flare: number, boost: boolean): void;
  setLivery(l: Livery): void;
  dispose(): void;
}

const EMBER = new THREE.Color(1.0, 0.42, 0.16);
const WHITE = new THREE.Color(1, 1, 1);

/** A ship of this kind with its own materials, so each pilot can carry their own colour. */
export async function makeShip(kind: ShipKind, livery: Livery): Promise<ShipInstance> {
  const t = await loadTemplate(kind);
  const spec = SHIPS[kind];
  const root = t.root.clone(true);
  const materials: THREE.MeshStandardMaterial[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map((m) => { const c = (m as THREE.MeshStandardMaterial).clone(); materials.push(c); return c; });
    else { const c = (mesh.material as THREE.MeshStandardMaterial).clone(); materials.push(c); mesh.material = c; }
  });
  const S = t.size;
  const local = ([x, y, z]: At) => new THREE.Vector3(x * S.x, y * S.y, z * S.z);
  const sprite = (color?: number) => new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));

  const engines: EngineNozzle[] = spec.engines.map(([x, y, z, rf]) => {
    const at = new THREE.Object3D();
    at.position.copy(local([x, y, z]));
    const r = rf * spec.length;
    const core = sprite(), halo = sprite();
    const flame = new THREE.Mesh(plumeGeometry(), plumeMaterial(0.55));
    const inner = new THREE.Mesh(plumeGeometry(), plumeMaterial(0.9));
    // the flame starts a touch inside the nozzle so it never shows a gap
    flame.position.z = inner.position.z = -r * 0.3;
    flame.frustumCulled = inner.frustumCulled = false;
    at.add(halo, flame, inner, core);
    root.add(at);
    return { at, r, core, halo, flame, inner };
  });

  // navigation lights: red to port, green to starboard, a white strobe
  const nav = (color: number, p: THREE.Vector3, size: number) => {
    const s = sprite(color);
    s.position.copy(p);
    s.scale.setScalar(size);
    root.add(s);
    return s;
  };
  const u = spec.length / 10;
  const portAt = local(spec.nav);
  const port = nav(0xff3b30, portAt, 0.8 * u);
  const star = nav(0x34ff6a, portAt.clone().setX(-portAt.x), 0.8 * u);
  const strobe = nav(0xffffff, local(spec.strobe), 1.1 * u);
  const phase = Math.random() * 10;
  const engineColor = new THREE.Color();
  const tmp = new THREE.Color();

  const inst: ShipInstance = {
    kind, root, engines, materials, length: spec.length, size: S.clone(),
    radius: Math.max(S.x, spec.length) * 0.46,
    update(time, thrust, heat, flare, boost) {
      const tt = time + phase;
      const steady = 0.55 + 0.2 * Math.sin(tt * 1.7);
      port.material.opacity = steady; star.material.opacity = steady;
      // double flash every 2.4 s
      const c = tt % 2.4;
      const on = c < 0.07 || (c > 0.22 && c < 0.29);
      strobe.material.opacity = on ? 1 : 0;
      strobe.scale.setScalar((on ? 2 : 1) * u);

      const push = thrust * (boost ? 1.35 : 1);
      // the nozzle's colour: the engine colour while it burns; once it cuts out it cools
      // through orange to a dull ember
      const burn = Math.min(1, thrust * 4 + heat * 0.6);
      for (const e of engines) {
        const flick = 1 + (Math.random() - 0.5) * 0.08 * thrust;
        tmp.copy(EMBER).lerp(engineColor, burn).lerp(WHITE, thrust * 0.55);
        e.core.material.color.copy(tmp);
        e.core.material.opacity = Math.min(1, 0.12 + heat * 0.5 + thrust * 0.45 + flare * 0.5);
        e.core.scale.setScalar(e.r * (1.8 + thrust * 0.8 + flare * 1.2) * flick);
        e.halo.material.color.copy(EMBER).lerp(engineColor, burn);
        e.halo.material.opacity = Math.min(1, heat * 0.12 + thrust * 0.22 + flare * 0.35);
        e.halo.scale.setScalar(e.r * (2.6 + thrust * 2.2 + flare * 4));
        // the flame grows with thrust and is gone when the engines are off
        const len = e.r * (2 + push * 13 + flare * 3) * flick;
        const show = push > 0.02 || flare > 0.02;
        e.flame.visible = e.inner.visible = show;
        if (!show) continue;
        e.flame.scale.set(e.r * 0.95, e.r * 0.95, len);
        e.inner.scale.set(e.r * 0.5, e.r * 0.5, len * 0.55);
        for (const [m, p] of [[e.flame, 0.55], [e.inner, 0.95]] as const) {
          m.material.uniforms.uPower.value = (push * 0.9 + flare * 0.6) * p;
          m.material.uniforms.uTime.value = tt;
          m.material.uniforms.uColor.value.copy(engineColor);
        }
      }
    },
    setLivery(l) {
      // only the parts that glow take the colour; plain hull stays as it was painted
      for (const m of materials) {
        if (!m.userData.glows) continue;
        m.emissive.copy(l.color);
        m.emissiveIntensity = l.lights;
      }
      engineColor.copy(l.engine ?? l.color.clone().lerp(new THREE.Color(0.55, 0.75, 1), 0.3));
    },
    dispose() {
      for (const m of materials) m.dispose();
      for (const e of engines) for (const o of [e.core, e.halo, e.flame, e.inner]) o.material.dispose();
      for (const n of [port, star, strobe]) n.material.dispose();
    },
  };
  inst.setLivery(livery);
  inst.update(0, 0, 0, 0, false);
  return inst;
}
