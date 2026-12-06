// Notes, people and sign-in for the test build. Everything lives in this
// browser (localStorage). A real backend replaces this module later.
import { buildMockSky, liveNote, type MockSky } from './mock';
import { buildMockStations } from './mockStations';
import { initStations, isStationKey, stationOf, canSeeStation, isMember, myStations, ensureDemoInvite } from './stations.svelte';
import type { ShipKind } from '../engine/ShipModels';
/** the ships that exist; a ship saved from an older build falls back to the first */
const SHIP_KINDS: string[] = ['kestrel', 'nemesis', 'guardian', 'atlas', 'heron'];
import type { Universe } from '../universe/Universe';

export interface Person {
  id: string;
  name: string;
  handle: string;
  place: string;
}

/** A generated star or galaxy, saved with the note so it can be found again. */
export interface Place {
  [k: string]: unknown;
  pos: [number, number, number];
}

export interface Note {
  id: string;
  /** body key: h:<index> real star, r:<index> real galaxy, mw, p:... generated star, g:... generated galaxy */
  star: string;
  place?: Place;
  author: Person;
  text: string;
  at: number;
  parent?: string;
  /** notes elsewhere this one is linked to: "these belong together", not a reply */
  links?: string[];
  removed?: boolean;
  /** a note that opens later: until then only its author can read it */
  opensAt?: number;
  /** a letter: left on a star for one traveller (their id), who flies there to open it */
  to?: string;
  /** a private letter: only its writer and the one it is for ever see it */
  private?: boolean;
  /** when its author last changed the words */
  edited?: number;
}

export const MAX_CHARS = 280;
export const DAILY_LIMIT = 5;
const HOUR = 3600_000;

const KEY_ME = 'syok.me';
const KEY_MINE = 'syok.notes';
const KEY_REPORTS = 'syok.reports';
const KEY_SEEN = 'syok.seenReplies';
const KEY_DEMO = 'syok.demoReplied';
const KEY_SHIP = 'syok.ship';
const KEY_WATCH = 'syok.watching';
const KEY_LIT = 'syok.lights';
const KEY_VISIT = 'syok.lastVisit';
const KEY_PATH = 'syok.sharePath';
const KEY_UNTAG = 'syok.untagged';
const KEY_OPENED = 'syok.openedLetters';
const KEY_STATION_LETTER = 'syok.stationLetter';
const KEY_PHOTOS = 'syok.photos';
const DAY = 24 * HOUR;

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
const save = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v));

// Notes are replaced as a whole array on every change, so they are kept raw: thousands of
// sample notes would be slow to wrap in deep proxies.
class Store {
  ready = $state(false);
  me = $state<Person | null>(load<Person | null>(KEY_ME, null));
  notes = $state.raw<Note[]>([]);
  reports = $state<string[]>(load<string[]>(KEY_REPORTS, []));
  seenReplies = $state<string[]>(load<string[]>(KEY_SEEN, []));
  /** the ship you fly, signed in or not */
  ship = $state<ShipKind>(SHIP_KINDS.includes(load<string>(KEY_SHIP, '')) ? load<ShipKind>(KEY_SHIP, 'kestrel') : 'kestrel');
  /** places you watch, with when you last looked at each */
  watching = $state<Record<string, number>>(load<Record<string, number>>(KEY_WATCH, {}));
  /** notes you left a light on */
  lit = $state<string[]>(load<string[]>(KEY_LIT, []));
  /** whether others may see your notes gathered as a path */
  sharePath = $state<boolean>(load<boolean>(KEY_PATH, true));
  /** notes you removed your tag from */
  untagged = $state<string[]>(load<string[]>(KEY_UNTAG, []));
  /** letters for you that you have opened */
  openedLetters = $state<string[]>(load<string[]>(KEY_OPENED, []));
  /** photos on your station notes, by note id (kept apart so notes stay small) */
  photos = $state.raw<Record<string, string>>(load<Record<string, string>>(KEY_PHOTOS, {}));
}
export const store = new Store();

