// Ways to come across notes in a big universe: the latest ones, and the ones around you.
import { world } from './ui.svelte';
import { store, visibleNotes, inSky } from './notes.svelte';

/** "Nearby" means within 50 light years. */
export const NEAR_LY = 50;
const NEAR_PC = NEAR_LY / 3.26156;

export function recentNotes(limit = 30) {
  return visibleNotes().filter((n) => !n.removed && inSky(n)).sort((a, b) => b.at - a.at).slice(0, limit);
}

export interface PlaceNotes { key: string; name: string; count: number; dist: number; latest: number }

/** Every place that holds notes, nearest first. Places are worked out once per change to the notes. */
let cacheFor: unknown = null;
let cached: (PlaceNotes & { pos: { distanceTo(v: unknown): number } })[] = [];
export function placesByDistance(): PlaceNotes[] {
  const e = world.engine;
  if (!e) return [];
  if (cacheFor !== store.notes || cached.length === 0) {
    cacheFor = store.notes;
    const m = new Map<string, (typeof cached)[number]>();
    for (const n of visibleNotes()) {
      if (n.removed || !inSky(n)) continue;
      let p = m.get(n.star);
      if (!p) {
        const b = e.body(n.star);
        if (!b) continue;
        p = { key: n.star, name: b.name, count: 0, dist: 0, latest: 0, pos: b.pos };
        m.set(n.star, p);
      }
      p.count++;
      p.latest = Math.max(p.latest, n.at);
    }
    cached = [...m.values()];
  }
  for (const p of cached) p.dist = p.pos.distanceTo(e.ship.pos);
  return cached.slice().sort((a, b) => a.dist - b.dist);
}

export function nearbySummary() {
  const all = placesByDistance();
  const within = all.filter((p) => p.dist < NEAR_PC);
  return { all, within, count: within.reduce((a, p) => a + p.count, 0), nearest: all[0] };
}
