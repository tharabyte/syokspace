// Colours in these shaders are tuned as they look on screen. Each one converts its colour with
// premulToLinear before writing, because the postprocessing chain works in linear light
// and converts to the screen once, at the end.
// Positions are split into a high and a low float so the GPU can subtract the
// camera position with near double precision: a star 1 AU away stays steady even
// when both are hundreds of millions of light years from the Sun.
export const rteChunk = /* glsl */ `
  attribute vec3 posLow;
  uniform vec3 uCamHigh;
  uniform vec3 uCamLow;
  vec3 rteRel() { return (position - uCamHigh) + (posLow - uCamLow); }
`;

// Stars are drawn by brightness as seen from the camera: absolute magnitude plus
// distance gives apparent magnitude, which sets size and opacity. One draw call for all stars.
export const starVertex = /* glsl */ `
  ${rteChunk}
  attribute float absMag;
  attribute vec3 tint;
  uniform float uPixelRatio;
  uniform float uExposure;
  uniform float uHideNear;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vCore;
  varying float vSize;
  void main() {
    vec4 mv = viewMatrix * vec4(rteRel(), 1.0);
    float d = max(length(mv.xyz), 1e-9);
    float m = absMag + 5.0 * log(d) / log(10.0) - 5.0;
    float I = pow(10.0, -0.4 * (m - uExposure));
    float size = 1.9 * pow(I, 0.33);
    float alpha = clamp(I * 1.6, 0.0, 1.0);
    if (d < uHideNear) { alpha = 0.0; }
    size = clamp(size, 1.5, 90.0);
    vCore = clamp((size - 3.0) / 14.0, 0.0, 1.0);
    vColor = tint;
    vAlpha = alpha;
    vSize = size;
    gl_PointSize = size * uPixelRatio;
    gl_Position = projectionMatrix * mv;
    // No depth buffer is used; keep z well inside the clip range (near/far span is huge).
    gl_Position.z = 0.5 * gl_Position.w - 5e-7;
  }
`;

export const starFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vCore;
  varying float vSize;
  vec4 premulToLinear(vec4 c) { if (c.a <= 0.0) return c; return vec4(sRGBTransferEOTF(vec4(c.rgb / c.a, 1.0)).rgb * c.a, c.a); }
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    // small points get a flat profile so a 1-2px star still shows its light
    float k = mix(1.2, 11.0, smoothstep(2.0, 14.0, vSize));
    float core = exp(-r * r * k);
    float halo = exp(-r * 3.2) * 0.55 * (0.25 + vCore);
    float spike = 0.0;
    if (vCore > 0.25) {
      float ax = exp(-abs(p.x) * 90.0) * exp(-abs(p.y) * 5.0);
      float ay = exp(-abs(p.y) * 90.0) * exp(-abs(p.x) * 5.0);
      spike = (ax + ay) * 0.35 * vCore;
    }
    vec3 c = mix(vColor, vec3(1.0), core * 0.75);
    float a = (core + halo + spike) * vAlpha;
    gl_FragColor = premulToLinear(vec4(c * a, a));
  }
`;

// Places that hold notes glow warm. Busier ones glow stronger; far away the glow shrinks
// but never goes out, so notes can be spotted from across the universe.
export const markerVertex = /* glsl */ `
  ${rteChunk}
  attribute float weight;
  attribute float state;
  attribute float born;   // uTime when this place got its first note; -1 = always there
  attribute vec3 tint;    // a station's own colour
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uScale;
  varying float vWeight;
  varying float vState;
  varying float vFar;
  varying float vBorn;
  varying vec3 vTint;
  void main() {
    vTint = tint;
    // a new place springs in: overshoots, then settles, with a flash
    float age = born < 0.0 ? 99.0 : max(uTime - born, 0.0);
    float pop = smoothstep(0.0, 0.25, age) * (1.0 + 0.45 * exp(-age * 3.0) * sin(age * 8.0));
    vBorn = born < 0.0 ? 0.0 : exp(-age * 1.2);
    vec4 mv = viewMatrix * vec4(rteRel(), 1.0);
    float d = length(mv.xyz);
    vWeight = weight;
    vState = state;
    float pulse = 1.0 + 0.08 * sin(uTime * 1.3 + float(gl_VertexID) * 2.3);
    float near = clamp(1.6 - log(d / uScale + 1.0) / log(10.0) * 0.2, 0.0, 1.0);
    vFar = 1.0 - near;
    // while new, the point is drawn larger so the ring can spread out from it
    float boost = state > 0.5 && state < 1.5 ? 1.3 : state > 2.5 && state < 3.5 ? 1.45 : 1.0;
    float size = mix(9.0, 22.0 + 10.0 * weight, near) * pulse * boost * pop * (1.0 + vBorn * 3.0);
    gl_PointSize = size * uPixelRatio;
    gl_Position = projectionMatrix * mv;
    gl_Position.z = 0.5 * gl_Position.w - 5e-7;
  }
