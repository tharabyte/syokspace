import * as THREE from 'three';
import type { PlanetBody, PlanetType } from '../universe/systems';

/**
 * Planets and nearby stars, drawn simply: a flat colour per world with soft shading, faint
 * bands on giants, a plain ring where there is one; stars a bright disc (the bloom pass gives the glow).
 * Positions are worked out in double precision relative to the ship and drawn in kilometres,
 * so they hold steady from 400 AU out or right beside them. Far away, each planet is a dot.
 */

const PC_KM = 3.0856776e13;

const vertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vView = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const planetFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSun;       // direction to the star
  uniform float uBands;    // 0..1: how banded (giants)
  uniform float uSeed;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vLocal;
  void main() {
    vec3 n = normalize(vN);
    float ndl = dot(n, uSun);
    // soft, wrapped light so the night side is a deep tint, not black
    float light = smoothstep(-0.35, 0.6, ndl);
    float band = sin(vLocal.y * (9.0 + uSeed * 6.0) + sin(vLocal.y * 3.0 + uSeed * 4.0) * 1.4);
    vec3 base = uColor * (1.0 + band * 0.09 * uBands);
    vec3 col = mix(base * 0.07, base, light);
    // a thin rim in the planet's own colour on the lit side
    float rim = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 2.5);
    col += uColor * rim * 0.35 * (0.2 + light);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const ringFragment = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vLocal;
  void main() {
    float r = length(vLocal.xy);
    float t = (r - 1.3) / (2.2 - 1.3);
    float a = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.9, 1.0, t)) * (0.55 + 0.25 * sin(t * 40.0));
    gl_FragColor = vec4(uColor, a * 0.6);
    #include <colorspace_fragment>
  }