// lookups by id, rebuilt when the notes change
let indexed: Note[] | null = null;
let byId = new Map<string, Note>();
let byAuthor = new Map<string, Note[]>();
let byHandle = new Map<string, Person>();
let byPerson = new Map<string, Person>();
let byParent = new Map<string, Note[]>();
function index() {
  if (indexed === store.notes) return;
  indexed = store.notes;
  byId = new Map(store.notes.map((n) => [n.id, n]));
  byAuthor = new Map();
  byHandle = new Map();
  byPerson = new Map();
  for (const n of store.notes) {
    const l = byAuthor.get(n.author.id) ?? []; l.push(n); byAuthor.set(n.author.id, l);
    if (!byHandle.has(n.author.handle.toLowerCase())) { byHandle.set(n.author.handle.toLowerCase(), n.author); byPerson.set(n.author.id, n.author); }
  }
  // everyone in the sample sky, written or not (a letter can be for someone who never wrote)
  if (sky) for (const a of sky.authors) if (!byPerson.has(a.id)) { byPerson.set(a.id, a); byHandle.set(a.handle.toLowerCase(), a); }
  byParent = new Map();
  for (const n of store.notes) if (n.parent) { const l = byParent.get(n.parent) ?? []; l.push(n); byParent.set(n.parent, l); }
}

export function setShip(kind: ShipKind) {
  store.ship = kind;
  save(KEY_SHIP, kind);
}

let sky: MockSky | null = null;

/** When you were last here, before this visit (0 on a first visit). */
export const previousVisit: number = load<number>(KEY_VISIT, 0);
const stamp = () => save(KEY_VISIT, Date.now());
stamp();
setInterval(stamp, 30_000);
window.addEventListener('pagehide', stamp);

/** Builds the sample sky plus anything this browser has written. `restore` re-registers generated places. */
export function initNotes(universe: Universe, restore: (key: string, place: Place) => void) {
  sky = buildMockSky(universe);
  // notes from the star-index era of the test build cannot be placed any more
  const mine = load<Note[]>(KEY_MINE, []).filter((n) => typeof n.star === 'string');
  for (const n of mine) if (n.place) restore(n.star, n.place);
  // replies live with their note (earlier builds let a reply sit on another star)
  const at = new Map([...sky.notes, ...mine].map((n) => [n.id, n]));
  for (const n of mine) { const p = n.parent ? at.get(n.parent) : undefined; if (p && n.star !== p.star) { n.star = p.star; n.place = p.place; } }
  const samples = buildMockStations(sky);
  initStations(samples.stations);
  setSamplePhotos(samples.photos);
  store.notes = [...sky.notes, ...samples.notes, ...mine];
  ensureDemoInvite();
  store.ready = true;
  // other people keep writing while you are here: a note every 10 to 30 seconds
  const next = () => setTimeout(() => {
    if (sky) {
      const n = liveNote(sky, store.notes);
      // test build: so watching a place does something while you are here, some of the
      // sample notes land on places you watch
      const watched = Object.keys(store.watching);
      if (watched.length && !n.parent && Math.random() < 0.3) n.star = watched[Math.floor(Math.random() * watched.length)];
      // and now and then someone tags you, so tags can be tried
      if (store.me && myNotes().length && !n.parent && Math.random() < 0.12) n.text = `@${store.me.handle} ${MENTION_LINES[Math.floor(Math.random() * MENTION_LINES.length)]}`;
      // and about one in four goes to a station board you belong to, from one of its members
      const mine = myStations();
      if (mine.length && Math.random() < 0.25) {
        const s = mine[Math.floor(Math.random() * mine.length)];
        const others = s.members.filter((id) => id !== store.me?.id).map(personById).filter((p): p is Person => !!p);
        if (others.length) {
          n.author = others[Math.floor(Math.random() * others.length)];
          n.star = s.key; n.place = undefined; n.text = n.text.replace(/@\S+ /, '');
          const roots = store.notes.filter((x) => x.star === s.key && !x.parent && !x.removed && Date.now() - x.at < 7 * DAY);
          n.parent = roots.length && Math.random() < 0.4 ? roots[Math.floor(Math.random() * roots.length)].id : undefined;
        }
      }
      store.notes = [...store.notes, n];
    }
    next();
  }, 10_000 + Math.random() * 20_000);
  next();
}