`;

export const markerFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uMine;
  uniform float uTime;
  varying float vWeight;
  varying float vState;
  varying float vFar;
  varying float vBorn;
  varying vec3 vTint;
  vec4 premulToLinear(vec4 c) { if (c.a <= 0.0) return c; return vec4(sRGBTransferEOTF(vec4(c.rgb / c.a, 1.0)).rgb * c.a, c.a); }
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    // new: keep the glow its usual size inside the bigger point, and send a ring outwards
    float g = 1.0 + vBorn * 3.0;
    float rr = r * g;
    float core = exp(-rr * rr * 22.0) * (1.0 + vBorn * 2.0);
    float halo = exp(-rr * rr * 4.5) * (0.35 + 0.4 * vWeight);
    float ringR = 1.0 - vBorn;
    halo += vBorn * exp(-pow((r - ringR) * 14.0, 2.0)) * 0.9;
    bool isMine = vState > 1.5 && vState < 2.5;
    bool fresh = vState > 2.5 && vState < 3.5;
    bool sealed = vState > 3.5 && vState < 4.5;
    bool station = vState > 4.5;
    vec3 col = isMine ? uMine : fresh ? mix(uColor, vec3(1.0), 0.45) : uColor;
    float a = core * 0.8 + halo;
    // the open place gets a thin ring as well
    if ((vState > 0.5 && vState < 1.5) || vState > 5.5) a += smoothstep(0.78, 0.84, r) * (1.0 - smoothstep(0.88, 0.95, r)) * 0.8;
    // a station: its own colour, with a small steady ring of its own
    if (station) { col = vTint; a += smoothstep(0.42, 0.47, r) * (1.0 - smoothstep(0.52, 0.57, r)) * 0.6; }
    // something new for you: a soft ring keeps breathing outwards, every two seconds
    if (fresh) {
      float t = fract(uTime * 0.5);
      float ringAt = 0.35 + t * 0.6;
      a += exp(-pow((r - ringAt) * 16.0, 2.0)) * (1.0 - t) * 0.9;
    }
    // sealed: a dim, closed light with a thin steady rim
    if (sealed) {
      a = core * 0.5 + halo * 0.35 + smoothstep(0.5, 0.56, r) * (1.0 - smoothstep(0.6, 0.66, r)) * 0.55;
      col = mix(uColor, vec3(0.75, 0.78, 0.9), 0.55);
    }
    a *= mix(1.0, 0.55, vFar);
    gl_FragColor = premulToLinear(vec4(col * a, a));
  }
`;

// Real Milky Way photograph (NASA SVS Deep Star Maps 2020, star-free layer),
// wrapped on a sphere that always surrounds the camera.
export const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
    gl_Position = vec4(p.xy, 0.5 * p.w, p.w);
  }
`;

export const skyFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uStrength;
  varying vec3 vDir;
  const float PI = 3.141592653589793;
  vec4 premulToLinear(vec4 c) { if (c.a <= 0.0) return c; return vec4(sRGBTransferEOTF(vec4(c.rgb / c.a, 1.0)).rgb * c.a, c.a); }
  void main() {
    vec3 d = normalize(vDir);
    // three.js axes back to equatorial: x = x, y = -z, z = y
    float ra = atan(-d.z, d.x);
    float dec = asin(clamp(d.y, -1.0, 1.0));
    vec2 uv = vec2(0.5 - ra / (2.0 * PI), 0.5 + dec / PI);
    uv.x = fract(uv.x);
    vec3 c = texture2D(uMap, uv).rgb;
    gl_FragColor = premulToLinear(vec4(c * uStrength, 1.0));
  }
`;