`;

const starFragment = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float mu = max(dot(normalize(vN), normalize(vView)), 0.0);
    // brighter than white on purpose: the bloom pass turns the excess into the star's glow
    vec3 col = mix(uColor * 0.85, vec3(1.0), smoothstep(0.2, 1.0, mu) * 0.55) * 2.4;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Colours by kind, for worlds without a known look. */
export const PLANET_COLOR: Record<PlanetType, string> = {
  lava: '#e0784a', rocky: '#b9ab9b', desert: '#d9b07a', ocean: '#5f8fd8', temperate: '#6fa7c8', ice: '#d8e4f0', gas: '#d6b98e', 'ice-giant': '#8cc8e0',
};

export interface StarSphere { key: string; pos: THREE.Vector3; radius: number; color: THREE.Color }

interface Drawn { body: PlanetBody; mesh: THREE.Mesh; mat: THREE.ShaderMaterial; spin: number }

function softDot(size: number, stops: [number, number][]) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d')!;
  const h = size / 2;
  const grd = x.createRadialGradient(h, h, 0, h, h, h);
  for (const [at, a] of stops) grd.addColorStop(at, `rgba(255,255,255,${a})`);
  x.fillStyle = grd; x.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

export class PlanetRenderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 1, 1e11);
  private drawn = new Map<string, Drawn>();
  private stars = new Map<string, { s: StarSphere; mesh: THREE.Mesh; mat: THREE.ShaderMaterial }>();
  private dots: THREE.Points;
  private dotPos = new Float32Array(64 * 3);
  private dotCol = new Float32Array(64 * 3);
  private sphere = new THREE.SphereGeometry(1, 64, 48);
  private ringGeo = new THREE.RingGeometry(1.3, 2.2, 96, 1);

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.dotPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.dotCol, 3));
    g.setDrawRange(0, 0);
    this.dots = new THREE.Points(g, new THREE.PointsMaterial({
      size: 7, sizeAttenuation: false, vertexColors: true, map: softDot(32, [[0, 1], [0.35, 0.7], [1, 0]]),
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    }));
    this.dots.frustumCulled = false;
    this.scene.add(this.dots);
  }

  get count() { return this.drawn.size + this.stars.size; }

  /** Nearby stars: a bright disc, solid enough to hide what is behind. */
  setStars(list: StarSphere[]) {
    const keep = new Set(list.map((s) => s.key));
    for (const [k, d] of this.stars) if (!keep.has(k)) { this.scene.remove(d.mesh); d.mat.dispose(); this.stars.delete(k); }
    for (const s of list) {
      if (this.stars.has(s.key)) continue;
      const mat = new THREE.ShaderMaterial({ uniforms: { uColor: { value: s.color.clone() } }, vertexShader: vertex, fragmentShader: starFragment });
      const mesh = new THREE.Mesh(this.sphere, mat);
      mesh.scale.setScalar(s.radius * PC_KM);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.stars.set(s.key, { s, mesh, mat });
    }
  }

  /** The planets to draw now (those of nearby systems). */
  setBodies(list: PlanetBody[]) {
    const keep = new Set(list.map((p) => p.key));
    for (const [k, d] of this.drawn) if (!keep.has(k)) { this.scene.remove(d.mesh); d.mat.dispose(); this.drawn.delete(k); }
    for (const p of list) if (!this.drawn.has(p.key)) this.add(p);
  }

  private add(p: PlanetBody) {
    const color = new THREE.Color(p.def?.color ?? PLANET_COLOR[p.type]);
    const giant = p.type === 'gas' || p.type === 'ice-giant' || p.earthRadii > 3;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: color },
        uSun: { value: new THREE.Vector3(1, 0, 0) },
        uBands: { value: giant ? 1 : 0.15 },
        uSeed: { value: (p.seed % 1000) / 1000 },
      },
      vertexShader: vertex, fragmentShader: planetFragment,
    });
    const R = p.radius * PC_KM;
    const mesh = new THREE.Mesh(this.sphere, mat);
    mesh.scale.setScalar(R);
    const shape = p.def?.shape;
    if (shape) mesh.scale.set(R * shape[0], R * shape[2], R * shape[1]);
    mesh.frustumCulled = false;
    // tilt first, then spin about the tilted axis
    mesh.rotation.order = 'ZYX';
    mesh.rotation.z = p.tilt;
    if (p.rings) {
      const ring = new THREE.Mesh(this.ringGeo, new THREE.ShaderMaterial({
        uniforms: { uColor: { value: color.clone().lerp(new THREE.Color(1, 1, 1), 0.25) } },
        vertexShader: vertex, fragmentShader: ringFragment, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      }));
      ring.rotation.x = -Math.PI / 2;
      ring.frustumCulled = false;
      mesh.add(ring);
    }
    this.scene.add(mesh);
    const spin = p.def ? (2 * Math.PI) / (p.def.day * 3600) * 2000 : 0.02 + (p.seed % 50) / 1000;
    this.drawn.set(p.key, { body: p, mesh, mat, spin });
  }

  /** `ship`: your position (pc, doubles); `cam`: the universe camera; `stars`: host stars, for lighting. */
  update(dt: number, ship: THREE.Vector3, cam: THREE.PerspectiveCamera, stars: Map<string, { pos: THREE.Vector3; color: THREE.Color }>) {
    this.camera.quaternion.copy(cam.quaternion);
    this.camera.position.set(0, 0, 0);
    this.camera.fov = cam.fov; this.camera.aspect = cam.aspect;
    if (cam.view?.enabled) this.camera.setViewOffset(cam.view.fullWidth, cam.view.fullHeight, cam.view.offsetX, cam.view.offsetY, cam.view.width, cam.view.height);
    else this.camera.clearViewOffset();

    let nearest = Infinity, farthest = 1e6, n = 0;
    const rel = new THREE.Vector3();
    for (const d of this.stars.values()) {
      rel.copy(d.s.pos).sub(ship).multiplyScalar(PC_KM);
      d.mesh.position.copy(rel);
      nearest = Math.min(nearest, rel.length() - d.s.radius * PC_KM);
      farthest = Math.max(farthest, rel.length() + d.mesh.scale.x * 2);
    }
    for (const d of this.drawn.values()) {
      const p = d.body;
      rel.copy(p.pos).sub(ship).multiplyScalar(PC_KM);
      d.mesh.position.copy(rel);
      const dist = rel.length();
      nearest = Math.min(nearest, dist - p.radius * PC_KM);
      farthest = Math.max(farthest, dist + d.mesh.scale.x * 3);
      d.mesh.rotation.y += d.spin * dt;
      const host = stars.get(p.host) ?? stars.get('sun');
      if (host) d.mat.uniforms.uSun.value.copy(host.pos).sub(p.pos).normalize();
      // a dot where the sphere is too small to see
      if (n < 64) {
        const dir = rel.clone().normalize().multiplyScalar(1e9);
        this.dotPos.set([dir.x, dir.y, dir.z], n * 3);
        const col = d.mat.uniforms.uColor.value as THREE.Color;
        const px = (p.radius * PC_KM / dist) * 900;
        const fade = THREE.MathUtils.clamp(1 - px / 4, 0, 1) * 0.9;
        this.dotCol.set([col.r * fade, col.g * fade, col.b * fade], n * 3);
        n++;
      }
    }
    this.dots.geometry.setDrawRange(0, n);
    this.dots.geometry.attributes.position.needsUpdate = true;
    this.dots.geometry.attributes.color.needsUpdate = true;
    this.camera.near = THREE.MathUtils.clamp(nearest * 0.3, 0.5, 1e6);
    this.camera.far = farthest * 1.2;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  forEach(fn: (p: PlanetBody) => void) { for (const d of this.drawn.values()) fn(d.body); }
}
