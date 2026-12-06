// The sky: one three.js renderer drawing the universe relative to the eye, your ship over it,
// and star labels in a DOM layer. Plain TypeScript, outside any UI framework: the UI talks to
// it through api.ts (events out, commands in).
import {
	AdditiveBlending,
	BackSide,
	BufferAttribute,
	BufferGeometry,
	Color,
	CustomBlending,
	HalfFloatType,
	LinearMipmapLinearFilter,
	MathUtils,
	Matrix4,
	Mesh,
	NoColorSpace,
	NoToneMapping,
	OneFactor,
	PerspectiveCamera,
	Points,
	Scene,
	ShaderMaterial,
	SphereGeometry,
	TextureLoader,
	Vector3,
	WebGLRenderer,
	type Texture
} from 'three';
import {
	BloomEffect,
	EffectComposer,
	EffectPass,
	RenderPass,
	ToneMappingEffect,
	ToneMappingMode
} from 'postprocessing';
import type {
	Engine,
	EngineEvents,
	EngineOptions,
	FlightMode,
	LinkLine,
	PlaceInfo
} from './api.ts';
import { bvToTemp, tempToRgb, writeTint, type Rgb } from './color.ts';
import {
	apparentMagnitude,
	projectToScreen,
	raDec,
	splitDouble,
	type ScreenPoint
} from './coords.ts';
import { joinUrl, loadGalaxies, loadStars, starName } from './data.ts';
import { Detail, isSoftwareRenderer, type DetailMode } from './detail.ts';
import { Emitter } from './events.ts';
import { describePlace, lyBetween, PlaceFinder } from './find.ts';
import { Flight } from './flight.ts';
import { buildCloud, galaxyKind, type Galaxy } from './galaxy.ts';
import {
	GALAXY_CELL,
	GALAXY_REACH,
	generatedStarKey,
	generatedStarName,
	STAR_LEVELS,
	type GalaxyCell,
	type StarCell
} from './generator.ts';
import { Input } from './input.ts';
import { LabelLayer } from './labels.ts';
import { LinkLayer } from './links.ts';
import { names } from './names.ts';
import { readPalette } from './palette.ts';
import { MILKY_WAY_KEY, SUN_KEY, type PlaceKey } from './places.ts';
import {
	cloudFragment,
	cloudVertex,
	galaxyFragment,
	galaxyVertex,
	skyFragment,
	skyVertex,
	starFragment,
	starVertex
} from './shaders.ts';
import { GUEST_LIVERY, ShipView, visualSpeed01 } from './ship.ts';
import { GUEST_SHIP } from './shipModel.ts';
import { FOLLOW_KEY, Follow, NEARBY_PC, Ships, type ShipMark } from './ships.ts';
import { ShipTags } from './shipTags.ts';
import { pickAmong, pickSomewhere, type Somewhere } from './somewhere.ts';
import {
	besideStation,
	nearestStation,
	NEAR_PC,
	STATION_SIZE_PC,
	type StationMark,
	type StationPlace
} from './stations.ts';
import { StationView } from './stationView.ts';
import { CellStream } from './stream.ts';
import { lyFromPc } from './units.ts';
import { CATALOGUE_CODE, Universe, type GalaxyHere, type ResolvedPlace } from './universe.ts';

/** Stars are drawn by how bright they look; this sets how faint a star still shows. */
const EXPOSURE = 6.9;
/** The Milky Way photograph fades out by this far from the Sun, pc. */
const SKY_HOME = 1500;
/** The real catalogue is complete to about here, pc. */
const REAL_STARS = 600;
/** Events that follow motion are sent at most this often, ms. */
const EVENT_MS = 250;
/** How often the slow-changing surroundings are worked out, ms. */
const SURROUNDINGS_MS = 120;
const GEN_LABELS = 10;

const KIND_CODE = { elliptical: 0, lenticular: 1, spiral: 2, irregular: 3 } as const;

class Disposed extends Error {}

/** Within a thousandth of `b`: changes smaller than this are not worth an event. */
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-3);

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/**
 * The WebGL renderer's name (UNMASKED_RENDERER where the browser gives it), read from a
 * throwaway context so the real one can be made to suit it (no multisampling on a CPU).
 */
function probeRenderer(): string | null {
	try {
		const gl = document.createElement('canvas').getContext('webgl2');
		if (!gl) return null;
		const info = gl.getExtension('WEBGL_debug_renderer_info');
		const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) as unknown;
		gl.getExtension('WEBGL_lose_context')?.loseContext();
		return typeof name === 'string' ? name : null;
	} catch {
		return null;
	}
}

function rteGeometry(n: number) {
	const g = new BufferGeometry();
	const hi = new Float32Array(n * 3);
	const lo = new Float32Array(n * 3);
	g.setAttribute('position', new BufferAttribute(hi, 3));
	g.setAttribute('posLow', new BufferAttribute(lo, 3));
	return { g, hi, lo };
}

interface StarCellView {
	cell: StarCell;
	points: Points | null;
}

interface GalaxyCellView {
	cell: GalaxyCell;
	models: Galaxy[];
	points: Points | null;
}

interface Cloud {
	points: Points;
	galaxy: Galaxy;
	mat: ShaderMaterial;
	bright: { value: number };
	norm: number;
}

interface Nearest {
	key: PlaceKey | null;
	name: string;
	dist: number;
	pos: Vector3;
	absMag: number;
	ci: number;
}

export class SkyEngine implements Engine {
	private readonly events = new Emitter<EngineEvents>();
	private readonly canvas: HTMLCanvasElement;
	private readonly labelRoot: HTMLElement;
	private readonly dataBase: string;
	private readonly modelBase: string;
	private readonly reducedMotion: boolean;

	private renderer: WebGLRenderer | null = null;
	private composer: EffectComposer | null = null;
	private shipPass: RenderPass | null = null;
	private readonly scene = new Scene();
	private readonly camera = new PerspectiveCamera(60, 1, 1e-6, 1e12);
	private ship: ShipView | null = null;
	private universe: Universe | null = null;
	private readonly flight = new Flight();
	private input: Input | null = null;
	private labels: LabelLayer | null = null;
	private links: LinkLayer | null = null;
	private shipTags: ShipTags | null = null;
	private stationView: StationView | null = null;
	private stationPass: RenderPass | null = null;
	/** the stations last asked for, kept so stations given before the sky loaded are placed once it has */
	private stationMarks: StationMark[] = [];
	/** the nearest station, worked out with the surroundings */
	private readonly nearStation = { index: -1, dist: Infinity };
	/** made with the renderer, once it is known whether it draws on the CPU */
	private detail = new Detail();
	/** the detail setting, kept for the renderer when given before it */
	private detailSetting: DetailMode = 'auto';
	private software: boolean | null = null;
	/** the pixel ratio at full detail: the device's, at most 2 */
	private fullPixelRatio = 1;
	private readonly ships = new Ships();
	private readonly following = new Follow();
	private readonly shipAt = new Vector3();
	private readonly shipVel = new Vector3();
	/** the lines last asked for, kept so lines asked for before the sky loaded are drawn once it has */
	private linkLines: LinkLine[] = [];
	private finder: PlaceFinder | null = null;
	private resizer: ResizeObserver | null = null;

	// shared uniforms
	private readonly camHigh = { value: new Vector3() };
	private readonly camLow = { value: new Vector3() };
	private readonly pixelRatio = { value: 1 };
	private readonly proj = { value: 800 };
	private readonly galaxyLimit = { value: 5 };
	private readonly skyStrength = { value: 0 };
	private readonly skyMap: { value: Texture | null } = { value: null };

	private starMat: ShaderMaterial | null = null;
	private galaxyMat: ShaderMaterial | null = null;
	private skyMat: ShaderMaterial | null = null;
	private skyMesh: Mesh | null = null;
	private realStars: Points | null = null;
	private realGalaxies: Points | null = null;
	private skyLoadedAt = 0;