function persistMine() {
  const mineIds = new Set(store.notes.filter((n) => !n.id.startsWith('n')).map((n) => n.id));
  try { save(KEY_MINE, store.notes.filter((n) => mineIds.has(n.id))); } catch { /* storage full: kept for this visit */ }
}

// ---------- photos (station notes only) ----------

export const MAX_STATION_PHOTOS = 6;
const samplePhotos = new Map<string, string>();
export function setSamplePhotos(p: Record<string, string>) { for (const [k, v] of Object.entries(p)) samplePhotos.set(k, v); }
export function photoOf(noteId: string): string | undefined {
  return store.photos[noteId] ?? samplePhotos.get(noteId);
}
/** Shrink a picked image to 640 px on its long side, as a JPEG. */
export async function shrinkPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 640 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL('image/jpeg', 0.7);
}

// ---------- reading ----------

export function visibleNotes() {
  return store.notes.filter((n) => !store.reports.includes(n.id) && canSee(n));
}

export function notesOnStar(star: string) {
  return store.notes.filter((n) => n.star === star && canSee(n)).sort((a, b) => a.at - b.at);
}

export function noteById(id: string) {
  index();
  return byId.get(id);
}

export function repliesTo(id: string) {
  index();
  return (byParent.get(id) ?? []).slice().sort((a, b) => a.at - b.at);
}

export function firstLight(star: string) {
  return notesOnStar(star)[0];
}

export function isMine(n: Note) {
  return !!store.me && n.author.id === store.me.id;
}

export function myNotes() {
  if (!store.me) return [];
  return store.notes.filter((n) => n.author.id === store.me!.id && !n.removed).sort((a, b) => a.at - b.at);
}

/** Notes in the open sky, not on a station board: station notes stay inside their station. */
export const inSky = (n: Pick<Note, 'star'>) => !isStationKey(n.star);

/** Who may write at a place: anyone signed in at a star; only members at a station. */
export function canWriteAt(key: string): boolean {
  if (!store.me) return false;
  if (!isStationKey(key)) return true;
  const s = stationOf(key);
  return !!s && isMember(s);
}

/** Notes you left in the sky today (station notes do not count). */
export function writtenToday() {
  const since = Date.now() - 24 * HOUR;
  return myNotes().filter((n) => n.at > since && inSky(n)).length;
}

/** Replies other people left on your notes. */
export function repliesToMe() {
  if (!store.me) return [];
  const mine = new Set(store.notes.filter((n) => n.author.id === store.me!.id).map((n) => n.id));
  // only what you can still see: a board you left takes its replies with it
  return store.notes.filter((n) => n.parent && mine.has(n.parent) && n.author.id !== store.me!.id && canSee(n)).sort((a, b) => b.at - a.at);
}

export function unreadReplies() {
  return repliesToMe().filter((n) => !store.seenReplies.includes(n.id));
}

/** Replies you have now seen, for example by opening the place they are on. */
export function markSeen(ids: string[]) {
  const add = ids.filter((id) => !store.seenReplies.includes(id));
  if (!add.length) return;
  store.seenReplies = [...store.seenReplies, ...add];
  save(KEY_SEEN, store.seenReplies);
}

export function markRepliesSeen() {
  store.seenReplies = [...new Set([...store.seenReplies, ...repliesToMe().map((n) => n.id)])];
  save(KEY_SEEN, store.seenReplies);
}

/** Notes this one links to, oldest link first. */
export function linksFrom(n: Note) {
  return (n.links ?? []).map(noteById).filter((x): x is Note => !!x);
}

/** Notes that link to this one. */
export function linksTo(id: string) {
  return store.notes.filter((n) => n.links?.includes(id) && !n.removed).sort((a, b) => a.at - b.at);
}

export type LinkResult = { ok: true; to: Note } | { ok: false; reason: string };