// A distant galaxy: one sprite, sized by its real angular size, brightness by
// distance, with a hint of spiral structure once it is big enough to see.
export const galaxyVertex = /* glsl */ `
  ${rteChunk}
  attribute float diam;
  attribute vec3 gnorm;
  attribute float kind;
  attribute float absK;
  attribute float seed;
  uniform float uPixelRatio;
  uniform float uProj;
  uniform float uLimit;
  varying vec2 vAxis;
  varying float vBa;
  varying float vKind;
  varying float vAlpha;
  varying float vSeed;
  varying float vPx;
  void main() {
    vec4 mv = viewMatrix * vec4(rteRel(), 1.0);
    float d = max(length(mv.xyz), 1.0);
    float px = diam / d * uProj;
    float app = absK + 5.0 * log(d / 10.0) / log(10.0);
    float I = pow(10.0, -0.4 * (app - uLimit));
    float size = max(px * 1.25, 1.6 + 2.4 * pow(clamp(I, 0.0, 40.0), 0.25));
    float near = smoothstep(diam * 3.0, diam * 4.6, d);
    // the disc as it really faces us: squashed by its tilt, long axis across its spin axis
    vec3 l = normalize(mv.xyz);
    vec3 nv = normalize(mat3(viewMatrix) * gnorm);
    float c = abs(dot(nv, l));
    vBa = kind < 0.5 ? 0.78 : kind < 1.5 ? max(c, 0.3) : kind > 2.5 ? max(c, 0.45) : max(c, 0.13);
    vec3 np = nv - l * dot(nv, l);
    vec2 ax = vec2(np.x, -np.y);
    vAxis = length(ax) > 1e-4 ? normalize(ax) : vec2(0.0, 1.0);
    // up close a galaxy gets bigger, not brighter: its surface brightness stays the same
    vAlpha = min(clamp(I, 0.0, 1.0), 0.55) * near;
    vKind = kind; vSeed = seed; vPx = px;
    gl_PointSize = clamp(size, 0.0, 1400.0) * uPixelRatio;
    gl_Position = projectionMatrix * mv;
    gl_Position.z = 0.5 * gl_Position.w - 5e-7;
    if (vAlpha < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

export const galaxyFragment = /* glsl */ `
  varying vec2 vAxis;
  varying float vBa;
  varying float vKind;
  varying float vAlpha;
  varying float vSeed;
  varying float vPx;
  vec4 premulToLinear(vec4 c) { if (c.a <= 0.0) return c; return vec4(sRGBTransferEOTF(vec4(c.rgb / c.a, 1.0)).rgb * c.a, c.a); }
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float s = vAxis.x, c = vAxis.y;
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    p.y /= max(vBa, 0.1);
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    vec3 warm = vec3(1.0, 0.84, 0.64);
    vec3 cool = vec3(0.72, 0.8, 1.0);
    float detail = smoothstep(10.0, 60.0, vPx);
    float a;
    vec3 col;
    if (vKind < 1.5) {
      a = exp(-r * r * 7.0) * 0.9 + exp(-r * 3.5) * 0.35;
      col = warm;
    } else {
      float core = exp(-r * r * 60.0) * 1.3;
      float disk = exp(-r * 3.4);
      float th = atan(p.y, p.x);
      float arm = 0.5 + 0.5 * cos(2.0 * th - log(r + 0.04) * 4.2 + vSeed * 6.283);
      float clump = vKind > 2.5 ? 0.6 + 0.4 * sin(p.x * 17.0 + vSeed * 9.0) * sin(p.y * 13.0) : 1.0;
      disk *= mix(1.0, (0.35 + 0.95 * arm) * clump, detail);
      a = core + disk * 0.85;
      col = mix(cool, warm, clamp(core * 1.5, 0.0, 1.0));
    }
    a *= vAlpha * smoothstep(1.0, 0.75, r);
    gl_FragColor = premulToLinear(vec4(col * a, a));
  }
`;

// A galaxy seen from close up or from inside: many soft world-sized particles.
export const cloudVertex = /* glsl */ `
  attribute vec3 color;
  attribute float psize;
  uniform float uPixelRatio;
  uniform float uProj;
  uniform float uBright;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float d = max(length(mv.xyz), 1e-3);
    float px = psize / d * uProj;
    float a = uBright * smoothstep(psize * 3.0, psize * 12.0, d);
    if (px < 1.0) { a *= px; px = 1.0; }
    if (px > 48.0) { a *= 48.0 / px; px = 48.0; }
    vColor = color;
    vAlpha = a;
    gl_PointSize = px * uPixelRatio;
    gl_Position = projectionMatrix * mv;
    gl_Position.z = 0.5 * gl_Position.w - 5e-7;
    if (a < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

export const cloudFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  vec4 premulToLinear(vec4 c) { if (c.a <= 0.0) return c; return vec4(sRGBTransferEOTF(vec4(c.rgb / c.a, 1.0)).rgb * c.a, c.a); }
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r2 = dot(p, p) * 4.0;
    if (r2 > 1.0) discard;
    float a = exp(-r2 * 3.5) * vAlpha;
    gl_FragColor = premulToLinear(vec4(vColor * a, a));
  }
`;