	private starStream: CellStream<StarCellView> | null = null;
	private galaxyStream: CellStream<GalaxyCellView> | null = null;
	private readonly clouds = new Map<string, Cloud>();
	/** the same clouds as `clouds`, walked each frame without an iterator */
	private readonly cloudList: Cloud[] = [];

	private labelStars: { key: PlaceKey; name: string; i: number }[] = [];
	private labelGalaxies: { key: PlaceKey; name: string; i: number; famous: boolean }[] = [];
	private somewherePool: Somewhere = { stars: [], galaxies: [] };

	private selected: ResolvedPlace | null = null;
	private target: ResolvedPlace | null = null;
	private readonly nearest: Nearest = {
		key: null,
		name: '',
		dist: Infinity,
		pos: new Vector3(),
		absMag: 0,
		ci: 0
	};
	private hasNearest = false;
	private readonly region: { name: string; key: PlaceKey | null } = {
		name: names.solarSystem,
		key: MILKY_WAY_KEY
	};
	// the brightest generated stars in view, so every galaxy has names you can see
	private readonly genLabelKeys = new Array<string>(GEN_LABELS).fill('');
	private readonly genLabelNames = new Array<string>(GEN_LABELS).fill('');
	private readonly genLabelPos = new Float64Array(GEN_LABELS * 3);
	private genLabelCount = 0;

	private started = false;
	private ready = false;
	private disposed = false;
	private lastT = 0;
	private envAt = 0;
	private size = { w: 0, h: 0 };
	private baseFov = 60;
	private warp = 0;

	// events: what was last sent, so only changes go out
	private whereAt = 0;
	private sentWhere: EngineEvents['where'] | null = null;
	private flightAt = 0;
	private sentFlight: EngineEvents['flight'] | null = null;

	// scratch
	private readonly vp = new Matrix4();
	private readonly sp: ScreenPoint = { x: 0, y: 0, d: 0 };
	private readonly v1 = new Vector3();
	private readonly v2 = new Vector3();
	private readonly lightColor = new Color();
	private readonly nearestReal = { index: -1, dist: Infinity };
	private readonly here: GalaxyHere = { galaxy: null, density: 0 };
	private readonly rgb: Rgb = [0, 0, 0];
	// names of the nearest star, kept while it stays the nearest so a pass makes no strings
	private realNearIndex = -1;
	private realNearKey: PlaceKey | null = null;
	private realNearName = '';
	private genNearCell: StarCell | null = null;
	private genNearI = -1;
	private genNearKey: PlaceKey | null = null;
	private genNearName = '';