/** Link one of your notes to another note anywhere. */
export function link(fromId: string, toId: string): LinkResult {
  const from = noteById(fromId), to = noteById(toId);
  if (!from || !to || to.removed) return { ok: false, reason: 'That note is no longer here.' };
  if (!isMine(from)) return { ok: false, reason: 'You can only link from your own notes.' };
  if (fromId === toId) return { ok: false, reason: 'A note cannot link to itself.' };
  // links join notes; replies belong to their conversation
  if (from.parent || to.parent) return { ok: false, reason: 'Only notes can be linked, not replies.' };
  // a station's notes join only each other, so a private station never draws a line into the sky
  if ((isStationKey(from.star) || isStationKey(to.star)) && from.star !== to.star) return { ok: false, reason: 'Station notes link only within their station.' };
  if (from.links?.includes(toId)) return { ok: false, reason: 'These two are already linked.' };
  if (to.links?.includes(fromId)) return { ok: false, reason: 'That note already links to yours.' };
  store.notes = store.notes.map((x) => (x.id === fromId ? { ...x, links: [...(x.links ?? []), toId] } : x));
  persistMine();
  return { ok: true, to };
}

export function unlink(fromId: string, toId: string) {
  const from = noteById(fromId);
  if (!from || !isMine(from)) return;
  store.notes = store.notes.map((x) => (x.id === fromId ? { ...x, links: (x.links ?? []).filter((l) => l !== toId) } : x));
  persistMine();
}

// ---------- writing ----------

export function signIn(p: { name: string; handle: string; email: string }) {
  const me: Person = { id: 'me-' + p.handle, name: p.name, handle: p.handle, place: '' };
  store.me = me;
  save(KEY_ME, me);
  ensureDemoInvite();
}

export function signOut() {
  store.me = null;
  localStorage.removeItem(KEY_ME);
}

export type PostResult = { ok: true; note: Note; warn?: string } | { ok: false; reason: string };

export function post(star: string, text: string, parent?: string, place?: Place, opensAt?: number, letter?: { to: string; private: boolean }, photo?: string): PostResult {
  if (!store.me) return { ok: false, reason: 'Sign in to leave a note.' };
  const t = text.trim();
  if (!t) return { ok: false, reason: 'Write something first.' };
  if (t.length > MAX_CHARS) return { ok: false, reason: `Keep it under ${MAX_CHARS} characters.` };
  // replies are one level deep: a reply always answers the note itself
  while (parent && noteById(parent)?.parent) parent = noteById(parent)!.parent;
  // and has no place of its own: it lives where its note is
  const root = parent ? noteById(parent) : undefined;
  if (root) { star = root.star; place = root.place; }
  if (!canWriteAt(star)) return { ok: false, reason: 'Only members can write here.' };
  // letters are left at a station, for one of its members: no stranger can send you one
  if (letter && !parent) {
    const s = isStationKey(star) ? stationOf(star) : undefined;
    if (!s || !isMember(s, letter.to) || letter.to === store.me.id) return { ok: false, reason: 'Letters can only be left at a station, for one of its members.' };
  }
  if (photo) {
    if (!isStationKey(star) || parent) return { ok: false, reason: 'Photos go on station notes only.' };
    if (store.notes.filter((n) => n.star === star && photoOf(n.id)).length >= MAX_STATION_PHOTOS) return { ok: false, reason: `This station holds ${MAX_STATION_PHOTOS} photos in the test build.` };
  }
  if (inSky({ star }) && writtenToday() >= DAILY_LIMIT) return { ok: false, reason: `You have left ${DAILY_LIMIT} notes today. The sky will keep until tomorrow.` };
  const note: Note = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), star, place, author: store.me, text: t, at: Date.now(), parent };
  if (opensAt && !parent && opensAt > Date.now()) note.opensAt = opensAt;
  if (letter && !parent && letter.to !== store.me.id) { note.to = letter.to; if (letter.private) note.private = true; }
  store.notes = [...store.notes, note];
  persistMine();
  let warn: string | undefined;
  if (photo) {
    const next = { ...store.photos, [note.id]: photo };
    try { save(KEY_PHOTOS, next); store.photos = next; } catch { warn = 'This station has no room for more photos in the test build.'; }
  }
  if (!note.opensAt && !note.to && inSky(note)) scheduleDemoReply(note);
  return warn ? { ok: true, note, warn } : { ok: true, note };
}

