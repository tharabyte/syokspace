import * as THREE from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { Ship } from './Ship';
import { Travellers, panOf, type TravellerInfo } from './Travellers';
import { fatLineGeometry, fatLineMaterial, type FatLineStyle } from './FatLines';
import { PlanetRenderer, type StarSphere } from './Planets';
import type { PlanetBody } from '../universe/systems';
import type { Livery, ShipKind } from './ShipModels';
import { engineSound, whoosh, impact, engage, arrive, crossing } from '../lib/audio.svelte';
import { bvToRgb, tempToRgb, bvToTemp } from './color';
import {
  cloudFragment, cloudVertex, galaxyFragment, galaxyVertex,
  markerFragment, markerVertex, skyFragment, skyVertex, starFragment, starVertex,
} from './shaders';
import { Universe, type Body } from '../universe/Universe';
import { ProcStars, procKey, type Cell } from '../universe/procStars';
import { ProcGalaxies, toGalaxy, type GalaxyCell, type GalaxySprite } from '../universe/galaxies';
import { buildCloud, density, galaxyKind, type Galaxy } from '../universe/galaxy';
import { Stations, stationArrive } from './Stations';

/** fresh: something new waiting for you there; sealed: every note there is still sealed */
export interface NoteBody { key: string; count: number; mine: boolean; fresh?: boolean; sealed?: boolean; /** a station: its light's hue */ station?: number }

export type DataKind = 'real' | 'mixed' | 'generated' | 'none';

export interface FrameInfo {
  fromSun: number;
  speed: number;
  throttle: number;
  boost: boolean;
  autopilot: string | null;
  near: { key: string; name: string; dist: number } | null;
  region: string;
  regionKey: string | null;
  stars: DataKind;
  galaxies: DataKind;
  travellers: { total: number; signedIn: number };
  following: TravellerInfo | null;
}

const EXPOSURE = 6.9;
const SKY_HOME = 1500;
const REAL_STARS = 600;
const SURVEY = 90e6;

/** Splits doubles into float32 high and low parts for camera-relative drawing. */
function splitInto(hi: Float32Array, lo: Float32Array, i: number, x: number, y: number, z: number) {
  const hx = Math.fround(x), hy = Math.fround(y), hz = Math.fround(z);
  hi[i * 3] = hx; hi[i * 3 + 1] = hy; hi[i * 3 + 2] = hz;
  lo[i * 3] = x - hx; lo[i * 3 + 1] = y - hy; lo[i * 3 + 2] = z - hz;
}

function rteGeometry(n: number) {
  const g = new THREE.BufferGeometry();
  const hi = new Float32Array(n * 3), lo = new Float32Array(n * 3);
  g.setAttribute('position', new THREE.BufferAttribute(hi, 3));
  g.setAttribute('posLow', new THREE.BufferAttribute(lo, 3));
  return { g, hi, lo };
}

/** Galaxy names that are only catalogue numbers; those are labelled only when big on screen. */
const CATALOGUE_CODE = /^(NGC|UGC|UGCA|IC|ESO|PGC|KK|KKH|KKs|KKR|DDO|AGC|LV|dw|HIPASS|HIZSS|SDSS|BTS|LeG|FM|Sc|SMDG|JKB|BK|HS|KDG|MCG|LSBC|CGCG|GR|d\d|[A-Z]+\d)/;