	constructor(options: EngineOptions) {
		this.canvas = options.canvas;
		this.labelRoot = options.labels;
		this.dataBase = options.dataBase;
		this.modelBase =
			options.modelBase ?? joinUrl(options.dataBase.replace(/\/*[^/]*\/*$/, '') || '/', 'models');
		this.reducedMotion = options.reducedMotion;
		this.placeAtHome();
	}

	// ---------- the contract ----------

	on<K extends keyof EngineEvents>(event: K, fn: (e: EngineEvents[K]) => void): () => void {
		return this.events.on(event, fn);
	}

	async start(): Promise<void> {
		if (this.started) return;
		this.started = true;
		try {
			this.progress(0, 0);
			const galaxiesP = loadGalaxies(this.dataBase);
			// a failure here is reported when it is awaited, after the stars
			galaxiesP.catch(() => {});
			const stars = await loadStars(this.dataBase, (f) => this.progress(0, f));
			this.alive();
			this.progress(1, 0);
			const cat = await galaxiesP;
			this.alive();
			this.progress(1, 1);
			// M1 has no notes yet: placing them is done at once
			this.progress(2, 1);
			this.progress(3, 0);
			await nextFrame();
			this.alive();
			this.universe = new Universe(stars, cat);
			this.build(this.universe);
			this.progress(3, 1);
			this.progress(4, 0);
			await this.loadMilkyWay();
			this.alive();
			this.progress(4, 1);
			this.progress(5, 0);
			await this.ship!.load(GUEST_SHIP, GUEST_LIVERY, this.modelBase);
			this.alive();
			this.progress(5, 1);
			this.progress(6, 0);
			await this.warmUp();
			this.alive();
			this.progress(6, 1);
			this.ready = true;
			this.events.emit('ready', undefined);
			this.emitWhere(true);
			this.emitFlight(true);
		} catch (err) {
			if (this.disposed || err instanceof Disposed) return;
			console.error(err);
			this.events.emit('failed', { message: err instanceof Error ? err.message : String(err) });
		}
	}

	setThrottle(value: number): void {
		this.letGo();
		this.flight.takeControl();
		this.target = null;
		this.flight.throttle = MathUtils.clamp(Number.isFinite(value) ? value : 0, 0, 1);
		this.emitFlight(true);
	}

	steer(x: number, y: number): void {
		this.input?.steer(x, y);
	}

	stop(): void {
		this.letGo();
		this.flight.stop();
		this.target = null;
		this.emitFlight(true);
	}

	flyTo(key: PlaceKey): void {
		const info = this.universe?.resolve(key);
		if (!info || !this.universe) return;
		this.letGo();
		this.target = info;
		this.flight.flyTo(key, info.pos, this.universe.arriveDistance(info));
		this.emitFlight(true);
	}

	flyHome(): void {
		this.flyTo(SUN_KEY);
	}

	setDetail(mode: DetailMode): void {
		this.detailSetting = mode;
		if (this.software === null) return;
		const scale = this.detail.setMode(mode);
		this.applyScale(scale ?? this.detail.scale);
	}

	detailMode(): DetailMode {
		return this.detailSetting;
	}

	softwareRenderer(): boolean | null {
		return this.software;
	}

	flyToSomewhere(candidates?: PlaceKey[]): PlaceKey {
		const u = this.universe;
		if (!u) throw new Error('The sky has not loaded yet.');
		const exclude = new Set<string>();
		if (this.nearest.key && this.nearest.dist < NEAR_PC) exclude.add(this.nearest.key);
		const st = this.stationBeside();
		if (st) exclude.add(st.key);
		if (this.flight.autopilot) exclude.add(this.flight.autopilot.key);
		const listed = candidates?.length
			? pickAmong(candidates, (k) => u.resolve(k) !== null, Math.random, exclude)
			: null;
		const key =
			listed ?? pickSomewhere(this.somewherePool, Math.random, exclude)?.key ?? MILKY_WAY_KEY;
		this.flyTo(key);
		return key;
	}

	select(key: PlaceKey | null): void {
		this.selected = key ? (this.universe?.resolve(key) ?? null) : null;
	}

	placeName(key: PlaceKey): string | null {
		return this.universe?.name(key) ?? null;
	}

	describe(key: PlaceKey): PlaceInfo | null {
		return this.universe ? describePlace(this.universe, key) : null;
	}

	distanceTo(key: PlaceKey): number | null {
		return this.universe ? lyBetween(this.universe, this.flight.pos, key) : null;
	}

	findPlaces(query: string, limit?: number): PlaceInfo[] {
		if (!this.universe) return [];
		this.finder ??= new PlaceFinder(this.universe);
		return this.finder.find(query, limit);
	}

	showLinks(lines: { from: PlaceKey; to: PlaceKey }[]): void {
		this.linkLines = lines.map(({ from, to }) => ({ from, to }));
		this.links?.set(this.linkLines, this.placePosition);
	}

	showShips(ships: ShipMark[]): void {
		this.ships.set(ships);
	}

	showStations(stations: StationMark[]): void {
		this.stationMarks = stations.map((s) => ({ ...s }));
		this.placeStations();
	}

	/** Places the stations asked for in the sky, once it has loaded. */
	private placeStations() {
		const u = this.universe;
		if (!u) return;
		u.setStations(this.stationMarks);
		this.nearStation.index = -1;
		this.nearStation.dist = Infinity;
		this.stationView?.set(u.stationList);
		// lines to stations given before the stations were
		this.links?.set(this.linkLines, this.placePosition);
	}

	/** The station you are beside (see besideStation), if any. */
	private stationBeside(): StationPlace | null {
		const u = this.universe;
		const ns = this.nearStation;
		if (!u || ns.index < 0 || ns.index >= u.stationList.length) return null;
		const starDist = this.hasNearest ? this.nearest.dist : Infinity;
		return besideStation(ns.dist, starDist) ? u.stationList[ns.index] : null;
	}

	follow(id: string | null): void {
		if (id === null) {
			this.letGo();
			return;
		}
		if (!this.ships.has(id) || this.following.id === id) return;
		this.following.stop(this.flight);
		this.target = null;
		this.following.start(id);
		this.emitFlight(true);
	}

	shipState(): { p: [number, number, number]; v: [number, number, number] } | null {
		if (!this.ready) return null;
		const f = this.flight;
		const v = f.forward(this.v1).multiplyScalar(f.speed);
		return { p: [f.pos.x, f.pos.y, f.pos.z], v: [v.x, v.y, v.z] };
	}

	/** Stops following a ship, if you were. */
	private letGo() {
		if (this.following.id === null) return;
		this.following.stop(this.flight);
		this.emitFlight(true);
	}

	private readonly placePosition = (key: PlaceKey) => this.universe?.resolve(key)?.pos ?? null;

	resize(): void {
		const r = this.renderer;
		if (!r || !this.composer || !this.ship) return;
		const w = this.canvas.clientWidth;
		const h = this.canvas.clientHeight;
		if (!w || !h) return;
		if (w !== this.size.w || h !== this.size.h) {
			this.size = { w, h };
			r.setSize(w, h, false);
			this.composer.setSize(w, h, false);
		}
		this.baseFov = w < 700 ? 70 : 60;
		this.camera.aspect = w / h;
		this.setFov(this.baseFov + 7 * this.warp);
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.renderer?.setAnimationLoop(null);
		this.resizer?.disconnect();
		this.input?.dispose();
		this.labels?.dispose();
		this.shipTags?.dispose();
		this.stationView?.dispose();
		this.links?.dispose();
		this.links = null;
		this.linkLines = [];
		this.starStream?.clear();
		this.galaxyStream?.clear();
		for (let j = 0; j < this.cloudList.length; j++) this.dropCloud(this.cloudList[j]);
		this.clouds.clear();
		this.cloudList.length = 0;
		for (const p of [this.realStars, this.realGalaxies]) p?.geometry.dispose();
		this.skyMesh?.geometry.dispose();
		for (const m of [this.starMat, this.galaxyMat, this.skyMat]) m?.dispose();
		this.skyMap.value?.dispose();
		this.ship?.dispose();
		this.composer?.dispose();
		this.renderer?.dispose();
		this.events.clear();
	}

	// ---------- loading ----------

	private alive() {
		if (this.disposed) throw new Disposed();
	}

	private progress(step: number, fraction: number) {
		this.events.emit('progress', { step, fraction });
	}

	private build(u: Universe) {
		const palette = readPalette();
		// a renderer that draws on the CPU starts at the lowest step, capped, without multisampling
		const software = isSoftwareRenderer(probeRenderer());
		this.software = software;
		this.detail = new Detail({ software });
		this.detail.setMode(this.detailSetting);
		const r = new WebGLRenderer({
			canvas: this.canvas,
			antialias: !software,
			powerPreference: 'high-performance'
		});
		this.renderer = r;
		// phones: never more than two device pixels per CSS pixel
		this.fullPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
		r.setPixelRatio(this.fullPixelRatio * this.detail.scale);
		r.setClearColor(palette.sky, 1);
		r.autoClear = false;
		// tone mapping happens once, at the end of the postprocessing chain
		r.toneMapping = NoToneMapping;
		this.pixelRatio.value = r.getPixelRatio();
		this.ship = new ShipView(r, this.reducedMotion);
		this.stationView = new StationView(this.modelBase, this.ship.scene.environment);

		const rte = { uCamHigh: this.camHigh, uCamLow: this.camLow };

		// the Milky Way photograph, as seen from home; it fades as you leave the neighbourhood
		this.skyMat = new ShaderMaterial({
			uniforms: { uMap: this.skyMap, uStrength: this.skyStrength },
			vertexShader: skyVertex,
			fragmentShader: skyFragment,
			side: BackSide,
			depthTest: false,
			depthWrite: false
		});
		this.skyMesh = new Mesh(new SphereGeometry(1, 64, 32), this.skyMat);
		this.skyMesh.renderOrder = -10;
		this.skyMesh.frustumCulled = false;
		this.scene.add(this.skyMesh);

		// real stars (HYG): positions are float32 already, so the low part stays zero
		this.starMat = new ShaderMaterial({
			uniforms: {
				...rte,
				uPixelRatio: this.pixelRatio,
				uExposure: { value: EXPOSURE },
				uHideNear: { value: 1e-9 }
			},
			vertexShader: starVertex,
			fragmentShader: starFragment,
			transparent: true,
			depthTest: false,
			depthWrite: false,
			blending: CustomBlending,
			blendSrc: OneFactor,
			blendDst: OneFactor
		});
		{
			const s = u.stars;
			const { g, hi } = rteGeometry(s.count);
			const mag = new Float32Array(s.count);
			const tint = new Float32Array(s.count * 3);
			for (let i = 0; i < s.count; i++) {
				hi[i * 3] = s.f32[i * 5];
				hi[i * 3 + 1] = s.f32[i * 5 + 1];
				hi[i * 3 + 2] = s.f32[i * 5 + 2];
				mag[i] = s.f32[i * 5 + 3];
				writeTint(tint, i, s.f32[i * 5 + 4]);
			}
			g.setAttribute('absMag', new BufferAttribute(mag, 1));
			g.setAttribute('tint', new BufferAttribute(tint, 3));
			this.realStars = new Points(g, this.starMat);
			this.realStars.frustumCulled = false;
			this.scene.add(this.realStars);
		}

		// galaxies: one oriented sprite each, the Milky Way last
		this.galaxyMat = new ShaderMaterial({
			uniforms: {
				...rte,
				uPixelRatio: this.pixelRatio,
				uProj: this.proj,
				uLimit: this.galaxyLimit
			},
			vertexShader: galaxyVertex,
			fragmentShader: galaxyFragment,
			transparent: true,
			depthTest: false,
			depthWrite: false,
			blending: AdditiveBlending
		});
		{
			const n = u.cat.count;
			const f = u.cat.f32;
			this.realGalaxies = this.galaxyPoints(n + 1, (i) =>
				i < n
					? [f[i * 7], f[i * 7 + 1], f[i * 7 + 2], f[i * 7 + 3], f[i * 7 + 6], u.realGalaxy(i)]
					: [
							u.milkyWay.center.x,
							u.milkyWay.center.y,
							u.milkyWay.center.z,
							u.milkyWay.radius * 2,
							u.milkyWay.absK,
							u.milkyWay
						]
			);
			this.realGalaxies.renderOrder = -2;
			this.scene.add(this.realGalaxies);
		}

		// the generated universe streams in and out around the ship
		this.starStream = new CellStream<StarCellView>(
			STAR_LEVELS,
			(l, cx, cy, cz) => ({ cell: u.starCell(l, cx, cy, cz), points: null }),
			(v) => this.addStarCell(v),
			(v) => {
				if (!v.points) return;
				this.scene.remove(v.points);
				v.points.geometry.dispose();
				v.points = null;
			}
		);
		this.galaxyStream = new CellStream<GalaxyCellView>(
			[{ size: GALAXY_CELL, reach: GALAXY_REACH, sphere: true }],
			(_l, cx, cy, cz) => {
				const cell = u.galaxyCell(cx, cy, cz);
				return { cell, models: cell.sprites.map((s) => u.generatedGalaxy(s)), points: null };
			},
			(v) => this.addGalaxyCell(v),
			(v) => {
				if (!v.points) return;
				this.scene.remove(v.points);
				v.points.geometry.dispose();
				v.points = null;
			}
		);

		for (const n of u.stars.names) {
			const key = n.p ? u.starKey(n.i) : null;
			if (key) this.labelStars.push({ key, name: starName(u.stars, n.i), i: n.i });
		}
		for (const [i, name] of u.cat.names)
			this.labelGalaxies.push({ key: `gal:${i}`, name, i, famous: !CATALOGUE_CODE.test(name) });
		this.somewherePool = u.somewhere();

		this.links = new LinkLayer(palette.link, this.pixelRatio);
		this.scene.add(this.links.points);
		this.links.set(this.linkLines, this.placePosition);
		this.placeStations();

		this.composer = new EffectComposer(r, {
			frameBufferType: HalfFloatType,
			multisampling: this.software ? 0 : Math.min(4, r.capabilities.maxSamples)
		});
		this.composer.addPass(new RenderPass(this.scene, this.camera));
		// stations over the universe, in their own depth range; drawn only when one is near
		this.stationPass = new RenderPass(this.stationView.scene, this.stationView.camera);
		this.stationPass.clearPass.setClearFlags(false, true, false);
		this.stationPass.enabled = false;
		this.composer.addPass(this.stationPass);
		this.shipPass = new RenderPass(this.ship.scene, this.ship.camera);
		// keep the universe, clear depth only
		this.shipPass.clearPass.setClearFlags(false, true, false);
		this.composer.addPass(this.shipPass);
		const bloom = new BloomEffect({
			mipmapBlur: true,
			luminanceThreshold: 0.92,
			luminanceSmoothing: 0.08,
			intensity: 0.9,
			radius: 0.7
		});
		const tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
		this.composer.addPass(new EffectPass(this.camera, bloom, tone));

		this.labels = new LabelLayer(this.labelRoot, (key) => this.pickPlace(key));
		this.shipTags = new ShipTags(this.labelRoot, (id) => this.follow(id));
		this.input = new Input(this.canvas, this.ship.look, {
			tap: (x, y) => this.tap(x, y),
			control: () => {
				this.letGo();
				if (!this.flight.autopilot) return;
				this.flight.takeControl();
				this.target = null;
				this.emitFlight(true);
			},
			stop: () => this.stop()
		});
		this.resizer = new ResizeObserver(() => this.resize());
		this.resizer.observe(this.canvas);
		this.resize();
		this.emitDetail();
	}

	private async loadMilkyWay() {
		try {
			const tex = await new TextureLoader().loadAsync(joinUrl(this.dataBase, 'milkyway.jpg'));
			tex.colorSpace = NoColorSpace;
			tex.anisotropy = 4;
			tex.minFilter = LinearMipmapLinearFilter;
			this.skyMap.value = tex;
			this.skyLoadedAt = performance.now();
		} catch (err) {
			// without the photograph the sky is still whole: the stars and the galaxy cloud remain
			console.warn(err);
		}
		// the surroundings build the Milky Way's own particle cloud first, being nearest
		this.surroundings();
	}

	/** Compiles every shader and draws a few frames, so the first look is smooth. */
	private async warmUp() {
		const r = this.renderer!;
		const ship = this.ship!;
		this.frameOnce(performance.now());
		await Promise.all([
			r.compileAsync(this.scene, this.camera),
			r.compileAsync(ship.scene, ship.camera)
		]);
		this.alive();
		this.lastT = performance.now();
		r.setAnimationLoop(() => this.frameOnce(performance.now()));
		for (let i = 0; i < 4; i++) await nextFrame();
	}

	/** Just outside the solar system, facing Orion, with the Sun off the right wing. */
	private placeAtHome() {
		const dir = raDec(84, -1);
		const up = this.v1.set(0, 1, 0);
		const right = this.v2.crossVectors(dir, up).normalize();
		// about 70 AU out, just past Neptune
		this.flight.pos
			.copy(dir)
			.multiplyScalar(-0.00027)
			.addScaledVector(right, -0.0002)
			.addScaledVector(up, -0.00004);
		this.flight.quat.setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), dir, up));
	}

