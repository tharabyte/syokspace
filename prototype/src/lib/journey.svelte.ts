// A traveller's path: the ship flies through one person's notes in the order they wrote them,
// waiting at each one until you go on.
import { ui, world, selectBody, flyTo, toast } from './ui.svelte';
import { store, noteById, notesBy, isSealed, isMine, pathOpen, canSee, type Note, type Person, inSky } from './notes.svelte';

export interface Journey {
  /** whose path this is */
  who: Person;
  /** their notes, oldest first */
  stops: string[];
  /** the stop you are at, or flying to */
  index: number;
  /** on the way to the current stop */
  flying: boolean;
}

export const journey = $state<{ now: Journey | null }>({ now: null });

const readable = (n: Note | undefined): n is Note =>
  !!n && !n.removed && !store.reports.includes(n.id) && canSee(n) && !(isSealed(n) && !isMine(n));

/** The notes a path stops at: what they wrote that you can read, oldest first. Replies belong to
 * other people's conversations, and the place panel lists notes, so a path is notes only. */
export function pathOf(personId: string): Note[] {
  return notesBy(personId).filter((n) => !n.parent && inSky(n) && readable(n));
}

/** The places of a path in order, each once in a row, for drawing it. */
export function placesOf(notes: Note[]): string[] {
  const out: string[] = [];
  for (const n of notes) if (out[out.length - 1] !== n.star) out.push(n.star);
  return out;
}

export const currentStop = () => {
  const j = journey.now;
  return j ? noteById(j.stops[j.index]) : undefined;
};

/** Fly (or jump) to a stop and open its place on it. */
function goTo(n: Note, jump = false) {
  const e = world.engine;
  const j = journey.now!;
  ui.focusNote = n.id;
  if (!e) return;
  if (e.isAt(n.star)) {
    j.flying = false;
    if (ui.selected !== n.star) selectBody(n.star);
    return;
  }
  if (jump) {
    e.jumpTo(n.star);
    j.flying = false;
    selectBody(n.star);
    return;
  }
  j.flying = true;
  selectBody(null);
  flyTo(n.star);
}

export function startPath(who: Person, from = 0) {
  if (!pathOpen(who.id) && store.me?.id !== who.id) return;
  const stops = pathOf(who.id).map((n) => n.id);
  if (!stops.length) return;
  ui.openNote = null;
  ui.person = null;
  journey.now = { who, stops, index: Math.min(from, stops.length - 1), flying: false };
  goTo(noteById(stops[journey.now.index])!);
  toast(`Following @${who.handle}. Read, then press Continue to fly on.`);
}

export function continuePath() {
  const j = journey.now;
  if (!j || j.index >= j.stops.length - 1) return;
  j.index += 1;
  const n = noteById(j.stops[j.index]);
  if (n) goTo(n);
}

export function skipFlight() {
  const n = currentStop();
  if (!n) return;
  world.engine?.stop();
  goTo(n, true);
}

export function endJourney(quiet = false) {
  const j = journey.now;
  if (!j) return;
  journey.now = null;
  if (quiet) return;
  const seen = j.stops.slice(0, j.index + 1);
  const places = new Set(seen.map((id) => noteById(id)?.star)).size;
  toast(`You followed @${j.who.handle} through ${seen.length} ${seen.length === 1 ? 'note' : 'notes'} across ${places} ${places === 1 ? 'place' : 'places'}.`);
}

/** Called with the flight info: notices arriving, and taking the controls back. */
export function onFlight(autopilot: string | null) {
  const j = journey.now;
  if (!j || !j.flying) return;
  const n = currentStop();
  if (!n) return;
  if (autopilot === null) {
    // arrived (the place opens itself), or you took the controls
    j.flying = false;
    if (!world.engine?.isAt(n.star) && ui.selected !== n.star) toast('You took the controls. Press Fly on when you are ready.');
  }
}

/** Fly on to the current stop again, after taking the controls. */
export function resume() {
  const n = currentStop();
  if (n) goTo(n);
}
