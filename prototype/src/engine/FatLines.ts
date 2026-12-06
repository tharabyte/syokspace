import * as THREE from 'three';

/**
 * Lines with a real width in pixels, soft edges and a glow, so links stay readable from
 * any distance (WebGL's own lines are one pixel and vanish from afar). Positions use the
 * same high/low split as everything else, so they hold steady anywhere in the universe.
 * Each segment is a quad; the vertex shader turns it to face the screen.
 */

const vertex = /* glsl */ `
  attribute vec3 aHiA; attribute vec3 aLoA;
  attribute vec3 aHiB; attribute vec3 aLoB;
  attribute vec2 aSide;   // x: 0 at A, 1 at B; y: -1 or 1 across the line
  uniform vec3 uCamHigh; uniform vec3 uCamLow;
  uniform vec2 uViewport;
  uniform float uWidth;   // core width, px
  uniform float uGlow;    // glow width each side, px
  varying float vAcross;  // -1..1 across the full ribbon
  // 0..1 from A to B, linear on screen: sent as (along * w, w) and divided per pixel, so
  // perspective does not squash it when one end is much nearer than the other
  varying vec2 vAlongW;
  varying float vLenPx;
  varying float vHalf;
  varying float vFromB;   // 1: dots are counted from B, because A is off screen

  // keeps the part of [t0, t1] where pa..pb (a clip-plane distance) is not negative
  void clipTo(float pa, float pb, inout float t0, inout float t1) {
    if (pa < 0.0 && pb < 0.0) { t0 = 1.0; t1 = 0.0; return; }
    if (pa < 0.0) t0 = max(t0, pa / (pa - pb));
    else if (pb < 0.0) t1 = min(t1, pa / (pa - pb));
  }

  vec3 rel(vec3 h, vec3 l) { return (h - uCamHigh) + (l - uCamLow); }

  void main() {
    vec4 a = viewMatrix * vec4(rel(aHiA, aLoA), 1.0);
    vec4 b = viewMatrix * vec4(rel(aHiB, aLoB), 1.0);
    // Clip to the screen (plus a margin) in clip space, before dividing by w. Cutting only
    // at the camera left one end millions of pixels away when it passed behind you, and the
    // line then drew as a thick striped band.
    vec4 ca = projectionMatrix * a, cb = projectionMatrix * b;
    float eps = 1e-7 * max(1.0, min(length(a.xyz), length(b.xyz)));
    vec2 k = 1.0 + 400.0 / uViewport;
    float t0 = 0.0, t1 = 1.0;
    clipTo(ca.w - eps, cb.w - eps, t0, t1);
    clipTo(k.x * ca.w - ca.x, k.x * cb.w - cb.x, t0, t1);
    clipTo(k.x * ca.w + ca.x, k.x * cb.w + cb.x, t0, t1);
    clipTo(k.y * ca.w - ca.y, k.y * cb.w - cb.y, t0, t1);
    clipTo(k.y * ca.w + ca.y, k.y * cb.w + cb.y, t0, t1);
    if (t0 >= t1) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vFromB = t0 > 0.0 && t1 >= 1.0 ? 1.0 : 0.0;
    vec4 c0 = mix(ca, cb, t0), c1 = mix(ca, cb, t1);
    ca = c0; cb = c1;
    vec2 sa = ca.xy / ca.w * 0.5 * uViewport, sb = cb.xy / cb.w * 0.5 * uViewport;
    vec2 d = sb - sa;
    float len = length(d);
    vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
    vec2 n = vec2(-dir.y, dir.x);
    vec4 c = aSide.x < 0.5 ? ca : cb;
    float hw = uWidth * 0.5 + uGlow + 1.0;
    // a little past each end too, so the caps are round-ish
    vec2 off = n * aSide.y * hw + dir * (aSide.x < 0.5 ? -1.0 : 1.0) * min(hw * 0.6, len * 0.5);
    c.xy += off / (0.5 * uViewport) * c.w;
    gl_Position = c;
    gl_Position.z = 0.5 * gl_Position.w - 5e-7;
    vAcross = aSide.y;
    vAlongW = vec2(aSide.x, 1.0) * gl_Position.w;
    vLenPx = len;
    vHalf = hw;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uReveal;  // 0..1: how much of the line is drawn, from A; 1 = all
  uniform float uHead;    // brightness of the moving tip while drawing
  uniform float uWidth;
  uniform float uGlow;
  uniform float uTime;
  uniform float uFlow;    // 1: a pulse travels from A to B
  uniform float uMinPx;   // segments shorter than this on screen fade out
  uniform float uDash;    // dot spacing in px; 0 = solid
  varying float vAcross;
  varying vec2 vAlongW;
  varying float vLenPx;
  varying float vHalf;
  varying float vFromB;
  vec4 premulToLinear(vec4 c) { if (c.a <= 0.0) return c; return vec4(sRGBTransferEOTF(vec4(c.rgb / c.a, 1.0)).rgb * c.a, c.a); }
  void main() {
    float vAlong = vAlongW.x / vAlongW.y;
    float px = abs(vAcross) * vHalf;                 // distance from the centre line, px
    float core = 1.0 - smoothstep(uWidth * 0.5 - 0.5, uWidth * 0.5 + 0.7, px);
    float glow = exp(-px * px / max(uGlow * uGlow * 0.35, 0.01)) * 0.35;
    float a = (core + glow);
    if (uDash > 0.0) {
      // round dots, spaced on screen so they look the same near and far
      // counted from the end that is on screen, so the dots stay put on the line
      float dotAlong = vFromB > 0.5 ? 1.0 - vAlong : vAlong;
      float dx = (fract(dotAlong * vLenPx / uDash) - 0.5) * uDash;
      float dd = length(vec2(dx, px));
      float r = uWidth * 0.5 + 0.4;
      a = (1.0 - smoothstep(r - 0.7, r + 0.7, dd)) + exp(-dd * dd / max(uGlow * uGlow * 0.35, 0.01)) * 0.3;
    }
    // tiny on screen: fade, so far-off links don't pile up into specks
    a *= smoothstep(uMinPx * 0.4, uMinPx, vLenPx);
    vec3 col = uColor;
    if (uFlow > 0.5) {
      // a soft pulse at a steady 90 px a second, from the linking note to the one it points to, then a pause
      float period = vLenPx + 360.0;
      float head = mod(uTime * 90.0, period) - 60.0;
      float p = exp(-pow((vAlong * vLenPx - head) / 34.0, 2.0));
      a *= 0.8 + p * 0.6;
      col = mix(col, vec3(1.0), p * 0.25);
    }
    if (uReveal < 1.0) {
      // drawing in (or drawing back): cut at the tip, with a bright head on it
      float tipPx = (uReveal - vAlong) * vLenPx;
      if (tipPx < 0.0) discard;
      float head = exp(-(tipPx * tipPx + px * px) / 40.0) * uHead;
      // the drawn part is solid for a moment, settling into dots behind the tip
      float trail = exp(-max(tipPx, 0.0) / 90.0) * uHead;
      a = max(a, core * trail) + head * 3.0;
      col = mix(col, vec3(1.0), clamp(head, 0.0, 1.0) * 0.7);
    }
    a *= uOpacity;
    if (a < 0.003) discard;
    gl_FragColor = premulToLinear(vec4(col * a, a));
  }
`;