	// ---------- building the generated sky ----------

	private galaxyPoints(
		n: number,
		at: (i: number) => [x: number, y: number, z: number, diam: number, absK: number, g: Galaxy]
	): Points {
		const { g, hi, lo } = rteGeometry(n);
		const diam = new Float32Array(n);
		const gnorm = new Float32Array(n * 3);
		const kind = new Float32Array(n);
		const absK = new Float32Array(n);
		const seed = new Float32Array(n);
		for (let i = 0; i < n; i++) {
			const [x, y, z, d, k, gal] = at(i);
			splitDouble(hi, lo, i, x, y, z);
			diam[i] = d;
			gnorm[i * 3] = gal.normal.x;
			gnorm[i * 3 + 1] = gal.normal.y;
			gnorm[i * 3 + 2] = gal.normal.z;
			kind[i] = KIND_CODE[galaxyKind(gal.type)];
			absK[i] = k;
			seed[i] = (gal.seed % 1000) / 1000;
		}
		g.setAttribute('diam', new BufferAttribute(diam, 1));
		g.setAttribute('gnorm', new BufferAttribute(gnorm, 3));
		g.setAttribute('kind', new BufferAttribute(kind, 1));
		g.setAttribute('absK', new BufferAttribute(absK, 1));
		g.setAttribute('seed', new BufferAttribute(seed, 1));
		const pts = new Points(g, this.galaxyMat!);
		pts.frustumCulled = false;
		return pts;
	}

	private addStarCell(v: StarCellView) {
		const c = v.cell;
		if (!c.count || !this.starMat) return;
		const { g, hi, lo } = rteGeometry(c.count);
		const tint = new Float32Array(c.count * 3);
		for (let i = 0; i < c.count; i++) {
			splitDouble(
				hi,
				lo,
				i,
				c.origin.x + c.local[i * 3],
				c.origin.y + c.local[i * 3 + 1],
				c.origin.z + c.local[i * 3 + 2]
			);
			writeTint(tint, i, c.ci[i]);
		}
		g.setAttribute('absMag', new BufferAttribute(c.absMag, 1));
		g.setAttribute('tint', new BufferAttribute(tint, 3));
		v.points = new Points(g, this.starMat);
		v.points.frustumCulled = false;
		this.scene.add(v.points);
	}

	private addGalaxyCell(v: GalaxyCellView) {
		const s = v.cell.sprites;
		if (!s.length) return;
		v.points = this.galaxyPoints(s.length, (i) => [
			s[i].pos.x,
			s[i].pos.y,
			s[i].pos.z,
			s[i].diameter,
			s[i].absK,
			v.models[i]
		]);
		v.points.renderOrder = -2;
		this.scene.add(v.points);
	}

	// ---------- the frame ----------

