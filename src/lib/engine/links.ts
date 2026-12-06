// Link lines: calm dotted lines between places, in the link colour. Each frame the CPU works out
// where every line crosses the screen, in double precision relative to the camera, cut where it
// passes behind you and at the screen edge, and lays round dots along it at an even spacing on
// screen. The GPU only draws the dots, so the lines hold steady at any distance from the Sun and
// across every change of scale, with nothing to animate.
import {
	BufferAttribute,
	BufferGeometry,
	Color,
	CustomBlending,
	OneFactor,
	OneMinusSrcAlphaFactor,
	Points,
	ShaderMaterial,
	Vector2
} from 'three';
import type { LinkLine, PlaceKey } from './api.ts';

/** Space between dots along a line on screen, CSS px. */
export const DOT_SPACING = 7;
/** Space kept clear around each end, so the star or galaxy itself stays clear, CSS px. */
export const DOT_GAP = 9;
/** Past the gap, dots fade in over this, CSS px. */
const DOT_FADE = 22;
/** Dots are laid this far past the screen edge, so a dot half off screen is still drawn, CSS px. */
const MARGIN = 6;
/** Dot diameter, CSS px. */
const DOT_SIZE = 2.6;
const OPACITY = 0.55;
/** Most lines drawn at once; more are left out. */
export const MAX_LINKS = 64;
/** Most dots on one line (a line across a 4K screen needs about 650). */
const MAX_DOTS = 1024;

const vertex = /* glsl */ `
  // position: x, y on screen in CSS px (y down), and the dot's alpha
  uniform vec2 uViewport;
  uniform float uPixelRatio;
  uniform float uSize;
  varying float vAlpha;
  void main() {
    vAlpha = position.z;
    gl_Position = vec4(position.x / uViewport.x * 2.0 - 1.0, 1.0 - position.y / uViewport.y * 2.0, 0.0, 1.0);
    gl_PointSize = uSize * uPixelRatio;
  }
`;