export function remove(id: string) {
  const n = noteById(id);
  if (!n || !isMine(n)) return;
  if (repliesTo(id).length) {
    store.notes = store.notes.map((x) => (x.id === id ? { ...x, text: '', removed: true } : x));
  } else {
    store.notes = store.notes.filter((x) => x.id !== id);
  }
  persistMine();
  if (store.photos[id]) { const { [id]: _gone, ...rest } = store.photos; store.photos = rest; try { save(KEY_PHOTOS, rest); } catch { /* ignore */ } }
}

export function report(id: string) {
  if (store.reports.includes(id)) return;
  store.reports = [...store.reports, id];
  save(KEY_REPORTS, store.reports);
}

export function undoReport(id: string) {
  store.reports = store.reports.filter((x) => x !== id);
  save(KEY_REPORTS, store.reports);
}

// So you can feel what a reply notification is like in the test build: the first
// note you leave gets a reply from a sample person about a minute later.
const DEMO_LINES = [
  'Found your note by accident. Thank you for leaving it here.',
  'This made my night. Hi from the other side of the world.',
  'Needed to read this today. Thank you.',
];
function scheduleDemoReply(n: Note) {
  if (n.parent || load<boolean>(KEY_DEMO, false)) return;
  save(KEY_DEMO, true);
  setTimeout(() => {
    if (!sky) return;
    const who = sky.authors[Math.floor(Math.random() * sky.authors.length)];
    const reply: Note = {
      id: 'd' + Date.now().toString(36),
      star: n.star,
      place: n.place,
      author: who,
      text: DEMO_LINES[Math.floor(Math.random() * DEMO_LINES.length)],
      at: Date.now(),
      parent: n.id,
    };
    store.notes = [...store.notes, reply];
    persistMine(); // kept across reloads, stored with your own notes
  }, 60_000);
}

// ---------- coming back ----------

function strHash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Still sealed: only its author can read it until it opens. */
/**
 * Whether you can change a note's words: your own, where you can still write. A note that
 * opens later, or a letter with a date, can be changed only until it opens: after that someone
 * may have read it.
 */
export function canEdit(n: Note): boolean {
  if (!isMine(n) || n.removed) return false;
  if (n.opensAt && !isSealed(n)) return false;
  return canWriteAt(n.star);
}

export function editNote(id: string, text: string): { ok: true } | { ok: false; reason: string } {
  const n = noteById(id);
  if (!n || !canEdit(n)) return { ok: false, reason: 'This note can no longer be changed.' };
  const t = text.trim();
  if (!t) return { ok: false, reason: 'Write something first, or delete the note.' };
  if (t.length > MAX_CHARS) return { ok: false, reason: `Keep it under ${MAX_CHARS} characters.` };
  if (t === n.text) return { ok: true };
  store.notes = store.notes.map((x) => (x.id === id ? { ...x, text: t, edited: Date.now() } : x));
  persistMine();
  return { ok: true };
}