	private frameOnce(now: number) {
		if (this.disposed) return;
		const r = this.renderer;
		const ship = this.ship;
		const composer = this.composer;
		const u = this.universe;
		if (!r || !ship || !composer || !u) return;
		// a capped renderer (software, see detail.ts) skips display frames; each it draws steps further
		if (!this.detail.due(now)) return;
		const frameMs = now - this.lastT;
		const dt = Math.min(this.detail.fpsCap ? 0.1 : 0.05, Math.max(0, frameMs / 1000));
		this.lastT = now;
		const scale = this.detail.frame(frameMs);
		if (scale !== null) this.applyScale(scale);
		const f = this.flight;

		if (now - this.envAt > SURROUNDINGS_MS) {
			this.envAt = now;
			this.surroundings();
		}

		this.input?.apply(dt, f);
		const fo = this.following;
		if (fo.id !== null) {
			if (this.ships.position(fo.id, Date.now(), this.shipAt)) {
				this.ships.velocity(fo.id, this.shipVel);
				fo.before(f, this.shipAt, this.shipVel);
			} else this.letGo(); // they landed
		}
		const arriving = f.autopilot && !f.autopilot.reached ? f.autopilot.key : null;
		const arrived = f.step(dt) === 'arrived';
		if (fo.id !== null) fo.after(f, this.shipAt, this.shipVel, dt);
		ship.update(dt, f);
		if (arrived && arriving && arriving !== FOLLOW_KEY) {
			const name = this.target?.key === arriving ? this.target.name : (u.name(arriving) ?? '');
			this.events.emit('arrive', { key: arriving, name });
			this.emitFlight(true);
		}

		// the view widens a little at speed and relaxes as you slow, so arriving reads as slowing
		const vis = visualSpeed01(f.speed);
		const warpTo = this.reducedMotion ? 0 : vis * vis;
		this.warp += (warpTo - this.warp) * (1 - Math.exp(-dt * (warpTo < this.warp ? 0.9 : 1.6)));
		const fov = this.baseFov + 7 * this.warp;
		if (Math.abs(fov - this.camera.fov) > 0.01) this.setFov(fov);

		// the universe camera sits at the ship, looking where the chase camera looks
		this.camera.position.set(0, 0, 0);
		this.camera.quaternion.copy(ship.viewQuat).multiply(ship.camera.quaternion);
		this.camera.updateMatrixWorld();
		const p = f.pos;
		const hx = Math.fround(p.x);
		const hy = Math.fround(p.y);
		const hz = Math.fround(p.z);
		this.camHigh.value.set(hx, hy, hz);
		this.camLow.value.set(p.x - hx, p.y - hy, p.z - hz);

		this.starStream?.update(p.x, p.y, p.z, 2.5);
		this.galaxyStream?.update(p.x, p.y, p.z, 1.5);

		// clouds follow their galaxies
		const fromSun = p.length();
		for (let j = 0; j < this.cloudList.length; j++) {
			const c = this.cloudList[j];
			c.points.position.copy(c.galaxy.center).sub(p);
			const d = c.points.position.length();
			const diam = c.galaxy.radius * 2;
			let b = 1 - MathUtils.smoothstep(d, diam * 3.2, diam * 4.4);
			if (c.galaxy.key === MILKY_WAY_KEY) b *= MathUtils.smoothstep(fromSun, 300, 2500);
			// from inside, the big nearby blobs overlap: keep them faint so they read as a band
			const inside = MathUtils.smoothstep(d / c.galaxy.radius, 0.7, 2.2);
			c.bright.value = b * (0.16 + 0.49 * inside) * c.norm;
			c.points.visible = b > 0.003;
		}

		if (this.skyLoadedAt) {
			const fadeIn = Math.min(1, (now - this.skyLoadedAt) / 1800);
			this.skyStrength.value = 0.85 * fadeIn * (1 - MathUtils.smoothstep(fromSun, 150, SKY_HOME));
		}
		const fromMw = p.distanceTo(u.milkyWay.center);
		this.galaxyLimit.value = 4.5 + 7.5 * MathUtils.smoothstep(fromMw, 16000, 90000);
		if (this.realStars) this.realStars.visible = fromSun < 80000;

		if (this.links?.lineCount) {
			this.vp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
			this.links.update(this.vp.elements, p, this.size.w, this.size.h);
		}

		if (this.shipPass) this.shipPass.enabled = ship.ready;
		if (this.stationPass && this.stationView)
			this.stationPass.enabled = this.stationView.update(p, this.camera.quaternion, now / 1000);
		composer.render(dt);
		this.updateLabels(u);

		if (this.ready) {
			if (now - this.whereAt >= EVENT_MS) this.emitWhere(false);
			const sent = this.sentFlight;
			const apKey = this.placeAutopilot()?.key ?? null;
			if (sent && (sent.mode !== f.mode || (sent.target?.key ?? null) !== apKey))
				this.emitFlight(true);
			else if (now - this.flightAt >= EVENT_MS) this.emitFlight(false);
		}
	}

	/** Draws at `scale` of the full pixel ratio (slow frames or the setting; see detail.ts). */
	private applyScale(scale: number) {
		const r = this.renderer;
		if (!r || !this.composer) return;
		r.setPixelRatio(this.fullPixelRatio * scale);
		this.pixelRatio.value = r.getPixelRatio();
		if (this.size.w && this.size.h) this.composer.setSize(this.size.w, this.size.h, false);
		this.emitDetail();
	}

	private emitDetail() {
		this.events.emit('detail', {
			scale: this.detail.scale,
			frameMs: this.detail.frameMs,
			mode: this.detail.mode,
			software: this.detail.software
		});
	}

	private setFov(fov: number) {
		this.camera.fov = fov;
		this.camera.updateProjectionMatrix();
		this.ship?.resize(this.camera.aspect, fov);
		this.stationView?.resize(this.camera.aspect, fov);
		this.proj.value = this.size.h / (2 * Math.tan(MathUtils.degToRad(fov) / 2));
	}

	// ---------- surroundings ----------

	/** Slow-changing state around the ship: where it is, how fast it may go, what lights it. */
	private surroundings() {
		const u = this.universe;
		const ship = this.ship;
		if (!u || !ship) return;
		const f = this.flight;
		const p = f.pos;
		const here = u.galaxyHere(p.x, p.y, p.z, this.here);

		// the nearest star: real ones from the catalogue grid, generated ones from the small cells
		const nb = this.nearest;
		this.hasNearest = false;
		nb.dist = Infinity;
		const real = u.nearestRealStar(p.x, p.y, p.z, this.nearestReal);
		if (real.index >= 0) {
			const s = u.stars.f32;
			const i = real.index;
			this.hasNearest = true;
			if (i !== this.realNearIndex) {
				this.realNearIndex = i;
				this.realNearKey = u.starKey(i);
				this.realNearName = starName(u.stars, i);
			}
			nb.key = this.realNearKey;
			nb.name = this.realNearName;
			nb.dist = real.dist;
			nb.pos.set(s[i * 5], s[i * 5 + 1], s[i * 5 + 2]);
			nb.absMag = s[i * 5 + 3];
			nb.ci = s[i * 5 + 4];
		}
		let bestCell: StarCell | null = null;
		let bestI = -1;
		const starCells = this.starStream?.list;
		if (starCells)
			for (let j = 0; j < starCells.length; j++) {
				const c = starCells[j].cell;
				if (c.level > 1 || !c.count) continue;
				const span = STAR_LEVELS[c.level].size;
				if (
					Math.abs(c.origin.x + span / 2 - p.x) > span * 1.6 ||
					Math.abs(c.origin.y + span / 2 - p.y) > span * 1.6 ||
					Math.abs(c.origin.z + span / 2 - p.z) > span * 1.6
				)
					continue;
				for (let i = 0; i < c.count; i++) {
					const d = Math.hypot(
						c.origin.x + c.local[i * 3] - p.x,
						c.origin.y + c.local[i * 3 + 1] - p.y,
						c.origin.z + c.local[i * 3 + 2] - p.z
					);
					if (d < nb.dist) {
						nb.dist = d;
						bestCell = c;
						bestI = i;
					}
				}
			}
		if (bestCell) {
			const c = bestCell;
			const i = bestI;
			this.hasNearest = true;
			if (c !== this.genNearCell || i !== this.genNearI) {
				this.genNearCell = c;
				this.genNearI = i;
				this.genNearKey = generatedStarKey(c, i);
				this.genNearName = generatedStarName(c.level, c.cx, c.cy, c.cz, i);
			}
			nb.key = this.genNearKey;
			nb.name = this.genNearName;
			nb.pos.set(c.local[i * 3], c.local[i * 3 + 1], c.local[i * 3 + 2]).add(c.origin);
			nb.absMag = c.absMag[i];
			nb.ci = c.ci[i];
		}
		if (!this.hasNearest) nb.key = null;
		nearestStation(u.stationList, p.x, p.y, p.z, this.nearStation);

		// speed follows the neighbourhood: the nearest star inside a galaxy, the nearest galaxy outside
		let scale: number;
		if (here.galaxy) {
			const spacing = 0.55 * Math.pow(here.density, -1 / 3);
			scale = Math.min(this.hasNearest ? nb.dist : Infinity, spacing);
		} else scale = Math.max(200, this.nearestGalaxyEdge(u, p));
		f.scale = MathUtils.clamp(scale, 2e-5, 2e9);

		const g = here.galaxy;
		const fromSun = p.length();
		const region = this.region;
		if (!g) {
			region.name = names.intergalactic;
			region.key = null;
		} else if (g.key === MILKY_WAY_KEY) {
			region.name =
				fromSun < 0.06
					? names.solarSystem
					: fromSun < REAL_STARS
						? names.neighbourhood
						: names.milkyWay;
			region.key = MILKY_WAY_KEY;
		} else {
			region.name = g.name;
			region.key = g.key;
		}

		this.pickGenLabels(p);

		// light the ship from the nearest star; deep space keeps a faint fill
		if (this.hasNearest) {
			const app = apparentMagnitude(nb.absMag, nb.dist);
			const strength = 1.4 + Math.min(2.4, Math.pow(10, -0.4 * (app + 1.5)));
			const rgb = tempToRgb(bvToTemp(nb.ci), this.rgb);
			ship.setLight(
				this.v1.subVectors(nb.pos, p).normalize(),
				this.lightColor.setRGB(rgb[0], rgb[1], rgb[2]),
				strength
			);
		} else {
			ship.setLight(this.v1.set(0.3, 0.6, 0.2), this.lightColor.setRGB(0.8, 0.85, 1), 1.4);
		}

		this.updateClouds(u, p);
	}

