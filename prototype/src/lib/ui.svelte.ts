import type { Engine, FrameInfo } from '../engine/Engine';
import type { TravellerInfo } from '../engine/Travellers';
import type { Universe } from '../universe/Universe';
import type { Place } from './notes.svelte';
import { isStationKey, stationOf, canSeeStation } from './stations.svelte';

/** A private station you are not in does not exist for you: no panel, no name. */
export function hiddenStation(key: string) {
  if (!isStationKey(key)) return false;
  const s = stationOf(key);
  return !s || !canSeeStation(s);
}

const KEY_LAYERS = 'syok.layers';
export const ui = $state({
  selected: null as string | null,
  hovered: null as string | null,
  flight: {
    fromSun: 0, speed: 0, throttle: 0, boost: false, autopilot: null, near: null,
    region: 'Solar System', regionKey: 'mw', stars: 'real', galaxies: 'real', travellers: { total: 0, signedIn: 0 }, following: null,
  } as FrameInfo,
  traveller: null as TravellerInfo | null,
  signInOpen: false,
  profileOpen: false,
  searchOpen: false,
  intro: !localStorage.getItem('syok.introSeen'),
  /** when replying from another star: the note being answered and the draft */
  /** crossing a galaxy's edge, for the title card */
  crossing: null as { entering: boolean; name: string; fromSun: number; id: number } | null,
  /** the notes list: latest, or around you */
  feed: null as 'recent' | 'nearby' | 'watching' | null,
  /** a note to bring into view when its place opens */
  focusNote: null as string | null,
  /** the note open in the pop-up, with its thread */
  openNote: null as string | null,
  /** a traveller's page, by their id */
  person: null as string | null,
  /** which lines are drawn: remembered between visits */
  layers: loadLayers(),
  toast: null as { text: string; id: number } | null,
  /** a question to answer before something that cannot be undone easily */
  confirm: null as { title: string; body: string; quote?: string; action: string; cancel?: string; danger?: boolean; run: () => void } | null,
});

function loadLayers(): { links: boolean; mine: boolean } {
  try { return { links: true, mine: true, ...JSON.parse(localStorage.getItem(KEY_LAYERS) ?? '{}') }; } catch { return { links: true, mine: true }; }
}
/** Keep the layer switches for next time. */
export function saveLayers() {
  try { localStorage.setItem(KEY_LAYERS, JSON.stringify({ links: ui.layers.links, mine: ui.layers.mine })); } catch { /* full: this visit only */ }
}

export const world: { engine: Engine | null; universe: Universe | null } = { engine: null, universe: null };

let toastId = 0;
export function toast(text: string) {
  const id = ++toastId;
  ui.toast = { text, id };
  setTimeout(() => { if (ui.toast?.id === id) ui.toast = null; }, 3800);
}

/** Engage the autopilot. Opens the place on arrival unless told not to. */
export function flyTo(key: string, select = true) {
  const e = world.engine;
  if (!e) return;
  e.flyTo(key, {
    done: () => {
      if (select) selectBody(key);
    },
  });
}

/** Go to a note: fly to its place and show the note when the panel opens. */
export function goToNote(id: string, star: string) {
  ui.openNote = null;
  ui.focusNote = id;
  if (ui.selected === star) return;
  selectBody(null);
  flyTo(star);
}

export function selectBody(key: string | null) {
  if (key && hiddenStation(key)) key = null;
  ui.selected = key;
  // a place and your profile share the right side: opening a place closes the profile
  if (key !== null) ui.profileOpen = false;
  world.engine?.select(key);
}

export function nameOf(key: string) {
  if (hiddenStation(key)) return 'somewhere';
  return world.engine?.body(key)?.name ?? 'somewhere';
}

/** A link that opens syokspace right at a note or a place. */
export function shareLink(kind: 'note' | 'place', id: string) {
  const base = location.origin + location.pathname;
  return kind === 'note' ? `${base}#n/${id}` : `${base}#at/${encodeURIComponent(id)}`;
}

/** The phone's share sheet where there is one; otherwise copy the link. */
export async function share(url: string, title: string, text?: string) {
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.share) {
    try { await navigator.share({ url, title, text }); return; } catch { /* closed the sheet: fall through */ }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied. It opens right here.');
  } catch {
    toast(url);
  }
}

/** Last pointer position, for things that appear under the cursor. */
export const pointer = { x: -999, y: -999 };
window.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });

/** Generated places are in no catalogue, so a note on one carries where it is. */
export function placeFor(key: string): Place | undefined {
  if (key.startsWith('h:') || key.startsWith('r:') || key === 'mw') return undefined;
  const b = world.engine?.body(key);
  if (!b) return undefined;
  return { ...(b as unknown as Record<string, unknown>), pos: [b.pos.x, b.pos.y, b.pos.z] };
}

/** Move from one dialog to another: the first closes and fades, then the next opens.
 * Opening both at once makes the closing one keep focus, and the new one closes itself. */
export function openPerson(id: string) {
  if (ui.openNote) { ui.openNote = null; setTimeout(() => (ui.person = id), 260); return; }
  ui.person = id;
}
export function openNoteFrom(id: string) {
  if (ui.person) { ui.person = null; setTimeout(() => (ui.openNote = id), 260); return; }
  ui.openNote = id;
}

/** For a dialog's onOpenAutoFocus: focus the dialog itself, not its first button, so nothing looks pressed on open. */
export function focusDialog(selector: string) {
  return (e: Event) => {
    e.preventDefault();
    requestAnimationFrame(() => (document.querySelector(selector) as HTMLElement | null)?.focus({ preventScroll: true }));
  };
}