export interface FatLineStyle { color: number; width: number; glow: number; opacity: number; flow?: boolean; minPx?: number; dash?: number }

export function fatLineMaterial(shared: { uCamHigh: THREE.IUniform; uCamLow: THREE.IUniform; uViewport: THREE.IUniform; uTime: THREE.IUniform }, s: FatLineStyle) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      // the hex as it should look on screen (the shader converts it to linear itself)
      uColor: { value: new THREE.Color().setHex(s.color, THREE.LinearSRGBColorSpace) },
      uWidth: { value: s.width }, uGlow: { value: s.glow }, uOpacity: { value: s.opacity },
      uFlow: { value: s.flow ? 1 : 0 }, uMinPx: { value: s.minPx ?? 3 }, uDash: { value: s.dash ?? 0 },
      uReveal: { value: 1 }, uHead: { value: 0 },
    },
    vertexShader: vertex, fragmentShader: fragment,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

/** Segments as pairs of points (doubles, parsecs). */
export function fatLineGeometry(pairs: [THREE.Vector3, THREE.Vector3][]) {
  const n = pairs.length;
  const hiA = new Float32Array(n * 12), loA = new Float32Array(n * 12), hiB = new Float32Array(n * 12), loB = new Float32Array(n * 12);
  const side = new Float32Array(n * 8);
  const index = new Uint32Array(n * 6);
  const corners = [[0, -1], [0, 1], [1, -1], [1, 1]];
  pairs.forEach(([a, b], s) => {
    const ah = [Math.fround(a.x), Math.fround(a.y), Math.fround(a.z)], al = [a.x - ah[0], a.y - ah[1], a.z - ah[2]];
    const bh = [Math.fround(b.x), Math.fround(b.y), Math.fround(b.z)], bl = [b.x - bh[0], b.y - bh[1], b.z - bh[2]];
    for (let v = 0; v < 4; v++) {
      const i = s * 4 + v;
      hiA.set(ah, i * 3); loA.set(al, i * 3); hiB.set(bh, i * 3); loB.set(bl, i * 3);
      side.set(corners[v], i * 2);
    }
    index.set([s * 4, s * 4 + 2, s * 4 + 1, s * 4 + 1, s * 4 + 2, s * 4 + 3], s * 6);
  });
  const g = new THREE.BufferGeometry();
  // three needs a position attribute to know the vertex count; the shader ignores it
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3));
  g.setAttribute('aHiA', new THREE.BufferAttribute(hiA, 3));
  g.setAttribute('aLoA', new THREE.BufferAttribute(loA, 3));
  g.setAttribute('aHiB', new THREE.BufferAttribute(hiB, 3));
  g.setAttribute('aLoB', new THREE.BufferAttribute(loB, 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