	/** Distance to the edge of the nearest galaxy, pc. */
	private nearestGalaxyEdge(u: Universe, p: Vector3): number {
		let best = p.distanceTo(u.milkyWay.center) - u.milkyWay.radius;
		const f = u.cat.f32;
		for (let i = 0; i < u.cat.count; i++) {
			const k = i * 7;
			const d =
				Math.hypot(f[k] - p.x, f[k + 1] - p.y, f[k + 2] - p.z) - Math.max(800, f[k + 3] / 2);
			if (d < best) best = d;
		}
		const cells = this.galaxyStream?.list;
		if (cells)
			for (let j = 0; j < cells.length; j++) {
				const sprites = cells[j].cell.sprites;
				for (let q = 0; q < sprites.length; q++) {
					const s = sprites[q];
					const d = s.pos.distanceTo(p) - s.diameter / 2;
					if (d < best) best = d;
				}
			}
		return best;
	}

	/** The brightest generated stars in view, so a galaxy far from the catalogues has names. */
	private pickGenLabels(p: Vector3) {
		const prevN = this.genLabelCount;
		this.genLabelCount = 0;
		if (!this.starStream) return;
		const look = this.v2.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
		const inView = Math.cos(MathUtils.degToRad(this.camera.fov * 0.62));
		const cells: (StarCell | null)[] = this.genCells;
		const idx = this.genIdx;
		const app = this.genApp;
		let n = 0;
		const list = this.starStream.list;
		for (let j = 0; j < list.length; j++) {
			const c = list[j].cell;
			if (c.level > 1 || !c.count) continue;
			for (let i = 0; i < c.count; i++) {
				const x = c.origin.x + c.local[i * 3] - p.x;
				const y = c.origin.y + c.local[i * 3 + 1] - p.y;
				const z = c.origin.z + c.local[i * 3 + 2] - p.z;
				const d = Math.hypot(x, y, z);
				if ((x * look.x + y * look.y + z * look.z) / Math.max(d, 1e-9) < inView) continue;
				const m = apparentMagnitude(c.absMag[i], d);
				if (n === GEN_LABELS && m >= app[n - 1]) continue;
				// insert in order, dropping the faintest when full
				let k = n < GEN_LABELS ? n++ : n - 1;
				while (k > 0 && app[k - 1] > m) {
					app[k] = app[k - 1];
					idx[k] = idx[k - 1];
					cells[k] = cells[k - 1];
					k--;
				}
				app[k] = m;
				idx[k] = i;
				cells[k] = c;
			}
		}
		// the last pass's names, so a star still in view keeps its strings instead of new ones
		const prevCell = this.genPrevCell;
		const prevIdx = this.genPrevIdx;
		const prevKeys = this.genPrevKeys;
		const prevNames = this.genPrevNames;
		for (let k = 0; k < prevN; k++) {
			prevCell[k] = this.genLabelCell[k];
			prevIdx[k] = this.genLabelIdx[k];
			prevKeys[k] = this.genLabelKeys[k];
			prevNames[k] = this.genLabelNames[k];
		}
		for (let k = 0; k < n; k++) {
			const c = cells[k]!;
			const i = idx[k];
			let q = 0;
			while (q < prevN && (prevCell[q] !== c || prevIdx[q] !== i)) q++;
			if (q < prevN) {
				this.genLabelKeys[k] = prevKeys[q];
				this.genLabelNames[k] = prevNames[q];
			} else {
				this.genLabelKeys[k] = generatedStarKey(c, i);
				this.genLabelNames[k] = generatedStarName(c.level, c.cx, c.cy, c.cz, i);
			}
			this.genLabelCell[k] = c;
			this.genLabelIdx[k] = i;
			this.genLabelPos[k * 3] = c.origin.x + c.local[i * 3];
			this.genLabelPos[k * 3 + 1] = c.origin.y + c.local[i * 3 + 1];
			this.genLabelPos[k * 3 + 2] = c.origin.z + c.local[i * 3 + 2];
			cells[k] = null;
		}
		for (let k = n; k < prevN; k++) this.genLabelCell[k] = null;
		for (let k = 0; k < prevN; k++) prevCell[k] = null;
		this.genLabelCount = n;
	}
	private readonly genCells: (StarCell | null)[] = new Array<StarCell | null>(GEN_LABELS).fill(
		null
	);
	private readonly genIdx = new Int32Array(GEN_LABELS);
	private readonly genApp = new Float64Array(GEN_LABELS);
	private readonly genLabelCell = new Array<StarCell | null>(GEN_LABELS).fill(null);
	private readonly genLabelIdx = new Int32Array(GEN_LABELS);
	private readonly genPrevCell = new Array<StarCell | null>(GEN_LABELS).fill(null);
	private readonly genPrevIdx = new Int32Array(GEN_LABELS);
	private readonly genPrevKeys = new Array<string>(GEN_LABELS).fill('');
	private readonly genPrevNames = new Array<string>(GEN_LABELS).fill('');

