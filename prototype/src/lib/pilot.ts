// A person's colour, shared by their avatar, their ship's running lights and their trail.
const HUES = [32, 200, 268, 160, 340, 12, 220, 96];

export function pilotHue(name: string): number {
  const hash = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return HUES[hash % HUES.length];
}