const KIND_CODE = { elliptical: 0, lenticular: 1, spiral: 2, irregular: 3 } as const;

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly ship: Ship;
  readonly universe: Universe;
  private canvas: HTMLCanvasElement;
  private labelLayer: HTMLElement;

  private camHigh = { value: new THREE.Vector3() };
  private camLow = { value: new THREE.Vector3() };
  private pixelRatio = { value: 1 };
  private proj = { value: 800 };

  private starMat: THREE.ShaderMaterial;
  private realStars: THREE.Points;
  private galaxyMat: THREE.ShaderMaterial;
  private realGalaxies: THREE.Points;
  private markerGeo = new THREE.BufferGeometry();
  private markerMat: THREE.ShaderMaterial;
  /**
   * Station markers, kept apart and placed relative to you on the CPU each frame. A station is
   * metres across, tens of parsecs from the Sun: finer than the GPU's split-float trick holds,
   * once a driver reorders the subtraction, so its ring would jump about as you came close.
   */
  private stationMarkerGeo = new THREE.BufferGeometry();
  /** which note bodies are in each marker set, by index in noteBodies */
  private markerIdx: { far: number[]; near: number[] } = { far: [], near: [] };
  private linkLines: THREE.Mesh;
  private lineShared = { uCamHigh: null as unknown as THREE.IUniform, uCamLow: null as unknown as THREE.IUniform, uViewport: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 } };
  private pathLine: THREE.Mesh;
  private journeyLine: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private skyLoadedAt = 0;
  /** resolves once the Milky Way photograph is on the sky */
  readonly skyReady: Promise<void>;

  private procStars = new ProcStars();
  private procGalaxies = new ProcGalaxies();
  private genGalaxies = new Map<string, Galaxy>();
  private genGalaxySprites = new Map<string, GalaxySprite>();
  private clouds = new Map<string, { points: THREE.Points; galaxy: Galaxy; mat: THREE.ShaderMaterial; norm: number }>();
  private nearGalaxies: Galaxy[] = [];

  private noteBodies: (NoteBody & { pos: THREE.Vector3 })[] = [];
  private selected: string | null = null;
  private hovered: string | null = null;
  private labelStars: { key: string; name: string; i: number }[] = [];
  private labelGalaxies: { key: string; name: string; i: number; famous: boolean }[] = [];

  /** reached: the arrival has been announced and the ship is gliding the last stretch */
  private ap: { key: string; pos: THREE.Vector3; arrive: number; done?: () => void; reached?: boolean } | null = null;
  private scale = 0.01;
  private nearest: { key: string; name: string; dist: number; pos: THREE.Vector3; absMag: number; ci: number } | null = null;
  private region = { name: 'Solar System', key: 'mw' as string | null };
  private envAt = 0;

  private keys = new Set<string>();
  private drag: { id: number; x0: number; y0: number; x: number; y: number; moved: number; look: boolean } | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private hoverAt: { x: number; y: number } | null = null;
  private hoverDirty = false;
  private lastHover = 0;

  private labelPool: HTMLDivElement[] = [];
  private clock = new THREE.Clock();
  private vp = new THREE.Matrix4();
  private size = { w: 0, h: 0 };
  private insetTarget = 0;
  private inset = 0;

  onSelect: (key: string | null) => void = () => {};
  onHover: (key: string | null) => void = () => {};
  onFrame: (info: FrameInfo) => void = () => {};
  onInteract: () => void = () => {};
  onAutopilot: (key: string | null) => void = () => {};
  onBump: (who: TravellerInfo, strength: number) => void = () => {};
  onTraveller: (who: TravellerInfo) => void = () => {};
  onFollow: (who: TravellerInfo | null) => void = () => {};
  /** crossing a galaxy's edge: into one, or out into the space between */
  onCrossing: (c: { entering: boolean; name: string; fromSun: number }) => void = () => {};
  private crossT = 99;
  private crossAt = 0;
  private lastGalaxy: { key: string | null; name: string } | null = null;
  /** set by jumps, so landing somewhere far does not play a crossing */
  private quietCross = true;
  private baseFov = 60;
  /** 0..1, eased: how much the view widens with speed */
  private warp = 0;
  /** the brightest generated stars around us, so other galaxies have names you can see */
  private genLabels: { key: string; name: string; pos: THREE.Vector3; rank: number }[] = [];
  private followId: number | null = null;
  get following() { return this.followId; }

  /** Fall in behind another ship and travel with it until you steer away. */
  follow(id: number | null) {
    if (id !== null && !this.travellers.get(id)) return;
    if (id !== null && this.ap) { this.ap = null; this.onAutopilot(null); }
    this.followId = id;
    this.travellers.followId = id;
    this.ship.throttle = 0;
    if (id !== null) engage();
    this.onFollow(id === null ? null : this.travellers.get(id));
  }
  readonly travellers: Travellers;
  private stationsR: Stations;
  /** stations you can see; any other station key gets no label */
  private stationKeys = new Set<string>();
  readonly planets = new PlanetRenderer();
  /** planets of the systems around us right now */
  private activePlanets: PlanetBody[] = [];
  /** solid things near us: planets and star surfaces. The ship cannot pass through them, and they hide what is behind. */
  private obstacles: { key: string; pos: THREE.Vector3; r: number; star: boolean }[] = [];
  private starSpheres: StarSphere[] = [];
  private planetLights = new Map<string, { pos: THREE.Vector3; color: THREE.Color }>();
  private exoHosts: THREE.Points | null = null;
  private exoHostList: { i: number; pos: THREE.Vector3; absMag: number }[] = [];

  layers = { links: true };

  constructor(canvas: HTMLCanvasElement, labelLayer: HTMLElement, universe: Universe) {
    this.canvas = canvas;
    this.labelLayer = labelLayer;
    this.universe = universe;
    const data = universe.stars;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x02030a, 1);
    this.renderer.autoClear = false;
    // tone mapping happens once, at the end of the postprocessing chain (below)
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.pixelRatio.value = this.renderer.getPixelRatio();
    this.camera = new THREE.PerspectiveCamera(60, 1, 1e-6, 1e12);
    this.ship = new Ship(this.renderer);
    this.travellers = new Travellers(this.ship.scene, labelLayer, {
      onPass: (pan, s) => whoosh(pan, s),
      onHit: (s, who, pan) => { impact(s, pan); this.onBump(who, s); },
      onClick: (who) => this.onTraveller(who),
    });
    this.travellers.seedNearby();
    this.stationsR = new Stations(this.ship.scene);

    const rte = () => ({ uCamHigh: this.camHigh, uCamLow: this.camLow });

    // Milky Way photograph, as seen from home. Fades as you leave the neighbourhood.
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: null }, uStrength: { value: 0.0 } },
      vertexShader: skyVertex, fragmentShader: skyFragment,
      side: THREE.BackSide, depthTest: false, depthWrite: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), this.skyMat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.skyReady = new Promise<void>((done) => {
      new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'data/milkyway.jpg', (tex) => {
        tex.colorSpace = THREE.NoColorSpace;
        tex.anisotropy = 4;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        this.skyMat.uniforms.uMap.value = tex;
        this.skyLoadedAt = performance.now();
        done();
      }, undefined, () => done()); // without the photo the sky is still usable
    });

    // Real stars (HYG). Catalogue positions are already float32, so the low part is zero.
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { ...rte(), uPixelRatio: this.pixelRatio, uExposure: { value: EXPOSURE }, uHideNear: { value: 1e-9 } },
      vertexShader: starVertex, fragmentShader: starFragment,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    {
      const N = data.count;
      const { g, hi } = rteGeometry(N);
      const mag = new Float32Array(N), tint = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        hi[i * 3] = data.f32[i * 5]; hi[i * 3 + 1] = data.f32[i * 5 + 1]; hi[i * 3 + 2] = data.f32[i * 5 + 2];
        mag[i] = data.f32[i * 5 + 3];
        tint.set(bvToRgb(data.f32[i * 5 + 4]), i * 3);
      }
      g.setAttribute('absMag', new THREE.BufferAttribute(mag, 1));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      this.realStars = new THREE.Points(g, this.starMat);
      this.realStars.frustumCulled = false;
      this.scene.add(this.realStars);
    }

    // Exoplanet host stars that HYG does not have (mostly faint and far): real stars too.
    if (universe.exo) {
      universe.exo.hosts.forEach((h, i) => { if (h.pos) this.exoHostList.push({ i, pos: new THREE.Vector3(...h.pos), absMag: h.absMag }); });
      const N = this.exoHostList.length;
      const { g, hi, lo } = rteGeometry(N);
      const mag = new Float32Array(N), tint = new Float32Array(N * 3);
      this.exoHostList.forEach((h, k) => {
        splitInto(hi, lo, k, h.pos.x, h.pos.y, h.pos.z);
        mag[k] = h.absMag;
        tint.set(bvToRgb(universe.exoHostStar(h.i)!.ci), k * 3);
      });
      g.setAttribute('absMag', new THREE.BufferAttribute(mag, 1));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      this.exoHosts = new THREE.Points(g, this.starMat);
      this.exoHosts.frustumCulled = false;
      this.scene.add(this.exoHosts);
    }

    // Galaxies: real ones from the catalogues, drawn as oriented sprites.
    this.galaxyMat = new THREE.ShaderMaterial({
      uniforms: { ...rte(), uPixelRatio: this.pixelRatio, uProj: this.proj, uLimit: { value: 5 } },
      vertexShader: galaxyVertex, fragmentShader: galaxyFragment,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    {
      const cat = universe.cat;
      const sprites: GalaxySprite[] = [];
      for (let i = 0; i < cat.count; i++) sprites.push({
        key: `r:${i}`, pos: new THREE.Vector3(cat.f32[i * 7], cat.f32[i * 7 + 1], cat.f32[i * 7 + 2]),
        diameter: cat.f32[i * 7 + 3], type: cat.f32[i * 7 + 4], axisRatio: cat.f32[i * 7 + 5], absK: cat.f32[i * 7 + 6],
        name: '', real: true,
      });
      const mw = universe.milkyWay;
      this.realGalaxies = this.galaxyPoints(sprites, (s, i) => (i < 0 ? mw : toGalaxy(s)), mw);
      this.realGalaxies.renderOrder = -2;
      this.scene.add(this.realGalaxies);
    }

    // links: "these belong together", a cool dotted line, no direction
    this.linkLines = new THREE.Mesh(fatLineGeometry([]), this.lineMaterial(Engine.STYLES.links));
    this.linkLines.frustumCulled = false;
    this.scene.add(this.linkLines);
    this.pathLine = new THREE.Mesh(fatLineGeometry([]), this.lineMaterial({ color: 0x8fe3ff, width: 1.4, glow: 2.4, opacity: 0.5, minPx: 2 }));
    this.pathLine.frustumCulled = false;
    this.scene.add(this.pathLine);
    // the route of a journey along links, as far as you have flown it
    this.journeyLine = new THREE.Mesh(fatLineGeometry([]), this.lineMaterial({ color: 0xe6ecff, width: 1.6, glow: 3, opacity: 0.55, minPx: 2 }));
    this.journeyLine.frustumCulled = false;
    this.scene.add(this.journeyLine);

    this.markerMat = new THREE.ShaderMaterial({
      uniforms: {
        ...rte(), uPixelRatio: this.pixelRatio, uTime: { value: 0 }, uScale: { value: 1 },
        // screen colours, as written (the marker shader converts them to linear itself)
        uColor: { value: new THREE.Color().setHex(0xf3c97a, THREE.LinearSRGBColorSpace) }, uMine: { value: new THREE.Color().setHex(0x8fe3ff, THREE.LinearSRGBColorSpace) },
      },
      vertexShader: markerVertex, fragmentShader: markerFragment,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const markers = new THREE.Points(this.markerGeo, this.markerMat);
    markers.frustumCulled = false;
    markers.renderOrder = 2;
    this.scene.add(markers);
    // the same look for stations, with positions already relative to the camera
    const u = this.markerMat.uniforms;
    const stationMarkers = new THREE.Points(this.stationMarkerGeo, new THREE.ShaderMaterial({
      uniforms: { ...u, uCamHigh: { value: new THREE.Vector3() }, uCamLow: { value: new THREE.Vector3() } },
      vertexShader: markerVertex, fragmentShader: markerFragment,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    stationMarkers.frustumCulled = false;
    stationMarkers.renderOrder = 2;
    this.scene.add(stationMarkers);

    // Generated stars and galaxies stream in and out around the ship.
    this.procStars.onAdd = (c) => this.addStarCell(c);
    this.procStars.onRemove = (c) => { if (c.points) { this.scene.remove(c.points); c.points.geometry.dispose(); } };
    this.procGalaxies.onAdd = (c) => this.addGalaxyCell(c);
    this.procGalaxies.onRemove = (c) => {
      if (c.points) { this.scene.remove(c.points); c.points.geometry.dispose(); }
      for (const s of c.sprites) { this.genGalaxies.delete(s.key); this.genGalaxySprites.delete(s.key); }
    };

    for (const n of data.names) if (n.p) this.labelStars.push({ key: `h:${n.i}`, name: n.i === data.sol ? 'Sun' : n.p, i: n.i });
    for (const [i, name] of Object.entries(universe.cat.names)) this.labelGalaxies.push({ key: `r:${i}`, name, i: +i, famous: !CATALOGUE_CODE.test(name) });

    this.placeAtHome();
    this.bindInput();
    this.setupComposer();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- building ----------

  private lineMaterial(style: FatLineStyle) {
    this.lineShared.uCamHigh = this.camHigh;
    this.lineShared.uCamLow = this.camLow;
    return fatLineMaterial(this.lineShared, style);
  }

  private galaxyPoints(sprites: GalaxySprite[], toG: (s: GalaxySprite, i: number) => Galaxy, extra?: Galaxy) {
    const n = sprites.length + (extra ? 1 : 0);
    const { g, hi, lo } = rteGeometry(n);
    const diam = new Float32Array(n), gnorm = new Float32Array(n * 3), kind = new Float32Array(n), absK = new Float32Array(n), seed = new Float32Array(n);
    const put = (i: number, gal: Galaxy, s: GalaxySprite | null) => {
      const p = s ? s.pos : gal.center;
      splitInto(hi, lo, i, p.x, p.y, p.z);
      diam[i] = s ? s.diameter : gal.radius * 2;
      gnorm.set([gal.normal.x, gal.normal.y, gal.normal.z], i * 3);
      kind[i] = KIND_CODE[galaxyKind(gal.type)];
      absK[i] = s ? s.absK : gal.absK;
      seed[i] = (gal.seed % 1000) / 1000;
    };
    sprites.forEach((s, i) => put(i, toG(s, i), s));
    if (extra) put(n - 1, extra, null);
    g.setAttribute('diam', new THREE.BufferAttribute(diam, 1));
    g.setAttribute('gnorm', new THREE.BufferAttribute(gnorm, 3));
    g.setAttribute('kind', new THREE.BufferAttribute(kind, 1));
    g.setAttribute('absK', new THREE.BufferAttribute(absK, 1));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const pts = new THREE.Points(g, this.galaxyMat);
    pts.frustumCulled = false;
    return pts;
  }

  private addStarCell(c: Cell) {
    const { g, hi, lo } = rteGeometry(c.count);
    const tint = new Float32Array(c.count * 3);
    for (let i = 0; i < c.count; i++) {
      splitInto(hi, lo, i, c.origin.x + c.local[i * 3], c.origin.y + c.local[i * 3 + 1], c.origin.z + c.local[i * 3 + 2]);
      tint.set(bvToRgb(c.ci[i]), i * 3);
    }
    g.setAttribute('absMag', new THREE.BufferAttribute(c.absMag, 1));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    const pts = new THREE.Points(g, this.starMat);
    pts.frustumCulled = false;
    c.points = pts;
    this.scene.add(pts);
  }

  private addGalaxyCell(c: GalaxyCell) {
    const gals = c.sprites.map((s) => {
      const gal = toGalaxy(s);
      this.genGalaxies.set(s.key, gal);
      this.genGalaxySprites.set(s.key, s);
      return gal;
    });
    c.points = this.galaxyPoints(c.sprites, (_, i) => gals[i]);
    c.points.renderOrder = -2;
    this.scene.add(c.points);
  }

  // ---------- public API ----------

  body(key: string): Body | undefined {
    const b = this.universe.body(key);
    if (b) return b;
    const s = this.genGalaxySprites.get(key);
    if (s) {
      const g = this.universe.galaxyBody(s);
      this.universe.known.set(key, g);
      return g;
    }
    return undefined;
  }

  private bornAt = new Map<string, number>();
  private notedBefore: Set<string> | null = null;
  setNoteBodies(list: NoteBody[]) {
    // places that just got their first note spring in
    const t = this.markerMat.uniforms.uTime.value as number;
    if (this.notedBefore) for (const n of list) if (!this.notedBefore.has(n.key)) this.bornAt.set(n.key, t);
    this.notedBefore = new Set(list.map((n) => n.key));
    for (const [k, at] of this.bornAt) if (t - at > 4) this.bornAt.delete(k);
    this.noteBodies = [];
    for (const n of list) {
      const b = this.body(n.key);
      if (b) this.noteBodies.push({ ...n, pos: b.pos });
    }
    const far: number[] = [], near: number[] = [];
    this.noteBodies.forEach((n, i) => (n.station !== undefined ? near : far).push(i));
    this.markerIdx = { far, near };
    this.fillMarkers(this.markerGeo, far);
    this.fillMarkers(this.stationMarkerGeo, near);
    this.placeStationMarkers();
  }

  private fillMarkers(geo: THREE.BufferGeometry, idx: number[]) {
    const N = idx.length;
    const { g, hi, lo } = rteGeometry(N);
    const w = new Float32Array(N), s = new Float32Array(N), born = new Float32Array(N).fill(-1), tint = new Float32Array(N * 3);
    const c = new THREE.Color();
    idx.forEach((i, k) => {
      const n = this.noteBodies[i];
      if (n.station !== undefined) { c.setHSL(n.station / 360, 0.75, 0.66, THREE.LinearSRGBColorSpace); c.toArray(tint, k * 3); }
      born[k] = this.bornAt.get(n.key) ?? -1;
      splitInto(hi, lo, k, n.pos.x, n.pos.y, n.pos.z);
      w[k] = Math.min(1, Math.log2(n.count + 1) / 4);
      s[k] = this.markerState(n);
    });
    geo.dispose();
    for (const name of ['position', 'posLow']) geo.setAttribute(name, g.getAttribute(name));
    geo.setAttribute('weight', new THREE.BufferAttribute(w, 1));
    geo.setAttribute('state', new THREE.BufferAttribute(s, 1));
    geo.setAttribute('born', new THREE.BufferAttribute(born, 1));
    geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  }

  /** Station markers relative to you, worked out in doubles: steady at any distance from the Sun. */
  private placeStationMarkers() {
    const pos = this.stationMarkerGeo.getAttribute('position') as THREE.BufferAttribute | undefined;
    const low = this.stationMarkerGeo.getAttribute('posLow') as THREE.BufferAttribute | undefined;
    if (!pos || !low) return;
    const p = this.ship.pos;
    this.markerIdx.near.forEach((i, k) => {
      const b = this.noteBodies[i].pos;
      pos.setXYZ(k, b.x - p.x, b.y - p.y, b.z - p.z);
      low.setXYZ(k, 0, 0, 0);
    });
    pos.needsUpdate = true;
    low.needsUpdate = true;
  }

  // Link lines. A new line draws itself from the first note to the second, with a
  // bright tip; a line that goes away draws back into the first note and fades.
  private lineSets = {
    links: { pairs: null as [string, string][] | null, drawing: new Set<string>() },
  };
  private lineFx: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t: number; dur: number; dir: 1 | -1; kind: 'links'; key: string; base: number }[] = [];
  private static STYLES = {
    // links: cerulean dots with a soft light travelling from your note to the one it points to
    links: { color: 0x5cc4ea, width: 1.9, glow: 1.3, opacity: 0.55, flow: true, minPx: 3, dash: 6 },
  } satisfies Record<string, FatLineStyle>;

  private seg(a: string, b: string): [THREE.Vector3, THREE.Vector3] | null {
    const pa = this.body(a)?.pos, pb = this.body(b)?.pos;
    return pa && pb ? [pa, pb] : null;
  }

  private rebuildLines(kind: 'links') {
    const set = this.lineSets[kind];
    const segs: [THREE.Vector3, THREE.Vector3][] = [];
    for (const [a, b] of set.pairs ?? []) {
      if (set.drawing.has(`${a}|${b}`)) continue;
      const s = this.seg(a, b);
      if (s) segs.push(s);
    }
    const mesh = this.linkLines;
    mesh.geometry.dispose();
    mesh.geometry = fatLineGeometry(segs);
  }

  private setLineSet(kind: 'links', pairs: [string, string][]) {
    const set = this.lineSets[kind];
    const before = set.pairs;
    set.pairs = pairs;
    if (before) {
      const was = new Set(before.map(([a, b]) => `${a}|${b}`));
      const now = new Set(pairs.map(([a, b]) => `${a}|${b}`));
      for (const [a, b] of pairs) {
        const key = `${a}|${b}`;
        if (was.has(key) || set.drawing.has(key)) continue;
        const s = this.seg(a, b);
        if (!s) continue;
        set.drawing.add(key);
        this.addLineFx(kind, key, s, 1);
      }
      for (const [a, b] of before) {
        const key = `${a}|${b}`;
        if (now.has(key)) continue;
        // still drawing in: just reverse it from where it is
        const live = this.lineFx.find((f) => f.key === key && f.kind === kind && f.dir === 1);
        if (live) { live.dir = -1; live.t = live.dur * (1 - live.t / live.dur); set.drawing.delete(key); continue; }
        const s = this.seg(a, b);
        if (s) this.addLineFx(kind, key, s, -1);
      }
    }
    this.rebuildLines(kind);
  }

  private addLineFx(kind: 'links', key: string, s: [THREE.Vector3, THREE.Vector3], dir: 1 | -1) {
    const style = Engine.STYLES[kind];
    const mat = this.lineMaterial(style);
    const mesh = new THREE.Mesh(fatLineGeometry([s]), mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.lineFx.push({ mesh, mat, t: 0, dur: dir === 1 ? 1.6 : 0.9, dir, kind, key, base: style.opacity });
  }

  private stepLineFx(dt: number) {
    for (let i = this.lineFx.length - 1; i >= 0; i--) {
      const f = this.lineFx[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      const ease = 1 - Math.pow(1 - k, 3);
      const u = f.mat.uniforms;
      f.mesh.visible = this.layers[f.kind];
      if (f.dir === 1) {
        u.uReveal.value = ease;
        u.uHead.value = 1 - THREE.MathUtils.smoothstep(k, 0.85, 1);
        u.uOpacity.value = f.base * (1 + 0.6 * (1 - k));
      } else {
        u.uReveal.value = 1 - ease;
        u.uHead.value = 0.6 * (1 - k);
        u.uOpacity.value = f.base * (1 - k * 0.6);
      }
      if (k >= 1) {
        this.scene.remove(f.mesh); f.mesh.geometry.dispose(); f.mat.dispose();
        this.lineFx.splice(i, 1);
        if (f.dir === 1 && this.lineSets[f.kind].drawing.delete(f.key)) this.rebuildLines(f.kind);
      }
    }
  }

  setLinks(pairs: [string, string][]) { this.setLineSet('links', pairs); }

  setPath(keys: string[], color?: number) {
    if (color !== undefined) (this.pathLine.material as THREE.ShaderMaterial).uniforms.uColor.value.setHex(color, THREE.LinearSRGBColorSpace);
    const pts = keys.map((k) => this.body(k)?.pos).filter((p): p is THREE.Vector3 => !!p);
    this.pathLine.geometry.dispose();
    this.pathLine.geometry = fatLineGeometry(pts.slice(1).map((p, i) => [pts[i], p] as [THREE.Vector3, THREE.Vector3]));
  }

  /** A station's members, each path in its owner's colour; while shown it replaces the single path. */
  private constellations: THREE.Mesh[] = [];
  setConstellations(list: { hue: number; keys: string[] }[]) {
    for (const m of this.constellations) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.constellations = [];
    for (const c of list.slice(0, 30)) {
      const pts = c.keys.map((k) => this.body(k)?.pos).filter((p): p is THREE.Vector3 => !!p);
      if (pts.length < 2) continue;
      const color = new THREE.Color().setHSL(c.hue / 360, 0.7, 0.72).getHex();
      const m = new THREE.Mesh(fatLineGeometry(pts.slice(1).map((p, i) => [pts[i], p] as [THREE.Vector3, THREE.Vector3])), this.lineMaterial({ color, width: 1.2, glow: 2.2, opacity: 0.42, minPx: 1.6 }));
      m.frustumCulled = false;
      this.scene.add(m);
      this.constellations.push(m);
    }
    this.pathLine.visible = this.constellations.length === 0;
  }
  /** for tests: how many member paths are drawn */
  get constellationCount() { return this.constellations.length; }

  setJourney(keys: string[]) {
    const pts = keys.map((k) => this.body(k)?.pos).filter((p): p is THREE.Vector3 => !!p);
    this.journeyLine.geometry.dispose();
    this.journeyLine.geometry = fatLineGeometry(pts.slice(1).map((p, i) => [pts[i], p] as [THREE.Vector3, THREE.Vector3]));
  }

  select(key: string | null) {
    this.selected = key;
    for (const [geo, idx] of [[this.markerGeo, this.markerIdx.far], [this.stationMarkerGeo, this.markerIdx.near]] as const) {
      const attr = geo.getAttribute('state') as THREE.BufferAttribute | undefined;
      if (!attr) continue;
      idx.forEach((i, k) => attr.setX(k, this.markerState(this.noteBodies[i])));
      attr.needsUpdate = true;
    }
  }

  /** Stations you can see: drawn when you are near, labelled, and flown to like any place. */
  setStations(list: { key: string; name: string; hue: number; file: string }[]) {
    this.stationKeys = new Set(list.map((s) => s.key));
    this.stationsR.set(list.flatMap((s) => { const b = this.body(s.key); return b ? [{ ...s, pos: b.pos }] : []; }));
  }

  /** Members at a gathering fly around the station while you are there; `key` null ends it. */
  private gatherKey: string | null = null;
  private gatherPeople: { name: string; handle: string; hue: number }[] = [];
  gatherAt(key: string | null, people: { name: string; handle: string; hue: number }[]) {
    this.gatherKey = key;
    this.gatherPeople = people;
    if (!key) this.travellers.gather([], null);
  }
  /** for tests: gathered ships and how far each is from the station */
  gatherInfo() {
    const at = this.gatherKey ? this.stationsR.offset(this.gatherKey) : null;
    return { key: this.gatherKey, ships: this.travellers.gathered.map((s) => ({ handle: s.handle, fromStation: at ? Math.round(s.pos.distanceTo(at)) : -1 })) };
  }

  /** 0 plain, 1 open now, 2 yours, 3 something new for you, 4 sealed, 5 a station, 6 the open station */
  private markerState(n: NoteBody) {
    if (n.station !== undefined) return n.key === this.selected ? 6 : 5;
    if (n.key === this.selected) return 1;
    if (n.fresh) return 3;
    if (n.mine) return 2;
    return n.sealed ? 4 : 0;
  }

  /** How close the autopilot stops: far enough to see the thing whole. */
  arriveDistance(b: Body) {
    if (b.kind === 'galaxy') return Math.max(800, b.diameter / 2) * 2.6;
    if (b.kind === 'planet') return b.radius * (b.rings ? 5.5 : 3.6);
    if (b.kind === 'station') return stationArrive(b.pos);
    if (b.kind !== 'star') return 0.001;
    return THREE.MathUtils.clamp(0.0035 * Math.pow(Math.max(b.lum, 0.01), 0.25), 0.0012, 0.08);
  }

  distanceTo(key: string) {
    const b = this.body(key);
    return b ? b.pos.distanceTo(this.ship.pos) : Infinity;
  }

  isAt(key: string) {
    const b = this.body(key);
    if (!b) return false;
    return !this.autopilot && b.pos.distanceTo(this.ship.pos) < this.arriveDistance(b) * 1.6;
  }

  get autopilot() { return this.ap && !this.ap.reached ? this.ap.key : null; }

  flyTo(key: string, opts: { done?: () => void } = {}) {
    const b = this.body(key);
    if (!b) return;
    if (this.followId !== null) this.follow(null);
    this.ap = { key, pos: b.pos.clone(), arrive: this.arriveDistance(b), done: opts.done };
    this.ship.throttle = 0;
    engage();
    this.onAutopilot(key);
  }

  /** Be there now, no flight: for shared links. Stands on the home side of it, looking at it. */
  jumpTo(key: string) {
    const b = this.body(key);
    if (!b) return false;
    this.stop();
    this.ship.speed = 0;
    const away = b.pos.lengthSq() > 1e-18 ? b.pos.clone().normalize() : this.raDec(84, -1).negate();
    const side = new THREE.Vector3().crossVectors(away, new THREE.Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    const off = away.clone().negate().addScaledVector(side.normalize(), 0.35).normalize();
    this.ship.pos.copy(b.pos).addScaledVector(off, this.arriveDistance(b));
    this.ship.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), b.pos.clone().sub(this.ship.pos).normalize(), new THREE.Vector3(0, 1, 0)));
    this.envAt = 0;
    this.quietCross = true;
    arrive();
    return true;
  }

  stop() {
    if (this.ap) { this.ap = null; this.onAutopilot(null); }
    if (this.followId !== null) this.follow(null);
    this.ship.throttle = 0;
  }

  setRightInset(px: number) { this.insetTarget = px; }

  /** Your own hull: the guest courier, or your chosen ship in your colour once signed in. */
  setPlayerShip(kind: ShipKind, livery: Livery) { return this.ship.setShip(kind, livery); }

  /** Compiles every shader and draws a few frames, so the first look is smooth. */
  async warmUp() {
    const r = this.renderer;
    await Promise.all([
      r.compileAsync(this.scene, this.camera),
      r.compileAsync(this.planets.scene, this.planets.camera),
      r.compileAsync(this.ship.scene, this.ship.camera),
    ]);
    for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(() => done(null)));
  }

  // ---------- internals ----------

  /** Just outside the Solar System, facing Orion, with the Sun off the right wing. */
  private placeAtHome() {
    const dir = this.raDec(84, -1);
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(dir, up).normalize();
    // about 70 AU out, just past Neptune, so the planets spread across the sky
    this.ship.pos.copy(dir).multiplyScalar(-0.00027).addScaledVector(right, -0.0002).addScaledVector(up, -0.00004);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, up);
    this.ship.quat.setFromRotationMatrix(m);
  }

  private raDec(raDeg: number, decDeg: number) {
    const ra = THREE.MathUtils.degToRad(raDeg), dec = THREE.MathUtils.degToRad(decDeg);
    return new THREE.Vector3(Math.cos(dec) * Math.cos(ra), Math.sin(dec), -Math.cos(dec) * Math.sin(ra));
  }

  // The three layers (universe, nearby planets, your ship) render one over the other into
  // one buffer through pmndrs/postprocessing, which adds bloom and tone mapping at the end.
  private composer!: EffectComposer;
  private planetPass!: RenderPass;
  private shipPass!: RenderPass;
  private setupComposer() {
    this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: Math.min(4, this.renderer.capabilities.maxSamples) });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.planetPass = new RenderPass(this.planets.scene, this.planets.camera);
    this.planetPass.clearPass.color = false; // keep the universe, clear depth only
    this.composer.addPass(this.planetPass);
    this.shipPass = new RenderPass(this.ship.scene, this.ship.camera);
    this.shipPass.clearPass.color = false;
    this.composer.addPass(this.shipPass);
    const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.92, luminanceSmoothing: 0.08, intensity: 0.9, radius: 0.7 });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
    this.composer.addPass(new EffectPass(this.camera, bloom, tone));
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w !== this.size.w || h !== this.size.h) {
      this.size = { w, h };
      this.renderer.setSize(w, h, false);
      this.composer.setSize(w, h, false);
    }
    const fov = w < 700 ? 70 : 60;
    this.baseFov = fov;
    this.camera.aspect = w / h;
    this.camera.fov = fov;
    this.ship.resize(w / h, fov);
    this.ship.setViewport(h);
    this.proj.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    this.lineShared.uViewport.value.set(w, h);
    this.applyInset();
  }

  private applyInset() {
    const { w, h } = this.size;
    for (const cam of [this.camera, this.ship.camera]) {
      if (this.inset > 0.5 && w >= 720) cam.setViewOffset(w, h, this.inset / 2, 0, w, h);
      else cam.clearViewOffset();
      cam.updateProjectionMatrix();
    }
  }

  private typing() {
    // typing, or a dialog is open over the sky: the keys are not for the ship
    if (document.querySelector('[data-dialog-content], [data-alert-dialog-content]')) return true;
    const a = document.activeElement as HTMLElement | null;
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
  }

  private takeControl() {
    if (this.ap) { this.ap = null; this.onAutopilot(null); }
  }

  private bindInput() {
    const c = this.canvas;
    const FLIGHT = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']);
    window.addEventListener('keydown', (e) => {
      if (this.typing() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!FLIGHT.has(e.code)) return;
      e.preventDefault();
      if (e.code === 'Space') { this.stop(); return; }
      if (!e.code.startsWith('Shift')) this.takeControl();
      this.keys.add(e.code);
      this.onInteract();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.onInteract();
      if (e.pointerType === 'touch') {
        this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touches.size === 2) { this.drag = null; this.pinch = this.pinchSpan(); this.ship.input.yaw = this.ship.input.pitch = 0; return; }
      }
      if (this.drag) return;
      this.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: 0, look: e.button === 2 };
      if (this.drag.look) this.ship.look.held = true;
    });
    c.addEventListener('pointermove', (e) => {
      const t = this.touches.get(e.pointerId);
      if (t) { t.x = e.clientX; t.y = e.clientY; }
      if (this.touches.size === 2) {
        const d = this.pinchSpan();
        if (this.pinch > 0) {
          this.takeControl();
          this.ship.throttle = THREE.MathUtils.clamp(this.ship.throttle + Math.log(d / this.pinch) * 0.9, 0, 1);
        }
        this.pinch = d;
        return;
      }
      const dr = this.drag;
      if (!dr || dr.id !== e.pointerId) {
        if (!dr) { this.hoverAt = { x: e.clientX, y: e.clientY }; this.hoverDirty = true; }
        return;
      }
      const dx = e.clientX - dr.x, dy = e.clientY - dr.y;
      dr.moved += Math.abs(dx) + Math.abs(dy);
      dr.x = e.clientX; dr.y = e.clientY;
      if (dr.look) {
        this.ship.look.yaw = THREE.MathUtils.clamp(this.ship.look.yaw - dx * 0.006, -Math.PI, Math.PI);
        this.ship.look.pitch = THREE.MathUtils.clamp(this.ship.look.pitch - dy * 0.006, -1.2, 1.2);
      } else if (dr.moved > 6) {
        this.takeControl();
        this.setHover(null);
        // a virtual stick: how far you drag from where you pressed sets the turn rate
        const r = Math.min(this.size.w, this.size.h) * 0.22;
        const sx = THREE.MathUtils.clamp((dr.x - dr.x0) / r, -1, 1), sy = THREE.MathUtils.clamp((dr.y - dr.y0) / r, -1, 1);
        this.ship.input.yaw = Math.sign(sx) * sx * sx;
        this.ship.input.pitch = -Math.sign(sy) * sy * sy;
      }
    });
    const end = (e: PointerEvent) => {
      this.touches.delete(e.pointerId);
      if (this.touches.size < 2) this.pinch = 0;
      const dr = this.drag;
      if (!dr || dr.id !== e.pointerId) return;
      this.drag = null;
      this.ship.input.yaw = 0; this.ship.input.pitch = 0;
      this.ship.look.held = false;
      if (e.type === 'pointerup' && dr.moved < 6 && !dr.look) this.onSelect(this.pick(e.clientX, e.clientY, true));
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { this.hoverAt = null; this.setHover(null); });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.takeControl();
      const unit = e.deltaMode === 1 ? 16 : 1;
      this.ship.throttle = THREE.MathUtils.clamp(this.ship.throttle - e.deltaY * unit * (e.ctrlKey ? 0.006 : 0.0011), 0, 1);
      this.onInteract();
    }, { passive: false });
  }

  private pinchSpan() {
    const [a, b] = [...this.touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private setHover(key: string | null) {
    if (key === this.hovered) return;
    this.hovered = key;
    this.canvas.style.cursor = key === null ? 'crosshair' : 'pointer';
    this.onHover(key);
  }

  /** Where a point in the universe lands on screen, or null if behind the camera. */
  private projector() {
    const m = this.vp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    const w = this.size.w, h = this.size.h;
    const o = this.ship.pos;
    const out = { x: 0, y: 0, d: 0 };
    return (x: number, y: number, z: number) => {
      const rx = x - o.x, ry = y - o.y, rz = z - o.z;
      const cw = m[3] * rx + m[7] * ry + m[11] * rz + m[15];
      if (cw <= 0) return null;
      out.x = ((m[0] * rx + m[4] * ry + m[8] * rz + m[12]) / cw * 0.5 + 0.5) * w;
      out.y = (-(m[1] * rx + m[5] * ry + m[9] * rz + m[13]) / cw * 0.5 + 0.5) * h;
      out.d = Math.sqrt(rx * rx + ry * ry + rz * rz);
      return out;
    };
  }

  /** The star or galaxy nearest the pointer. Things with notes and bright things win ties. */
  pick(cx: number, cy: number, generous = false): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const px = cx - rect.left, py = cy - rect.top;
    const P = this.projector();
    const limit = EXPOSURE + 2.3;
    let best: string | null = null, bestScore = Infinity;
    let bestGen: { cell: Cell; i: number } | null = null;
    const R = generous ? 14 : 10;

    const consider = (x: number, y: number, z: number, absMag: number, radius: number, bonus: number): number | null => {
      const p = P(x, y, z);
      if (!p) return null;
      const dx = p.x - px, dy = p.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 > radius * radius) return null;
      const app = absMag + 5 * Math.log10(Math.max(p.d, 1e-9)) - 5;
      if (app > limit && bonus === 0) return null;
      return Math.sqrt(d2) + app * 1.6 - bonus;
    };

    for (const n of this.noteBodies) {
      const b = this.body(n.key);
      if (!b) continue;
      const mag = b.kind === 'star' ? b.absMag : -30;
      const s = consider(n.pos.x, n.pos.y, n.pos.z, mag, generous ? 26 : 20, 18);
      if (s !== null && s < bestScore) { bestScore = s; best = n.key; }
    }
    // planets nearby: easy to hit, whatever their size on screen
    for (const pl of this.activePlanets) {
      const sp = P(pl.pos.x, pl.pos.y, pl.pos.z);
      if (!sp) continue;
      const rpx = (pl.radius / sp.d) * this.proj.value;
      const dd = Math.hypot(sp.x - px, sp.y - py);
      if (dd > Math.max(R + 4, rpx * 1.1)) continue;
      const s = dd - 30;
      if (s < bestScore) { bestScore = s; best = pl.key; bestGen = null; }
    }
    for (const h of this.exoHostList) {
      const s = consider(h.pos.x, h.pos.y, h.pos.z, h.absMag, R, 0);
      if (s !== null && s < bestScore) { bestScore = s; best = `x:${h.i}`; bestGen = null; }
    }
    const f = this.universe.stars.f32;
    if (this.realStars.visible) {
      for (let i = 0; i < this.universe.stars.count; i++) {
        const s = consider(f[i * 5], f[i * 5 + 1], f[i * 5 + 2], f[i * 5 + 3], R, 0);
        if (s !== null && s < bestScore) { bestScore = s; best = `h:${i}`; bestGen = null; }
      }
    }
    for (const c of this.procStars.cells.values()) {
      if (!c.count) continue;
      for (let i = 0; i < c.count; i++) {
        const s = consider(c.origin.x + c.local[i * 3], c.origin.y + c.local[i * 3 + 1], c.origin.z + c.local[i * 3 + 2], c.absMag[i], R, 0);
        if (s !== null && s < bestScore) { bestScore = s; best = procKey(c, i); bestGen = { cell: c, i }; }
      }
    }
    // galaxies: bright enough to see, under the pointer, scored like a faint star
    const lim = this.galaxyMat.uniforms.uLimit.value as number;
    const galaxy = (key: string, pos: THREE.Vector3, diam: number, absK: number) => {
      const p = P(pos.x, pos.y, pos.z);
      if (!p || p.d < diam * 1.2) return;
      const pxSize = (diam / p.d) * this.proj.value;
      const app = absK + 5 * Math.log10(p.d / 10);
      if (app > lim) return;
      const dx = p.x - px, dy = p.y - py;
      const r = Math.max(R, pxSize * 0.5);
      if (dx * dx + dy * dy > r * r) return;
      const s = Math.hypot(dx, dy) * (pxSize > 30 ? 0.3 : 1) + 2 + (app - lim) * 0.5;
      if (s < bestScore) { bestScore = s; best = key; bestGen = null; }
    };
    const cat = this.universe.cat.f32;
    const v = new THREE.Vector3();
    for (let i = 0; i < this.universe.cat.count; i++) galaxy(`r:${i}`, v.set(cat[i * 7], cat[i * 7 + 1], cat[i * 7 + 2]), cat[i * 7 + 3], cat[i * 7 + 6]);
    for (const s of this.genGalaxySprites.values()) galaxy(s.key, s.pos, s.diameter, s.absK);
    const mw = this.universe.milkyWay;
    galaxy('mw', mw.center, mw.radius * 2, mw.absK);

    if (best && bestGen && best === procKey(bestGen.cell, bestGen.i)) {
      const c = bestGen.cell, i = bestGen.i;
      const pos = new THREE.Vector3(c.local[i * 3], c.local[i * 3 + 1], c.local[i * 3 + 2]).add(c.origin);
      this.universe.generatedStar(best, pos, c.absMag[i], c.ci[i], c.galaxy);
    }
    return best;
  }

  // ---------- the frame ----------

  private frame() {
    const now = performance.now();
    const dt = Math.min(0.05, this.clock.getDelta());
    const ship = this.ship;
    this.markerMat.uniforms.uTime.value += dt;
    this.lineShared.uTime.value += dt;
    this.stepLineFx(dt);

    if (now - this.envAt > 120) { this.envAt = now; this.surroundings(); }

    // controls
    const k = this.keys;
    if (k.has('KeyW')) ship.throttle = Math.min(1, ship.throttle + dt * 0.55);
    if (k.has('KeyS')) ship.throttle = Math.max(0, ship.throttle - dt * 0.75);
    if (!this.drag) {
      ship.input.yaw = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      ship.input.pitch = (k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0);
    }
    ship.input.roll = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
    ship.boost = k.has('ShiftLeft') || k.has('ShiftRight');

    // steering or throttling breaks formation
    if (this.followId !== null && (ship.input.yaw || ship.input.pitch || k.has('KeyW') || k.has('KeyS') || ship.boost)) this.follow(null);
    const leader = this.followId !== null ? this.travellers.state(this.followId) : null;
    if (this.followId !== null && !leader) this.follow(null);

    const prevPos = ship.pos.clone();
    if (leader) {
      // sit a few lengths behind and a little above the leader, matching its heading and speed
      const fwdL = new THREE.Vector3(0, 0, -1).applyQuaternion(leader.quat);
      const upL = new THREE.Vector3(0, 1, 0).applyQuaternion(leader.quat);
      const want = fwdL.multiplyScalar((leader.length + ship.length) * 1.9).addScaledVector(upL, -ship.length * 0.35);
      const err = want.sub(leader.pos);
      this.travellers.nudge(this.followId!, err.multiplyScalar(1 - Math.exp(-dt * 0.9)));
      // the leader's cruise, turned back into a real speed through the universe
      const pc = Math.pow(10, (leader.speed / 260) * 6 - 7);
      ship.update(dt, pc, { floor: pc * 0.2, rate: 2, face: leader.quat, thrust: 0.55 });
    } else if (this.ap) {
      const ap = this.ap;
      const to = ap.pos.clone().sub(ship.pos);
      const dist = to.length();
      const remaining = dist - ap.arrive;
      // Arriving is a glide, not a stop: the speed follows the distance left, so it eases
      // down over a few seconds. The arrival is announced a little before the end, and the
      // ship keeps drifting in until it settles.
      if (!ap.reached && remaining <= ap.arrive * 0.06) {
        ap.reached = true;
        this.onAutopilot(null);
        arrive();
        ap.done?.();
      }
      if (ap.reached && (remaining <= ap.arrive * 0.003 || ship.speed <= 0)) {
        this.ap = null;
        ship.update(dt, 0, { thrust: 0 });
      } else if (ap.reached) {
        // the last stretch: no more turning, just the glide
        ship.update(dt, Math.max(0, remaining) * 0.9, { brake: 2.4, thrust: 0.05 });
      } else {
        const route = this.detour(ap.pos, ap.key);
        to.copy(route.aim).sub(ship.pos).normalize();
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(ship.quat);
        const face = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), to, up));
        const align = ship.forward().dot(to);
        // speed follows the distance left (0.9 per second), and braking is gentle (about 2.4
        // per second); braking from cruise covers well under the distance left, so no overshoot
        const go = Math.min(remaining * 0.8, route.cap);
        const want = align > 0.995 ? go * 1.15 : align > 0.9 ? go * 0.02 * (align - 0.9) * 10 : 0;
        const slowing = want < ship.speed;
        ship.update(dt, want, { floor: Math.min(this.scale * 0.3, remaining * 0.05), rate: 2.4, brake: 2.4, face, thrust: slowing ? 0.3 : want > 0 ? 0.85 : 0.1 });
      }
    } else {
      const want = ship.throttle * ship.throttle * this.scale * 0.9 * (ship.boost ? 4 : 1);
      this.avoidAhead(dt);
      ship.update(dt, want, { thrust: ship.throttle });
    }
    this.collide(prevPos);

    // other travellers fly through a bubble around you, in ship-scene units
    const vis = ship.speed > 0 ? THREE.MathUtils.clamp((Math.log10(ship.speed) + 7) / 6, 0, 1) : 0;
    this.stationsR.update(dt, ship.pos, ship.viewQuat);
    // stations are solid: you stop at the hull and slide along it
    const touch = this.stationsR.keepOut(prevPos, ship.pos, ship.radius * 0.8);
    if (touch) this.touchStation(touch, dt);
    this.bumpWait = Math.max(0, this.bumpWait - dt);
    // once the station is drawn, its gathering's ships arrive around it
    if (this.gatherKey) { const at = this.stationsR.offset(this.gatherKey); if (at) this.travellers.gather(this.gatherPeople, at, this.stationsR.radius(this.gatherKey) ?? 120); }
    // near a station drawn true to size, other ships move with your real speed, so they keep their place beside it
    const solids = this.stationsR.spheres();
    const near = solids.reduce<(typeof solids)[number] | null>((a, s) => (s.c.length() < 2900 && (!a || s.c.length() < a.c.length()) ? s : a), null);
    this.travellers.update(dt, {
      quat: ship.quat, speed: near ? ship.speed / near.unit : vis * 260, radius: ship.radius * 0.8, view: ship.viewQuat, hit: (d, s) => ship.hit(d, s),
      solids, hull: (p, r) => this.stationsR.pushOut(p, r),
    });
    engineSound(ship.thrustLevel, vis, ship.boost);

    // The view widens a little at speed and relaxes as you slow, so arriving reads as slowing
    // down. Crossing a galaxy's edge widens it more for a moment, as if pushing through.
    const warpTo = vis * vis;
    this.warp += (warpTo - this.warp) * (1 - Math.exp(-dt * (warpTo < this.warp ? 0.9 : 1.6)));
    let crossK = 0;
    if (this.crossT < 3.5) {
      this.crossT += dt;
      crossK = this.crossT < 0.6 ? THREE.MathUtils.smoothstep(this.crossT, 0, 0.6) : 1 - THREE.MathUtils.smoothstep(this.crossT, 0.6, 3.5);
    }
    const fov = this.baseFov + 7 * this.warp + 16 * crossK;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.ship.resize(this.camera.aspect, fov);
      this.proj.value = this.size.h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    }

    // universe camera: at the ship, looking where the chase camera looks
    this.camera.position.set(0, 0, 0);
    this.camera.quaternion.copy(ship.viewQuat).multiply(ship.camera.quaternion);
    this.camera.updateMatrixWorld();
    const p = ship.pos;
    const hx = Math.fround(p.x), hy = Math.fround(p.y), hz = Math.fround(p.z);
    this.camHigh.value.set(hx, hy, hz);
    this.camLow.value.set(p.x - hx, p.y - hy, p.z - hz);
    this.placeStationMarkers();

    // stream generated stars and galaxies
    this.procStars.update(p, this.nearGalaxies, 2.5);
    this.procGalaxies.update(p, 1.5);

    // clouds follow their galaxies
    for (const c of this.clouds.values()) {
      c.points.position.copy(c.galaxy.center).sub(p);
      const d = c.points.position.length(), diam = c.galaxy.radius * 2;
      let b = 1 - THREE.MathUtils.smoothstep(d, diam * 3.2, diam * 4.4);
      if (c.galaxy.key === 'mw') b *= THREE.MathUtils.smoothstep(p.length(), 300, 2500);
      // from inside, the many big nearby blobs overlap: keep them faint so they read as a band
      const inside = THREE.MathUtils.smoothstep(d / c.galaxy.radius, 0.7, 2.2);
      c.mat.uniforms.uBright.value = b * (0.16 + 0.49 * inside) * c.norm;
      c.points.visible = b > 0.003;
    }

    const fromSun = p.length();
    if (this.skyLoadedAt) {
      const fadeIn = Math.min(1, (now - this.skyLoadedAt) / 1800);
      this.skyMat.uniforms.uStrength.value = 0.85 * fadeIn * (1 - THREE.MathUtils.smoothstep(fromSun, 150, SKY_HOME));
    }
    const fromMw = p.distanceTo(this.universe.milkyWay.center);
    this.galaxyMat.uniforms.uLimit.value = 4.5 + 7.5 * THREE.MathUtils.smoothstep(fromMw, 16000, 90000);
    this.realStars.visible = fromSun < 80000;
    this.linkLines.visible = this.layers.links;

    const target = this.size.w >= 720 ? this.insetTarget : 0;
    if (Math.abs(this.inset - target) > 0.5) { this.inset += (target - this.inset) * 0.12; this.applyInset(); }
    else if (this.inset !== target) { this.inset = target; this.applyInset(); }

    if (this.hoverAt && this.hoverDirty && now - this.lastHover > 90 && !this.drag) {
      this.lastHover = now;
      this.hoverDirty = false;
      this.setHover(this.pick(this.hoverAt.x, this.hoverAt.y));
    }

    const planetsHere = this.planets.count > 0;
    if (planetsHere) this.planets.update(dt, ship.pos, this.camera, this.planetLights);
    this.planetPass.enabled = planetsHere;
    this.shipPass.enabled = ship.ready;
    this.composer.render(dt);
    this.updateLabels();
    this.travellers.updateLabels(ship.camera, this.size.w, this.size.h);

    const inGalaxy = this.region.key !== null;
    this.onFrame({
      fromSun,
      speed: ship.speed,
      throttle: ship.throttle,
      boost: ship.boost,
      autopilot: this.autopilot,
      following: leader && this.followId !== null ? this.travellers.get(this.followId) : null,
      near: this.nearest && this.nearest.dist < 0.25 ? { key: this.nearest.key, name: this.nearest.name, dist: this.nearest.dist } : null,
      region: this.region.name,
      regionKey: this.region.key,
      stars: !inGalaxy ? 'none' : this.region.key !== 'mw' ? 'generated' : fromSun < REAL_STARS ? 'real' : fromSun < 900 ? 'mixed' : 'generated',
      galaxies: p.length() < SURVEY ? 'real' : p.length() < 170e6 ? 'mixed' : 'generated',
      travellers: { total: this.travellers.count, signedIn: this.travellers.signedIn },
    });
  }

  /** Slow-changing state around the ship: which galaxies are near, how fast to go, what to light the ship with. */
  private surroundings() {
    const p = this.ship.pos;
    const u = this.universe;

    // galaxies whose stars could be around us
    const near: Galaxy[] = [u.milkyWay];
    const cat = u.cat.f32;
    for (let i = 0; i < u.cat.count; i++) {
      const dx = cat[i * 7] - p.x, dy = cat[i * 7 + 1] - p.y, dz = cat[i * 7 + 2] - p.z;
      const lim = Math.max(800, cat[i * 7 + 3] / 2) * 1.35 + 3000;
      if (dx * dx + dy * dy + dz * dz < lim * lim) near.push(u.galaxyFor(`r:${i}`)!);
    }
    for (const g of this.genGalaxies.values()) if (g.center.distanceTo(p) < g.radius * 1.35 + 3000) near.push(g);
    this.nearGalaxies = near;

    // which galaxy we are in, if any
    let inside: Galaxy | null = null, best = 1e-6;
    for (const g of near) { const d = density(g, p); if (d > best) { best = d; inside = g; } }
    let nearestGal: { name: string; d: number } | null = null;
    if (!inside) {
      const consider = (name: string, pos: THREE.Vector3, r: number) => {
        const d = pos.distanceTo(p) - r;
        if (!nearestGal || d < nearestGal.d) nearestGal = { name, d };
      };
      const v = new THREE.Vector3();
      for (let i = 0; i < u.cat.count; i++) consider(u.cat.names[i] ?? '', v.set(cat[i * 7], cat[i * 7 + 1], cat[i * 7 + 2]), Math.max(800, cat[i * 7 + 3] / 2));
      for (const s of this.genGalaxySprites.values()) consider(s.name, s.pos, s.diameter / 2);
      consider('Milky Way', u.milkyWay.center, u.milkyWay.radius);
    }

    // nearest star: real ones by grid, generated ones from the small cells around us
    let nb: typeof this.nearest = null;
    if (p.length() < 3200) {
      const f = u.stars.f32;
      const bx = Math.floor(p.x / 10), by = Math.floor(p.y / 10), bz = Math.floor(p.z / 10);
      let bi = -1, bd = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const list = u.gridCell(bx + dx, by + dy, bz + dz);
        if (!list) continue;
        for (const i of list) {
          const d = Math.hypot(f[i * 5] - p.x, f[i * 5 + 1] - p.y, f[i * 5 + 2] - p.z);
          if (d < bd) { bd = d; bi = i; }
        }
      }
      if (bi >= 0) {
        const s = u.realStar(bi);
        nb = { key: s.key, name: s.name, dist: bd, pos: s.pos, absMag: s.absMag, ci: s.ci };
      }
    }
    for (const c of this.procStars.cells.values()) {
      if (c.level > 1 || !c.count) continue;
      const span = c.level === 0 ? 8 : 40;
      if (Math.abs(c.origin.x + span / 2 - p.x) > span * 1.6 || Math.abs(c.origin.y + span / 2 - p.y) > span * 1.6 || Math.abs(c.origin.z + span / 2 - p.z) > span * 1.6) continue;
      for (let i = 0; i < c.count; i++) {
        const d = Math.hypot(c.origin.x + c.local[i * 3] - p.x, c.origin.y + c.local[i * 3 + 1] - p.y, c.origin.z + c.local[i * 3 + 2] - p.z);
        if (!nb || d < nb.dist) {
          const key = procKey(c, i);
          const pos = new THREE.Vector3(c.local[i * 3], c.local[i * 3 + 1], c.local[i * 3 + 2]).add(c.origin);
          const b = u.generatedStar(key, pos, c.absMag[i], c.ci[i], c.galaxy);
          nb = { key, name: b.name, dist: d, pos, absMag: c.absMag[i], ci: c.ci[i] };
        }
      }
    }
    this.nearest = nb;

    // speed follows the neighbourhood: the nearest star inside a galaxy, the nearest galaxy outside
    if (inside) {
      const spacing = 0.55 * Math.pow(best, -1 / 3);
      this.scale = Math.min(nb ? nb.dist : Infinity, spacing);
    } else {
      this.scale = Math.max(200, (nearestGal as { d: number } | null)?.d ?? 1e6);
    }
    this.scale = THREE.MathUtils.clamp(this.scale, 2e-5, 2e9);
    this.updateSystems(nb);
    // close to a planet, slow right down
    let planetNear: { key: string; name: string; d: number; pos: THREE.Vector3 } | null = null;
    for (const pl of this.activePlanets) {
      const d = pl.pos.distanceTo(p) - pl.radius;
      if (!planetNear || d < planetNear.d) planetNear = { key: pl.key, name: pl.name, d, pos: pl.pos };
    }
    for (const st of this.starSpheres) this.scale = Math.min(this.scale, Math.max((st.pos.distanceTo(p) - st.radius) * 1.2, st.radius * 0.02));
    // near a station, slow right down too: it is a few stops wide, not a star system
    for (const k of this.stationKeys) {
      const b = this.body(k);
      if (!b) continue;
      const a = stationArrive(b.pos), d = b.pos.distanceTo(p);
      if (d < a * 60) this.scale = Math.min(this.scale, Math.max(d * 0.6, a * 0.8));
    }
    if (planetNear) {
      this.scale = Math.min(this.scale, Math.max(planetNear.d * 1.2, 2e-11));
      if (!this.nearest || planetNear.d < this.nearest.dist * 0.5) this.nearest = { key: planetNear.key, name: planetNear.name, dist: Math.max(planetNear.d, 0), pos: planetNear.pos, absMag: 99, ci: 0 };
    }

    const homeName = p.length() < 0.06 ? 'Solar System' : p.length() < REAL_STARS ? "The Sun's neighbourhood" : 'Milky Way';
    if (inside) this.region = { name: inside.key === 'mw' ? homeName : inside.name, key: inside.key };
    else this.region = { name: 'Intergalactic space', key: null };

    // the moment of crossing a galaxy's edge
    const nowKey = inside?.key ?? null;
    const galName = inside ? inside.name : '';
    if (!this.lastGalaxy || this.quietCross) {
      this.quietCross = false;
    } else if (nowKey !== this.lastGalaxy.key && performance.now() - this.crossAt > 3000) {
      this.crossAt = performance.now();
      this.crossT = 0;
      const entering = nowKey !== null;
      crossing(entering);
      this.onCrossing({ entering, name: entering ? galName : this.lastGalaxy.name, fromSun: p.length() });
    }
    this.lastGalaxy = { key: nowKey, name: nowKey ? galName : this.lastGalaxy?.name ?? '' };

    // name the brightest generated stars around us (there are no catalogue names out here)
    const cand: { key: string; pos: THREE.Vector3; app: number; absMag: number; ci: number; cell: Cell }[] = [];
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const inView = Math.cos(THREE.MathUtils.degToRad(this.camera.fov * 0.62));
    for (const c of this.procStars.cells.values()) {
      if (c.level > 1 || !c.count) continue;
      for (let i = 0; i < c.count; i++) {
        const x = c.origin.x + c.local[i * 3] - p.x, y = c.origin.y + c.local[i * 3 + 1] - p.y, z = c.origin.z + c.local[i * 3 + 2] - p.z;
        const dd = Math.hypot(x, y, z);
        if ((x * look.x + y * look.y + z * look.z) / Math.max(dd, 1e-9) < inView) continue;
        const app = c.absMag[i] + 5 * Math.log10(Math.max(dd, 1e-6)) - 5;
        if (cand.length < 10 || app < cand[cand.length - 1].app) {
          cand.push({ key: procKey(c, i), pos: new THREE.Vector3(x + p.x, y + p.y, z + p.z), app, absMag: c.absMag[i], ci: c.ci[i], cell: c });
          cand.sort((a, b) => a.app - b.app);
          if (cand.length > 10) cand.pop();
        }
      }
    }
    this.genLabels = cand.map((s, rank) => ({ key: s.key, name: u.generatedStar(s.key, s.pos, s.absMag, s.ci, s.cell.galaxy).name, pos: s.pos, rank }));

    // light the ship from the nearest star; deep space keeps a faint fill
    if (nb) {
      const app = nb.absMag + 5 * Math.log10(Math.max(nb.dist, 1e-9)) - 5;
      const strength = 0.15 + Math.min(2.6, Math.pow(10, -0.4 * (app + 1.5)));
      const [r, g, b] = tempToRgb(bvToTemp(nb.ci));
      this.ship.setLight(nb.pos.clone().sub(p).normalize(), new THREE.Color(r, g, b), strength);
    } else {
      this.ship.setLight(new THREE.Vector3(0.3, 0.6, 0.2), new THREE.Color(0.8, 0.85, 1), 0.25);
    }

    this.updateClouds();
  }

  /** Planetary systems close enough to see: the Solar System, the nearest star's, any exoplanet host nearby. */
  private updateSystems(nb: { key: string; dist: number } | null) {
    const p = this.ship.pos, u = this.universe;
    const keys = new Set<string>();
    const R = 0.03; // about 6,000 AU
    if (p.length() < 0.06) keys.add(`h:${u.stars.sol}`);
    if (nb && nb.dist < R) keys.add(nb.key);
    for (const h of this.exoHostList) if (h.pos.distanceTo(p) < R) keys.add(`x:${h.i}`);
    // the place we are flying to or looking at, once we are close
    for (const k of [this.ap?.key, this.selected]) {
      if (!k?.startsWith('pl:')) continue;
      const b = u.planet(k);
      if (b && b.pos.distanceTo(p) < R * 2) keys.add(b.host.startsWith('pl:') ? `h:${u.stars.sol}` : b.host);
    }
    // the nearest star is solid even when its system is not drawn
    if (nb && nb.dist < R) keys.add(nb.key);
    const list: PlanetBody[] = [];
    const seen = new Set<PlanetBody[]>();
    const spheres: StarSphere[] = [];
    this.planetLights.clear();
    for (const k of keys) {
      const star = u.body(k);
      if (!star || star.kind !== 'star') continue;
      const sys = u.system(k);
      if (seen.has(sys)) continue;
      seen.add(sys);
      const hostKey = sys[0]?.host ?? k;
      const [r, g, b] = star.isSun ? [1, 0.97, 0.92] : bvToRgb(star.ci);
      const light = { pos: star.pos, color: new THREE.Color(r, g, b).multiplyScalar(1 / Math.max(r, g, b)) };
      this.planetLights.set(k, light);
      this.planetLights.set(hostKey, light);
      if (star.isSun) this.planetLights.set('sun', light);
      list.push(...sys);
      spheres.push({ key: hostKey, pos: star.pos, radius: this.starRadius(k), color: star.isSun ? new THREE.Color(1, 0.86, 0.62) : light.color.clone().lerp(new THREE.Color(1, 0.85, 0.6), 0.25) });
    }
    this.activePlanets = list;
    this.starSpheres = spheres;
    this.obstacles = [
      ...list.map((pl) => ({ key: pl.key, pos: pl.pos, r: pl.radius, star: false })),
      ...spheres.map((st) => ({ key: st.key, pos: st.pos, r: st.radius, star: true })),
    ];
    this.planets.setBodies(list);
    this.planets.setStars(spheres);
  }

  /** A star's radius in parsecs: the Sun's is known; others from brightness and colour (L = R²T⁴). */
  private starRadius(key: string) {
    const RSUN = 696340 / 3.0856776e13;
    const b = this.universe.body(key);
    if (!b || b.kind !== 'star') return RSUN;
    if (b.isSun) return RSUN;
    if (key.startsWith('x:')) { const h = this.universe.exo?.hosts[+key.slice(2)]; if (h?.rad) return h.rad * RSUN; }
    const L = Math.pow(10, (4.83 - b.absMag) / 2.5);
    const T = bvToTemp(b.ci);
    return THREE.MathUtils.clamp(Math.sqrt(L) * Math.pow(5778 / T, 2), 0.08, 1500) * RSUN;
  }

  /** Keep the ship outside every planet and star: slide around the surface, never through it. */
  private collide(prev: THREE.Vector3) {
    const p = this.ship.pos;
    const seg = p.clone().sub(prev);
    const len2 = seg.lengthSq();
    for (const o of this.obstacles) {
      const shell = o.r * (o.star ? 1.2 : 1.05);
      // the closest point of this frame's move to the centre, so a fast move cannot skip through
      const t = len2 > 0 ? THREE.MathUtils.clamp(o.pos.clone().sub(prev).dot(seg) / len2, 0, 1) : 1;
      const q = prev.clone().addScaledVector(seg, t);
      const out = q.clone().sub(o.pos);
      const d = out.length();
      if (d >= shell) continue;
      if (d < shell * 1e-6) out.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(this.ship.quat));
      p.copy(o.pos).addScaledVector(out.normalize(), shell);
    }
  }

  /** How many times you have bumped a station (for tests). */
  stationBumps = 0;
  private bumpWait = 0;

  /** Touching a station's hull: turn along it, and a knock if you came in fast. */
  private touchStation(t: { normal: THREE.Vector3; into: number }, dt: number) {
    const ship = this.ship;
    const fwd = ship.forward();
    if (fwd.dot(t.normal) < 0) {
      const along = fwd.clone().projectOnPlane(t.normal);
      if (along.lengthSq() < 1e-6) along.set(0, 1, 0).applyQuaternion(ship.quat).projectOnPlane(t.normal);
      const q = new THREE.Quaternion().setFromUnitVectors(fwd, along.normalize());
      ship.quat.premultiply(new THREE.Quaternion().slerp(q, 1 - Math.exp(-dt * 4))).normalize();
    }
    const speed = t.into / Math.max(dt, 1e-3);
    if (this.bumpWait > 0 || speed < 5) return;
    const strength = THREE.MathUtils.clamp(0.25 + speed / 400, 0.25, 1);
    this.bumpWait = 0.8;
    this.stationBumps++;
    ship.hit(t.normal.clone().applyQuaternion(ship.quat.clone().invert()), strength);
    const at = t.normal.clone().multiplyScalar(-ship.radius * 0.8);
    this.travellers.spark(at, t.normal, strength);
    impact(strength, panOf(at, ship.viewQuat));
  }

  /** Turn the nose gently around anything solid straight ahead. */
  private avoidAhead(dt: number) {
    const ship = this.ship;
    const fwd = ship.forward();
    const look = Math.max(ship.speed * 2.5, 0);
    if (look <= 0) return;
    for (const o of this.obstacles) {
      const clear = o.r * (o.star ? 1.6 : 1.35);
      const w = o.pos.clone().sub(ship.pos);
      const t = w.dot(fwd);
      if (t <= 0 || t - o.r > look) continue;
      const perp = fwd.clone().multiplyScalar(t).sub(w); // from the centre to our line
      if (perp.length() >= clear) continue;
      if (perp.lengthSq() < 1e-30) perp.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(ship.quat)).multiplyScalar(1e-12);
      // aim just past the edge, on the side we were already passing
      const edge = o.pos.clone().addScaledVector(perp.normalize(), clear * 1.3);
      const target = edge.sub(ship.pos).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(fwd, target);
      ship.quat.premultiply(new THREE.Quaternion().slerp(q, 1 - Math.exp(-dt * 3))).normalize();
      return;
    }
  }

  /** On autopilot: if something solid sits on the straight line, aim past its edge first. */
  private detour(target: THREE.Vector3, targetKey: string) {
    const p = this.ship.pos;
    const dir = target.clone().sub(p);
    const L = dir.length();
    if (L === 0) return { aim: target, cap: Infinity };
    dir.divideScalar(L);
    let best: { t: number; aim: THREE.Vector3 } | null = null;
    let cap = Infinity;
    // stations nearby count too, as spheres
    const stations = this.stationsR.spheres().map((s) => ({ key: s.key, pos: p.clone().addScaledVector(s.c, s.unit), r: s.r * s.unit, star: false }));
    for (const o of [...this.obstacles, ...stations]) {
      if (o.key === targetKey) continue;
      cap = Math.min(cap, Math.max(o.pos.distanceTo(p) - o.r, o.r * 0.05) * 2.5);
      const clear = o.r * (o.star ? 4 : 3);
      const w = o.pos.clone().sub(p);
      const t = w.dot(dir);
      if (t < -clear || t > L) continue;
      const perp = w.clone().addScaledVector(dir, -t); // from our line to the centre
      const pd = perp.length();
      if (pd >= clear) continue;
      if (best && t > best.t) continue;
      const away = pd > clear * 1e-4 ? perp.multiplyScalar(-1 / pd) : new THREE.Vector3(0, 1, 0).applyQuaternion(this.ship.quat).projectOnPlane(dir).normalize();
      best = { t, aim: o.pos.clone().addScaledVector(away, clear * 1.5) };
    }
    return { aim: best?.aim ?? target, cap };
  }

  /** Particle models for galaxies we are in or close to. One new one per pass, to spread the work. */
  private updateClouds() {
    const p = this.ship.pos;
    const cand: { g: Galaxy; score: number }[] = [];
    const add = (g: Galaxy) => {
      const d = g.center.distanceTo(p) / (g.radius * 2);
      if (d < 4.5) cand.push({ g, score: d });
    };
    add(this.universe.milkyWay);
    const cat = this.universe.cat.f32;
    for (let i = 0; i < this.universe.cat.count; i++) {
      const dx = cat[i * 7] - p.x, dy = cat[i * 7 + 1] - p.y, dz = cat[i * 7 + 2] - p.z;
      const lim = cat[i * 7 + 3] * 4.5;
      if (dx * dx + dy * dy + dz * dz < lim * lim) add(this.universe.galaxyFor(`r:${i}`)!);
    }
    for (const g of this.genGalaxies.values()) add(g);
    const keep = new Set(cand.sort((a, b) => a.score - b.score).slice(0, 3).map((c) => c.g.key));
    for (const [key, c] of this.clouds) {
      if (!keep.has(key)) { this.scene.remove(c.points); c.points.geometry.dispose(); c.mat.dispose(); this.clouds.delete(key); }
    }
    for (const { g } of cand) {
      if (!keep.has(g.key) || this.clouds.has(g.key)) continue;
      const cloud = buildCloud(g, g.key === 'mw' ? 160000 : g.radius > 6000 ? 110000 : 50000);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(cloud.positions.subarray(0, cloud.count * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(cloud.colors.subarray(0, cloud.count * 3), 3));
      geo.setAttribute('psize', new THREE.BufferAttribute(cloud.sizes.subarray(0, cloud.count), 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uPixelRatio: this.pixelRatio, uProj: this.proj, uBright: { value: 0 } },
        vertexShader: cloudVertex, fragmentShader: cloudFragment,
        transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = -3;
      this.scene.add(pts);
      // more particles, each dimmer: the galaxy's surface brightness stays the same
      this.clouds.set(g.key, { points: pts, galaxy: g, mat, norm: (g.key === 'mw' ? 95000 : 70000) / cloud.count });
      break;
    }
  }

  private updateLabels() {
    const P = this.projector();
    const w = this.size.w, h = this.size.h;
    type L = { key: string; name: string; x: number; y: number; app: number; count: number; strong: boolean };
    const cand: L[] = [];
    const seen = new Set<string>();
    const counts = new Map(this.noteBodies.map((n) => [n.key, n.count]));
    const f = this.universe.stars.f32;
    const glim = this.galaxyMat.uniforms.uLimit.value as number;

    // anything with a planet or star between it and us is out of sight
    const ship = this.ship.pos;
    const hidden = (key: string, x: number, y: number, z: number) => {
      if (!this.obstacles.length) return false;
      const v = new THREE.Vector3(x, y, z).sub(ship);
      const D = v.length();
      if (D === 0) return false;
      v.divideScalar(D);
      for (const o of this.obstacles) {
        if (o.key === key) continue;
        const wx = o.pos.x - ship.x, wy = o.pos.y - ship.y, wz = o.pos.z - ship.z;
        const t = wx * v.x + wy * v.y + wz * v.z;
        if (t <= 0 || t >= D - o.r) continue;
        if (wx * wx + wy * wy + wz * wz - t * t < o.r * o.r) return true;
      }
      return false;
    };
    const push = (key: string, name: string, x: number, y: number, z: number, app: (d: number) => number) => {
      if (seen.has(key)) return;
      const p = P(x, y, z);
      if (!p || p.x < -40 || p.y < -20 || p.x > w + 40 || p.y > h + 20) return;
      if (hidden(key, x, y, z)) return;
      seen.add(key);
      const strong = key === this.selected || key === this.hovered || key === this.ap?.key;
      cand.push({ key, name, x: p.x, y: p.y, app: app(p.d), count: counts.get(key) ?? 0, strong });
    };
    const starApp = (M: number) => (d: number) => M + 5 * Math.log10(Math.max(d, 1e-9)) - 5;
    const bodyLabel = (key: string) => {
      const b = this.body(key);
      if (!b) return;
      if (b.kind === 'star') push(key, b.name, b.pos.x, b.pos.y, b.pos.z, starApp(b.absMag));
      else if (b.kind === 'planet') push(key, b.name, b.pos.x, b.pos.y, b.pos.z, () => -5);
      // a station is only seen once you are near its star
      else if (b.kind === 'station') { if (this.stationKeys.has(key)) push(key, b.name, b.pos.x, b.pos.y, b.pos.z, (d) => (d < 0.02 ? -5 : 99)); }
      else push(key, b.name, b.pos.x, b.pos.y, b.pos.z, (d) => (d < b.diameter * 1.2 ? 99 : b.absK + 5 * Math.log10(d / 10) - glim + 8));
    };

    for (const key of [this.selected, this.hovered, this.ap?.key]) if (key) bodyLabel(key);
    for (const n of this.noteBodies) bodyLabel(n.key);
    // generated stars: the few brightest around us, so every galaxy has names
    for (const s of this.genLabels) push(s.key, s.name, s.pos.x, s.pos.y, s.pos.z, () => s.rank * 0.25);
    if (this.realStars.visible) for (const s of this.labelStars) push(s.key, s.name, f[s.i * 5], f[s.i * 5 + 1], f[s.i * 5 + 2], starApp(f[s.i * 5 + 3]));
    const cat = this.universe.cat.f32;
    for (const gl of this.labelGalaxies) {
      const i = gl.i;
      const diam = cat[i * 7 + 3];
      push(gl.key, gl.name, cat[i * 7], cat[i * 7 + 1], cat[i * 7 + 2], (d) => {
        if (d < diam * 1.2) return 99;
        const px = (diam / d) * this.proj.value;
        // big on screen, or a well-known one that is bright for where we are
        return Math.min(gl.famous ? cat[i * 7 + 6] + 5 * Math.log10(d / 10) - glim + 8 : 99, px > 40 ? 0 : 99);
      });
    }
    const mw = this.universe.milkyWay;
    if (mw.center.distanceTo(this.ship.pos) > mw.radius * 2.4) bodyLabel('mw');
    // planets: labelled once they stand clear of their star on screen
    for (const pl of this.activePlanets) {
      const host = this.planetLights.get(pl.host) ?? this.planetLights.get('sun');
      const hp = host ? P(host.pos.x, host.pos.y, host.pos.z) : null;
      const hx = hp?.x ?? -1e9, hy = hp?.y ?? -1e9;
      push(pl.key, pl.name, pl.pos.x, pl.pos.y, pl.pos.z, (d) => {
        const q = P(pl.pos.x, pl.pos.y, pl.pos.z);
        if (!q) return 99;
        const sep = Math.hypot(q.x - hx, q.y - hy), rpx = (pl.radius / d) * this.proj.value;
        return sep > 34 || rpx > 6 ? -3 : 99;
      });
    }

    // keep labels off the ship itself
    const sc = new THREE.Vector3(0, 0.4, 0).project(this.ship.camera);
    const se = new THREE.Vector3(this.ship.length * 0.56, 0.4, 0).project(this.ship.camera);
    const sx = (sc.x * 0.5 + 0.5) * w, sy = (-sc.y * 0.5 + 0.5) * h, hw = Math.abs(se.x - sc.x) * 0.5 * w + 12, hh = hw * 0.36;
    const show = cand
      .filter((c) => !this.ship.ready || c.strong || Math.abs(c.x + 40 - sx) > hw + 40 || Math.abs(c.y - sy) > hh)
      .filter((c) => c.strong || (c.count > 0 && c.app < EXPOSURE + 3) || c.app < 1.9)
      .sort((a, b) => Number(b.strong) - Number(a.strong) || Number(b.count > 0) - Number(a.count > 0) || a.app - b.app);
    const placed: L[] = [];
    for (const c of show) {
      if (placed.length >= 26) break;
      if (!c.strong && placed.some((q) => Math.abs(q.x - c.x) < 90 && Math.abs(q.y - c.y) < 22)) continue;
      placed.push(c);
    }
    while (this.labelPool.length < placed.length) {
      const el = document.createElement('div');
      el.className = 'star-label';
      el.innerHTML = '<span class="n"></span><span class="c"></span>';
      this.labelLayer.appendChild(el);
      this.labelPool.push(el);
    }
    this.labelPool.forEach((el, k) => {
      const c = placed[k];
      if (!c) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
      el.style.display = '';
      const nEl = el.firstChild as HTMLElement, cEl = el.lastChild as HTMLElement;
      if (nEl.textContent !== c.name) nEl.textContent = c.name;
      const ct = c.count > 0 ? String(c.count) : '';
      if (cEl.textContent !== ct) cEl.textContent = ct;
      el.dataset.kind = c.strong ? 'strong' : c.count > 0 ? 'notes' : 'plain';
      el.style.transform = `translate3d(${Math.round(c.x + 14)}px, ${Math.round(c.y - 9)}px, 0)`;
    });
  }
}