	/** Particle models for the galaxies you are in or close to. One new one per pass, to spread the work. */
	private updateClouds(u: Universe, p: Vector3) {
		const keep = this.cloudKeep;
		const score = this.cloudScore;
		keep.fill(null);
		score.fill(Infinity);
		this.considerCloud(u.milkyWay, p);
		const f = u.cat.f32;
		for (let i = 0; i < u.cat.count; i++) {
			const k = i * 7;
			const lim = f[k + 3] * 4.5;
			const dx = f[k] - p.x;
			const dy = f[k + 1] - p.y;
			const dz = f[k + 2] - p.z;
			if (dx * dx + dy * dy + dz * dz < lim * lim) this.considerCloud(u.realGalaxy(i), p);
		}
		const cells = this.galaxyStream?.list;
		if (cells)
			for (let j = 0; j < cells.length; j++) {
				const models = cells[j].models;
				for (let q = 0; q < models.length; q++) this.considerCloud(models[q], p);
			}
		const list = this.cloudList;
		for (let j = list.length - 1; j >= 0; j--) {
			const c = list[j];
			let kept = false;
			for (let q = 0; q < keep.length && !kept; q++) kept = keep[q]?.key === c.galaxy.key;
			if (kept) continue;
			this.dropCloud(c);
			this.clouds.delete(c.galaxy.key);
			list[j] = list[list.length - 1];
			list.length--;
		}
		for (let q = 0; q < keep.length; q++) {
			const g = keep[q];
			if (!g || this.clouds.has(g.key)) continue;
			const cloud = buildCloud(
				g,
				g.key === MILKY_WAY_KEY ? 160000 : g.radius > 6000 ? 110000 : 50000
			);
			const geo = new BufferGeometry();
			geo.setAttribute(
				'position',
				new BufferAttribute(cloud.positions.subarray(0, cloud.count * 3), 3)
			);
			geo.setAttribute('color', new BufferAttribute(cloud.colors.subarray(0, cloud.count * 3), 3));
			geo.setAttribute('psize', new BufferAttribute(cloud.sizes.subarray(0, cloud.count), 1));
			const bright = { value: 0 };
			const mat = new ShaderMaterial({
				uniforms: { uPixelRatio: this.pixelRatio, uProj: this.proj, uBright: bright },
				vertexShader: cloudVertex,
				fragmentShader: cloudFragment,
				transparent: true,
				depthTest: false,
				depthWrite: false,
				blending: AdditiveBlending
			});
			const points = new Points(geo, mat);
			points.frustumCulled = false;
			points.renderOrder = -3;
			points.visible = false;
			this.scene.add(points);
			// more particles, each dimmer: the galaxy's surface brightness stays the same
			const norm = (g.key === MILKY_WAY_KEY ? 95000 : 70000) / Math.max(1, cloud.count);
			const c: Cloud = { points, galaxy: g, mat, bright, norm };
			this.clouds.set(g.key, c);
			this.cloudList.push(c);
			break;
		}
	}

	/** the three galaxies nearest (in their own diameters) get particle clouds */
	private readonly cloudKeep: (Galaxy | null)[] = [null, null, null];
	private readonly cloudScore = new Float64Array(3);

	private considerCloud(g: Galaxy, p: Vector3) {
		const d = g.center.distanceTo(p) / (g.radius * 2);
		if (d >= 4.5) return;
		const keep = this.cloudKeep;
		const score = this.cloudScore;
		let k = keep.length - 1;
		if (d >= score[k]) return;
		while (k > 0 && score[k - 1] > d) {
			score[k] = score[k - 1];
			keep[k] = keep[k - 1];
			k--;
		}
		score[k] = d;
		keep[k] = g;
	}

	private dropCloud(c: Cloud) {
		this.scene.remove(c.points);
		c.points.geometry.dispose();
		c.mat.dispose();
	}

	// ---------- picking ----------

	private tap(clientX: number, clientY: number) {
		this.pickPlace(this.pick(clientX, clientY));
	}

	/** Selects a place picked in the sky (a tap, or a station's label) and says so. */
	private pickPlace(key: PlaceKey | null) {
		this.selected = key ? (this.universe?.resolve(key) ?? null) : null;
		this.events.emit('select', {
			key: this.selected?.key ?? null,
			name: this.selected?.name ?? null
		});
	}

	/** The star or galaxy nearest the pointer; brighter things win ties. */
	private pick(clientX: number, clientY: number): PlaceKey | null {
		const u = this.universe;
		if (!u) return null;
		const rect = this.canvas.getBoundingClientRect();
		const px = clientX - rect.left;
		const py = clientY - rect.top;
		const vp = this.vp.multiplyMatrices(
			this.camera.projectionMatrix,
			this.camera.matrixWorldInverse
		).elements;
		const eye = this.flight.pos;
		const { w, h } = this.size;
		const sp = this.sp;
		const R = 14;
		const limit = EXPOSURE + 2.3;
		let best: PlaceKey | null = null;
		let bestScore = Infinity;
		let bestStar = -1;
		let bestCell: StarCell | null = null;

		const star = (x: number, y: number, z: number, absMag: number): number => {
			if (!projectToScreen(vp, eye, x, y, z, w, h, sp)) return Infinity;
			const dx = sp.x - px;
			const dy = sp.y - py;
			const d2 = dx * dx + dy * dy;
			if (d2 > R * R) return Infinity;
			const app = apparentMagnitude(absMag, sp.d);
			if (app > limit) return Infinity;
			return Math.sqrt(d2) + app * 1.6;
		};

		const s = u.stars;
		if (this.realStars?.visible)
			for (let i = 0; i < s.count; i++) {
				if (!u.hasStarKey(i)) continue;
				const sc = star(s.f32[i * 5], s.f32[i * 5 + 1], s.f32[i * 5 + 2], s.f32[i * 5 + 3]);
				if (sc < bestScore) {
					bestScore = sc;
					bestStar = i;
					bestCell = null;
				}
			}
		let bestCellI = -1;
		if (this.starStream)
			for (const v of this.starStream.cells.values()) {
				const c = v.cell;
				for (let i = 0; i < c.count; i++) {
					const sc = star(
						c.origin.x + c.local[i * 3],
						c.origin.y + c.local[i * 3 + 1],
						c.origin.z + c.local[i * 3 + 2],
						c.absMag[i]
					);
					if (sc < bestScore) {
						bestScore = sc;
						bestCell = c;
						bestCellI = i;
						bestStar = -1;
					}
				}
			}
		if (bestStar >= 0) best = u.starKey(bestStar);
		else if (bestCell) best = generatedStarKey(bestCell, bestCellI);

		// galaxies: bright enough to see, under the pointer, scored like a faint star
		const lim = this.galaxyLimit.value;
		const galaxy = (x: number, y: number, z: number, diam: number, absK: number): number => {
			if (!projectToScreen(vp, eye, x, y, z, w, h, sp) || sp.d < diam * 1.2) return Infinity;
			const pxSize = (diam / sp.d) * this.proj.value;
			const app = absK + 5 * Math.log10(sp.d / 10);
			if (app > lim) return Infinity;
			const dx = sp.x - px;
			const dy = sp.y - py;
			const r = Math.max(R, pxSize * 0.5);
			if (dx * dx + dy * dy > r * r) return Infinity;
			return Math.hypot(dx, dy) * (pxSize > 30 ? 0.3 : 1) + 2 + (app - lim) * 0.5;
		};
		const f = u.cat.f32;
		let bestGalaxy = -1;
		for (let i = 0; i < u.cat.count; i++) {
			const k = i * 7;
			const sc = galaxy(f[k], f[k + 1], f[k + 2], f[k + 3], f[k + 6]);
			if (sc < bestScore) {
				bestScore = sc;
				bestGalaxy = i;
			}
		}
		if (bestGalaxy >= 0) best = `gal:${bestGalaxy}`;
		if (this.galaxyStream)
			for (const v of this.galaxyStream.list)
				for (const g of v.cell.sprites) {
					const sc = galaxy(g.pos.x, g.pos.y, g.pos.z, g.diameter, g.absK);
					if (sc < bestScore) {
						bestScore = sc;
						best = g.key;
					}
				}
		const mw = u.milkyWay;
		const sc = galaxy(mw.center.x, mw.center.y, mw.center.z, mw.radius * 2, mw.absK);
		if (sc < bestScore) {
			bestScore = sc;
			best = MILKY_WAY_KEY;
		}

		// stations within reach: under the pointer (or its model) they win over the sky behind
		const st = u.stationList;
		for (let j = 0; j < st.length; j++) {
			const q = st[j].pos;
			if (!projectToScreen(vp, eye, q.x, q.y, q.z, w, h, sp) || sp.d >= NEAR_PC) continue;
			const r = Math.max(R, (STATION_SIZE_PC / sp.d) * this.proj.value * 0.5);
			const d = Math.hypot(sp.x - px, sp.y - py);
			if (d > r) continue;
			const score = d - 1000;
			if (score < bestScore) {
				bestScore = score;
				best = st[j].key;
			}
		}
		return best;
	}

