/** B-V colour index to temperature (Ballesteros 2012), then to a soft display tint. */
export function bvToTemp(bv: number) {
  const b = Math.min(Math.max(bv, -0.4), 2.0);
  return 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
}

export function tempToRgb(kelvin: number): [number, number, number] {
  const t = kelvin / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const c = (v: number) => Math.min(255, Math.max(0, v)) / 255;
  return [c(r), c(g), c(b)];
}

export function bvToRgb(bv: number): [number, number, number] {
  const [r, g, b] = tempToRgb(bvToTemp(bv));
  // Real stars look mostly white to the eye; keep a hint of the colour.
  const k = 0.72;
  return [1 - k + k * r, 1 - k + k * g, 1 - k + k * b];
}

export function bvToCss(bv: number) {
  const [r, g, b] = tempToRgb(bvToTemp(bv));
  return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
}

export function describeClass(k: number): string {
  return ['Blue giant (O)', 'Blue-white (B)', 'White (A)', 'Yellow-white (F)', 'Yellow, like the Sun (G)', 'Orange (K)', 'Red (M)', 'White dwarf'][k] ?? 'Unclassified';
}