/** "6 Dec, 14:32" (with the year when it is not this one) */
export function editStamp(at: number) {
  const d = new Date(at);
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function isSealed(n: Note, now = Date.now()) {
  return !!n.opensAt && n.opensAt > now;
}

export function formatDate(at: number) {
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** "3 months", "1 year": how long a note was sealed. */
export function span(ms: number) {
  const d = Math.round(ms / DAY);
  if (d < 2) return 'a day';
  if (d < 30) return `${d} days`;
  const m = Math.round(d / 30.4);
  if (m < 12) return m === 1 ? 'a month' : `${m} months`;
  const y = Math.round(d / 365);
  return y === 1 ? 'a year' : `${y} years`;
}

/** Your notes that opened since your last visit. */
export function openedSinceLastVisit() {
  const now = Date.now();
  return myNotes().filter((n) => n.opensAt && n.opensAt <= now && n.opensAt > previousVisit);
}

// watching places
export function isWatching(key: string) {
  return key in store.watching;
}
export function watch(key: string) {
  store.watching = { ...store.watching, [key]: Date.now() };
  save(KEY_WATCH, store.watching);
}
export function unwatch(key: string) {
  const { [key]: _gone, ...rest } = store.watching;
  store.watching = rest;
  save(KEY_WATCH, store.watching);
}
/** You looked at a watched place: what is there now is no longer new. */
export function markPlaceSeen(key: string) {
  if (!(key in store.watching)) return;
  store.watching = { ...store.watching, [key]: Date.now() };
  save(KEY_WATCH, store.watching);
}
/** Watched places, each with the notes left since you last looked. */
export function watchedPlaces() {
  const out: { key: string; fresh: Note[]; total: number; since: number }[] = [];
  const meId = store.me?.id;
  for (const [key, since] of Object.entries(store.watching)) {
    const here = store.notes.filter((n) => n.star === key && !n.removed && !store.reports.includes(n.id));
    const fresh = here.filter((n) => n.at > since && n.author.id !== meId).sort((a, b) => b.at - a.at);
    out.push({ key, fresh, total: here.length, since });
  }
  return out.sort((a, b) => b.fresh.length - a.fresh.length || b.since - a.since);
}

// lights: a wordless "I read this, I'm with you"
export function hasLit(id: string) {
  return store.lit.includes(id);
}
export function toggleLight(id: string) {
  store.lit = hasLit(id) ? store.lit.filter((x) => x !== id) : [...store.lit, id];
  save(KEY_LIT, store.lit);
  return hasLit(id);
}
/**
 * How many people left a light. Only the note's author sees the number; everyone else
 * just sees that there are some. Sample counts grow with age, like real ones would.
 */
export function lightsOn(n: Note, now = Date.now()) {
  if (n.parent || n.removed || isSealed(n, now)) return 0;
  const h = strHash(n.id + 'light');
  const hours = Math.max(0, (now - n.at) / HOUR);
  const others = h % 3 === 0 ? 0 : Math.round(((h >>> 3) % 16) * (1 - Math.exp(-hours / 10)));
  return others + (hasLit(n.id) ? 1 : 0);
}

/** How many travellers have passed through and read a note: no likes, just that it was seen. */
export function readersOf(n: Note, now = Date.now()) {
  if (n.removed || isSealed(n, now)) return 0;
  const h = strHash(n.id);
  const hours = Math.max(0, (now - n.at) / HOUR);
  const draw = 4 + (h % 40) + repliesTo(n.id).length * 6;
  return Math.round(draw * (1 - Math.exp(-hours / 8)) * (1 + Math.log1p(hours / 72)));
}

/** Your notes from this day in an earlier month or year. */
export function onThisDay() {
  const today = new Date();
  return myNotes()
    .filter(inSky)
    .filter((n) => {
      const d = new Date(n.at);
      const months = (today.getFullYear() - d.getFullYear()) * 12 + today.getMonth() - d.getMonth();
      return months >= 1 && d.getDate() === today.getDate() && !n.parent;
    })
    .map((n) => {
      const d = new Date(n.at);
      const months = (today.getFullYear() - d.getFullYear()) * 12 + today.getMonth() - d.getMonth();
      const label = months % 12 === 0 ? (months === 12 ? 'A year ago today' : `${months / 12} years ago today`) : months === 1 ? 'A month ago today' : `${months} months ago today`;
      return { note: n, label };
    });
}

/** One note a day from anywhere in the universe, the same for everyone that day. */
let tonightCache: { day: string; id: string } | null = null;
export function tonightsNote(): Note | undefined {
  const day = new Date().toDateString();
  if (tonightCache?.day === day) return noteById(tonightCache.id);
  const now = Date.now();
  const pool = store.notes.filter((n) => n.id.startsWith('nx') && inSky(n) && !n.parent && !n.to && !n.removed && !isSealed(n, now)
    && n.text.length > 70 && n.text.length < 230 && !n.text.endsWith('?') && now - n.at < 4 * DAY);
  if (!pool.length) return undefined;
  let best = pool[0], bestH = Infinity;
  for (const n of pool) { const h = strHash(day + n.id); if (h < bestH) { bestH = h; best = n; } }
  tonightCache = { day, id: best.id };
  return best;
}

export function timeAgo(at: number) {
  const s = Math.max(1, Math.round((Date.now() - at) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d`;
  const mo = Math.round(d / 30);
  if (mo < 12) return `${mo}mo`;
  return `${Math.round(mo / 12)}y`;
}

// ----- travellers -----

/** Everything a person wrote, oldest first. */
export function notesBy(personId: string): Note[] {
  index();
  return (byAuthor.get(personId) ?? []).slice().sort((a, b) => a.at - b.at);
}

export function personById(id: string): Person | undefined {
  if (store.me?.id === id) return store.me;
  index();
  return byPerson.get(id);
}

/** Whether a person lets others see their notes gathered as a path. Some sample people keep theirs closed. */
export function pathOpen(personId: string): boolean {
  if (store.me?.id === personId) return store.sharePath;
  return strHash(personId) % 10 !== 0;
}

export function setSharePath(on: boolean) {
  store.sharePath = on;
  save(KEY_PATH, on);
}

// ----- tags -----

const MENTION_LINES = [
  'your note stayed with me all day.',
  'I flew past your star tonight. Thank you for writing it.',
  'saw your note. Same here, honestly.',
  'you were right. I called her.',
  'leaving this here because of you.',
];

/** A traveller by handle, case ignored; you included. */
export function personByHandle(handle: string): Person | undefined {
  const h = handle.toLowerCase();
  if (store.me && store.me.handle.toLowerCase() === h) return store.me;
  index();
  return byHandle.get(h);
}

/** Split a note's text into plain runs and tags of real travellers. "@mira." tags mira. */
export function splitTags(text: string): { text: string; person?: Person }[] {
  const out: { text: string; person?: Person }[] = [];
  let last = 0;
  for (const m of text.matchAll(/(^|[^\w@])@([a-z0-9_.]{1,30})/gi)) {
    let handle = m[2];
    let who = personByHandle(handle);
    while (!who && handle.endsWith('.')) { handle = handle.slice(0, -1); who = personByHandle(handle); }
    if (!who) continue;
    const start = m.index! + m[1].length;
    if (start > last) out.push({ text: text.slice(last, start) });
    out.push({ text: '@' + handle, person: who });
    last = start + 1 + handle.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function tagsIn(n: Note): Person[] {
  return splitTags(n.text).flatMap((s) => (s.person ? [s.person] : []));
}

/** Whether a note tags you and you have not removed it. */
export function tagsMe(n: Note): boolean {
  const me = store.me;
  if (!me || n.author.id === me.id || n.removed || store.untagged.includes(n.id)) return false;
  return tagsIn(n).some((p) => p.id === me.id);
}

/** Notes that tag you, newest first. */
export function tagsOfMe(): Note[] {
  if (!store.me) return [];
  const h = '@' + store.me.handle.toLowerCase();
  return store.notes.filter((n) => n.text.toLowerCase().includes(h) && tagsMe(n) && canSee(n)).sort((a, b) => b.at - a.at);
}

export function unreadTags(): Note[] {
  return tagsOfMe().filter((n) => !store.seenReplies.includes(n.id));
}

export function removeMyTag(id: string) {
  if (store.untagged.includes(id)) return;
  store.untagged = [...store.untagged, id];
  save(KEY_UNTAG, store.untagged);
}

/** Travellers whose handle or name starts with what you typed; the ones nearby first. */
export function findPeople(q: string, prefer: Person[] = [], limit = 6): Person[] {
  index();
  const query = q.toLowerCase();
  const me = store.me?.id;
  const hit = (p: Person) => p.id !== me && (p.handle.toLowerCase().startsWith(query) || p.name.toLowerCase().split(' ').some((w) => w.startsWith(query)));
  // a handle that starts with it beats a name that does; people nearby beat everyone else
  const byHandleFirst = (list: Person[]) => list.sort((x, y) => +!x.handle.toLowerCase().startsWith(query) - +!y.handle.toLowerCase().startsWith(query));
  const near = byHandleFirst(prefer.filter(hit));
  const out = new Map<string, Person>(near.map((p) => [p.id, p]));
  if (out.size < limit) {
    const rest: Person[] = [];
    for (const p of byHandle.values()) { if (rest.length >= 60) break; if (!out.has(p.id) && hit(p)) rest.push(p); }
    for (const p of byHandleFirst(rest)) out.set(p.id, p);
  }
  return [...out.values()].slice(0, limit);
}

// ----- letters -----

/** Private letters exist only for their writer and the one they are for. */
export function canSee(n: Note): boolean {
  // a private station's notes do not exist for anyone outside it; a letter for you stays yours
  // even after you leave (or the station closes)
  const forMe = !!n.to && !!store.me && n.to === store.me.id;
  if (isStationKey(n.star) && !forMe) { const s = stationOf(n.star); if (!s || !canSeeStation(s) || s.hidden?.includes(n.id)) return false; }
  if (!n.private) return true;
  const me = store.me?.id;
  return !!me && (n.author.id === me || n.to === me);
}

export const letterForMe = (n: Note) => !!n.to && !!store.me && n.to === store.me.id;
export const hasOpened = (n: Note) => store.openedLetters.includes(n.id);

/** Whether you can read a letter's words: yours always; yours to open once you opened it there; others' once its date has come. */
export function canReadLetter(n: Note): boolean {
  if (!n.to || isMine(n)) return true;
  if (letterForMe(n)) return hasOpened(n);
  return !n.private && !isSealed(n);
}

/** Open a letter for you. It has to have reached its date. */
export function openLetter(id: string) {
  const n = noteById(id);
  if (!n || !letterForMe(n) || isSealed(n) || hasOpened(n)) return;
  store.openedLetters = [...store.openedLetters, id];
  save(KEY_OPENED, store.openedLetters);
  markSeen([id]);
}

/** Letters for you, newest first. */
export function lettersForMe(): Note[] {
  if (!store.me) return [];
  const me = store.me.id;
  return store.notes.filter((n) => n.to === me && !n.removed).sort((a, b) => b.at - a.at);
}

export function lettersFromMe(): Note[] {
  if (!store.me) return [];
  const me = store.me.id;
  return store.notes.filter((n) => n.to && n.author.id === me && !n.removed).sort((a, b) => b.at - a.at);
}

/** Letters for you that you have not heard about yet. */
export function unreadLetters(): Note[] {
  return lettersForMe().filter((n) => !store.seenReplies.includes(n.id) && !hasOpened(n));
}

/** Letters waiting for you to open, that can be opened now. */
export function waitingLetters(): Note[] {
  return lettersForMe().filter((n) => !hasOpened(n) && !isSealed(n));
}

const STATION_LETTERS = [
  'Welcome to the family board, @{h}. Mak says you have to come for Raya this year. No excuses.',
  'You found us, @{h}. I left this here so it would be waiting when you came. We missed you.',
  '@{h}, Nenek asked about you today. She still has the photo from the wedding. Come and see her.',
];

/** Test build: once, after you join the private sample station, one of its members leaves you a letter there. */
export function scheduleStationLetter(key: string, from: string[]) {
  if (load<boolean>(KEY_STATION_LETTER, false)) return;
  setTimeout(() => {
    const me = store.me;
    if (!me || load<boolean>(KEY_STATION_LETTER, false)) return;
    const who = from.map(personById).filter((p): p is Person => !!p && p.id !== me.id);
    if (!who.length) return;
    save(KEY_STATION_LETTER, true);
    const letter: Note = {
      id: 'L' + Date.now().toString(36), star: key, author: who[Math.floor(Math.random() * who.length)], at: Date.now(), to: me.id, private: true,
      text: STATION_LETTERS[Math.floor(Math.random() * STATION_LETTERS.length)].replace('{h}', me.handle),
    };
    store.notes = [...store.notes, letter];
    persistMine();
  }, 8_000 + Math.random() * 10_000);
}

/** The words you can read now, or null; with a short line saying why not. One rule for every list. */
export function readableText(n: Note): string | null {
  if (n.to) return canReadLetter(n) ? n.text : null;
  return isSealed(n) && !isMine(n) ? null : n.text;
}
export function lockedLine(n: Note): string {
  if (n.to) {
    const who = personById(n.to);
    if (letterForMe(n)) return isSealed(n) ? `A letter for you. It opens on ${formatDate(n.opensAt!)}.` : 'A letter for you. Fly there to open it.';
    return `A letter to @${who?.handle ?? 'someone'}. It opens on ${formatDate(n.opensAt!)}.`;
  }
  return `A sealed note. It opens on ${formatDate(n.opensAt!)}.`;
}