	// ---------- labels ----------

	/** Projects into `this.sp` with the current `this.vp`; true when on screen (with a margin). */
	private readonly onScreen = (x: number, y: number, z: number): boolean => {
		const sp = this.sp;
		const { w, h } = this.size;
		return (
			projectToScreen(this.vp.elements, this.flight.pos, x, y, z, w, h, sp) &&
			sp.x > -40 &&
			sp.y > -20 &&
			sp.x < w + 40 &&
			sp.y < h + 20
		);
	};

	private updateLabels(u: Universe) {
		const L = this.labels;
		const ship = this.ship;
		if (!L || !ship) return;
		this.vp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
		const eye = this.flight.pos;
		const { w, h } = this.size;
		const sp = this.sp;
		const lim = this.galaxyLimit.value;
		const onScreen = this.onScreen;

		L.begin();
		const t = this.flight.autopilot ? this.target : null;
		if (t && onScreen(t.pos.x, t.pos.y, t.pos.z))
			L.offer(t.key, t.name, sp.x, sp.y, -99, true, t.kind === 'station');
		const sel = this.selected;
		if (sel && onScreen(sel.pos.x, sel.pos.y, sel.pos.z))
			L.offer(sel.key, sel.name, sp.x, sp.y, -99, true, sel.kind === 'station');

		// stations within reach, brighter as you come closer (just showing at the edge of reach)
		const st = u.stationList;
		for (let j = 0; j < st.length; j++) {
			const q = st[j].pos;
			if (onScreen(q.x, q.y, q.z) && sp.d < NEAR_PC)
				L.offer(
					st[j].key,
					st[j].name,
					sp.x,
					sp.y,
					1.8 + 5 * Math.log10(sp.d / NEAR_PC),
					false,
					true
				);
		}

		for (let k = 0; k < this.genLabelCount; k++) {
			const x = this.genLabelPos[k * 3];
			const y = this.genLabelPos[k * 3 + 1];
			const z = this.genLabelPos[k * 3 + 2];
			if (onScreen(x, y, z))
				L.offer(this.genLabelKeys[k], this.genLabelNames[k], sp.x, sp.y, k * 0.25, false);
		}
		const s = u.stars.f32;
		if (this.realStars?.visible)
			for (let j = 0; j < this.labelStars.length; j++) {
				const st = this.labelStars[j];
				const i = st.i;
				if (onScreen(s[i * 5], s[i * 5 + 1], s[i * 5 + 2]))
					L.offer(st.key, st.name, sp.x, sp.y, apparentMagnitude(s[i * 5 + 3], sp.d), false);
			}
		const f = u.cat.f32;
		for (let j = 0; j < this.labelGalaxies.length; j++) {
			const gl = this.labelGalaxies[j];
			const k = gl.i * 7;
			const diam = f[k + 3];
			if (!onScreen(f[k], f[k + 1], f[k + 2]) || sp.d < diam * 1.2) continue;
			const px = (diam / sp.d) * this.proj.value;
			// big on screen, or a well-known one that is bright for where you are
			const score = Math.min(
				gl.famous ? f[k + 6] + 5 * Math.log10(sp.d / 10) - lim + 8 : 99,
				px > 40 ? 0 : 99
			);
			L.offer(gl.key, gl.name, sp.x, sp.y, score, false);
		}
		const mw = u.milkyWay;
		if (
			mw.center.distanceTo(eye) > mw.radius * 2.4 &&
			onScreen(mw.center.x, mw.center.y, mw.center.z)
		)
			L.offer(
				MILKY_WAY_KEY,
				mw.name,
				sp.x,
				sp.y,
				mw.absK + 5 * Math.log10(sp.d / 10) - lim + 8,
				false
			);

		// keep labels off the ship itself
		const c = this.v1.set(0, 0.4, 0).project(ship.camera);
		const e = this.v2.set(ship.length * 0.56, 0.4, 0).project(ship.camera);
		const sx = (c.x * 0.5 + 0.5) * w;
		const sy = (-c.y * 0.5 + 0.5) * h;
		const hw = Math.abs(e.x - c.x) * 0.5 * w + 12;
		L.commit(sx, sy, ship.ready ? hw : -1e9, ship.ready ? hw * 0.36 : -1e9);

		const T = this.shipTags;
		if (T) {
			T.begin();
			const followId = this.following.id;
			const list = this.ships.closest(eye, Date.now(), followId);
			for (let k = 0; k < list.length; k++) {
				const o = list[k];
				if (onScreen(o.now.x, o.now.y, o.now.z)) T.place(o, sp.x, sp.y, o.id === followId);
			}
			T.commit();
		}
	}

	// ---------- events ----------

	private emitWhere(force: boolean) {
		const nb = this.nearest;
		const near = this.hasNearest && nb.dist < NEAR_PC;
		const lyFromSun = lyFromPc(this.flight.pos.length());
		const was = this.sentWhere;
		// beside a station, it is named rather than its star
		const station = this.stationBeside();
		const nearKey = station ? station.key : near ? nb.key : null;
		const nearName = station ? station.name : near ? nb.name : null;
		const othersNear = this.ships.anyWithin(this.flight.pos, NEARBY_PC, Date.now());
		if (
			!force &&
			was &&
			was.near === nearName &&
			was.nearKey === nearKey &&
			was.region === this.region.name &&
			was.regionKey === this.region.key &&
			was.othersNear === othersNear &&
			Math.abs(was.lyFromSun - lyFromSun) <= Math.max(1e-4, lyFromSun * 1e-3)
		)
			return;
		this.whereAt = performance.now();
		this.sentWhere = {
			near: nearName,
			nearKey,
			lyFromSun,
			region: this.region.name,
			regionKey: this.region.key,
			othersNear
		};
		this.events.emit('where', this.sentWhere);
	}

	private emitFlight(force: boolean) {
		const f = this.flight;
		const mode: FlightMode = f.mode;
		const ap = this.placeAutopilot();
		const following = this.following.id;
		const speedLyPerSec = lyFromPc(f.speed);
		const lyToGo = ap ? lyFromPc(f.distanceToGo()) : 0;
		const was = this.sentFlight;
		if (
			!force &&
			was &&
			was.mode === mode &&
			was.target?.key === ap?.key &&
			(was.following?.id ?? null) === following &&
			was.throttle === f.throttle &&
			was.boost === f.boost &&
			Math.abs(was.thrust - f.thrust) < 0.02 &&
			close(was.speedLyPerSec, speedLyPerSec) &&
			close(was.target?.lyToGo ?? 0, lyToGo)
		)
			return;
		this.flightAt = performance.now();
		this.sentFlight = {
			mode,
			speedLyPerSec,
			target: ap
				? { key: ap.key, name: this.target?.name ?? this.universe?.name(ap.key) ?? '', lyToGo }
				: null,
			throttle: f.throttle,
			thrust: f.thrust,
			boost: f.boost,
			following: following ? { id: following } : null
		};
		this.events.emit('flight', this.sentFlight);
	}

	/** The autopilot flying to a place (not chasing a ship), until it has arrived. */
	private placeAutopilot() {
		const ap = this.flight.autopilot;
		return ap && !ap.reached && ap.key !== FOLLOW_KEY ? ap : null;
	}
}