const fragment = /* glsl */ `
  // uColor is linear already (the palette converts the token); written premultiplied
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.4, 1.0, r)) * vAlpha * uOpacity;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

// the part of the line kept by clipping, 0..1 from A to B; module scratch, so no allocation
let T0 = 0;
let T1 = 1;

/** Keeps the part of [T0, T1] where a plane distance going linearly from pa to pb is not negative. */
function clip(pa: number, pb: number) {
	if (pa < 0 && pb < 0) {
		T0 = 1;
		T1 = 0;
	} else if (pa < 0) T0 = Math.max(T0, pa / (pa - pb));
	else if (pb < 0) T1 = Math.min(T1, pa / (pa - pb));
}

/** Clip coordinates to screen CSS px (y down). */
const toX = (cx: number, cw: number, w: number) => ((cx / cw) * 0.5 + 0.5) * w;
const toY = (cy: number, cw: number, h: number) => (-(cy / cw) * 0.5 + 0.5) * h;

const smooth = (e0: number, e1: number, x: number) => {
	const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
	return t * t * (3 - 2 * t);
};

/**
 * Lays the dots of line `j` (ends[j*6..j*6+5]: A then B, parsecs) on a `w` x `h` screen, seen
 * through the view-projection `vp` of a camera at the origin placed at `eye`. Writes x, y (CSS px)
 * and alpha per dot into `out` from dot `at`, at most `room` dots, and returns how many it wrote.
 * Dots are counted from an end of the line, so they stay put on it as the camera moves.
 */
export function linkDots(
	vp: ArrayLike<number>,
	eye: { x: number; y: number; z: number },
	ends: Float64Array,
	j: number,
	w: number,
	h: number,
	out: Float32Array,
	at: number,
	room: number
): number {
	if (room <= 0 || w <= 0 || h <= 0) return 0;
	const o = j * 6;
	const ax = ends[o] - eye.x;
	const ay = ends[o + 1] - eye.y;
	const az = ends[o + 2] - eye.z;
	const bx = ends[o + 3] - eye.x;
	const by = ends[o + 4] - eye.y;
	const bz = ends[o + 5] - eye.z;
	// clip coordinates
	const xa = vp[0] * ax + vp[4] * ay + vp[8] * az + vp[12];
	const ya = vp[1] * ax + vp[5] * ay + vp[9] * az + vp[13];
	const wa = vp[3] * ax + vp[7] * ay + vp[11] * az + vp[15];
	const xb = vp[0] * bx + vp[4] * by + vp[8] * bz + vp[12];
	const yb = vp[1] * bx + vp[5] * by + vp[9] * bz + vp[13];
	const wb = vp[3] * bx + vp[7] * by + vp[11] * bz + vp[15];
	// in front of the camera by a hair, relative to the line's size
	const eps = 1e-9 * Math.max(Math.hypot(ax, ay, az), Math.hypot(bx, by, bz)) + 1e-300;
	const kx = 1 + (2 * MARGIN) / w;
	const ky = 1 + (2 * MARGIN) / h;
	T0 = 0;
	T1 = 1;
	clip(wa - eps, wb - eps);
	clip(kx * wa - xa, kx * wb - xb);
	clip(kx * wa + xa, kx * wb + xb);
	clip(ky * wa - ya, ky * wb - yb);
	clip(ky * wa + ya, ky * wb + yb);
	if (T0 >= T1) return 0;

	const cw0 = wa + (wb - wa) * T0;
	const cw1 = wa + (wb - wa) * T1;
	const x0 = toX(xa + (xb - xa) * T0, cw0, w);
	const y0 = toY(ya + (yb - ya) * T0, cw0, h);
	const x1 = toX(xa + (xb - xa) * T1, cw1, w);
	const y1 = toY(ya + (yb - ya) * T1, cw1, h);
	const len = Math.hypot(x1 - x0, y1 - y0);
	if (!(len > 1e-6)) return 0;
	const dx = (x1 - x0) / len;
	const dy = (y1 - y0) / len;

	// the ends in front of the camera, on screen (or off it); the one nearer the middle anchors
	const frontA = wa > eps;
	const frontB = wb > eps;
	const sax = frontA ? toX(xa, wa, w) : 0;
	const say = frontA ? toY(ya, wa, h) : 0;
	const sbx = frontB ? toX(xb, wb, w) : 0;
	const sby = frontB ? toY(yb, wb, h) : 0;
	if (frontA && frontB && Math.hypot(sbx - sax, sby - say) < 2 * DOT_GAP + DOT_SPACING) return 0;
	const useA =
		frontA &&
		(!frontB || Math.hypot(sax - w / 2, say - h / 2) <= Math.hypot(sbx - w / 2, sby - h / 2));
	const sx = useA ? sax : sbx;
	const sy = useA ? say : sby;
	// distances along the line from the anchor
	const tp0 = (x0 - sx) * dx + (y0 - sy) * dy;
	const tp1 = (x1 - sx) * dx + (y1 - sy) * dy;
	const tA = frontA ? (sax - sx) * dx + (say - sy) * dy : Number.NaN;
	const tB = frontB ? (sbx - sx) * dx + (sby - sy) * dy : Number.NaN;

	let n = 0;
	const kEnd = Math.floor(tp1 / DOT_SPACING);
	for (let k = Math.ceil(tp0 / DOT_SPACING); k <= kEnd && n < room; k++) {
		const t = k * DOT_SPACING;
		let fromEnd = Infinity;
		if (frontA) fromEnd = Math.abs(t - tA);
		if (frontB) fromEnd = Math.min(fromEnd, Math.abs(t - tB));
		if (fromEnd < DOT_GAP) continue;
		const alpha = smooth(DOT_GAP - 2, DOT_GAP + DOT_FADE, fromEnd);
		const q = (at + n) * 3;
		out[q] = sx + t * dx;
		out[q + 1] = sy + t * dy;
		out[q + 2] = alpha;
		n++;
	}
	return n;
}

/** The link lines in the scene: one Points object with every dot of every line. */
export class LinkLayer {
	readonly material: ShaderMaterial;
	readonly points: Points;
	private readonly ends = new Float64Array(MAX_LINKS * 6);
	private n = 0;
	private dots = new Float32Array(0);
	private readonly viewport = { value: new Vector2(1, 1) };

	constructor(color: Color, pixelRatio: { value: number }) {
		this.material = new ShaderMaterial({
			uniforms: {
				uViewport: this.viewport,
				uPixelRatio: pixelRatio,
				uSize: { value: DOT_SIZE },
				uColor: { value: color.clone() },
				uOpacity: { value: OPACITY }
			},
			vertexShader: vertex,
			fragmentShader: fragment,
			transparent: true,
			depthTest: false,
			depthWrite: false,
			blending: CustomBlending,
			blendSrc: OneFactor,
			blendDst: OneMinusSrcAlphaFactor
		});
		this.points = new Points(this.geometry(0), this.material);
		this.points.frustumCulled = false;
		this.points.visible = false;
		// over the stars and galaxies; the ship is drawn after the universe, so it stays on top
		this.points.renderOrder = 5;
	}

	get lineCount(): number {
		return this.n;
	}

	/**
	 * Replaces the lines. Unknown places (resolve gives null), a place linked to itself and a pair
	 * given twice (either way round) are left out.
	 */
	set(
		lines: readonly LinkLine[],
		resolve: (key: PlaceKey) => { x: number; y: number; z: number } | null
	): void {
		const seen = new Set<string>();
		let n = 0;
		for (const line of lines) {
			if (n >= MAX_LINKS) break;
			const { from, to } = line;
			if (from === to) continue;
			const pair = from < to ? `${from}\n${to}` : `${to}\n${from}`;
			if (seen.has(pair)) continue;
			const a = resolve(from);
			const b = resolve(to);
			if (!a || !b) continue;
			seen.add(pair);
			const o = n * 6;
			this.ends[o] = a.x;
			this.ends[o + 1] = a.y;
			this.ends[o + 2] = a.z;
			this.ends[o + 3] = b.x;
			this.ends[o + 4] = b.y;
			this.ends[o + 5] = b.z;
			n++;
		}
		this.n = n;
		if (this.dots.length !== n * MAX_DOTS * 3) {
			const old = this.points.geometry;
			this.points.geometry = this.geometry(n * MAX_DOTS);
			old.dispose();
		}
		if (!n) this.points.visible = false;
	}

	/** Lays the dots for this frame. No allocation. */
	update(vp: ArrayLike<number>, eye: { x: number; y: number; z: number }, w: number, h: number) {
		if (!this.n) {
			this.points.visible = false;
			return;
		}
		this.viewport.value.set(w, h);
		let count = 0;
		for (let j = 0; j < this.n; j++)
			count += linkDots(vp, eye, this.ends, j, w, h, this.dots, count, MAX_DOTS);
		const geo = this.points.geometry;
		geo.setDrawRange(0, count);
		this.points.visible = count > 0;
		if (count > 0) geo.getAttribute('position').needsUpdate = true;
	}

	dispose(): void {
		this.points.removeFromParent();
		this.points.geometry.dispose();
		this.material.dispose();
		this.n = 0;
	}

	private geometry(dots: number): BufferGeometry {
		this.dots = new Float32Array(dots * 3);
		const g = new BufferGeometry();
		g.setAttribute('position', new BufferAttribute(this.dots, 3));
		g.setDrawRange(0, 0);
		return g;
	}
}
