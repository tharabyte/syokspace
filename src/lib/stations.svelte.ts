// Stations: a community's home in the sky, built by its founder. Invitation only; public
// (anyone can find and read it) or private (only members know it exists). Station notes are
// ordinary notes whose place is the station's key, `st:<id>`, and they stay inside the station.
import { fromAbsolute, getLocalTimeZone } from '@internationalized/date';
import * as THREE from 'three';
import type { Body, Universe } from '../universe/Universe';
import { hash, rng } from '../universe/rng';
import { store, personById, scheduleStationLetter } from './notes.svelte';
import { toast } from './ui.svelte';

export type StationModel = 'gangut' | 'rotor' | 'a12' | 'round' | 'colony';

/** The five station models (CC BY 4.0, Sketchfab; see docs/models/CREDITS.md). */
export const STATION_MODELS: Record<StationModel, { file: string; name: string; credit: string }> = {
  gangut: { file: 'gangut-space-hub', name: 'Hub', credit: '"Gangut space hub" by Comrade1280' },
  rotor: { file: 'rotor-nexus', name: 'Rotor', credit: '"Sci-Fi Space Station: Rotor Nexus" by Harri Snellman' },
  a12: { file: 'station-a12', name: 'Outpost', credit: '"STATION - A12" by Portal.Studio' },
  round: { file: 'giant-round-spacestation', name: 'Ring', credit: '"Giant Round Spacestation" by Jungle Jim' },
  colony: { file: 'ancient-colony-ship', name: 'Ark', credit: '"Ancient Colony Ship" by Vaportrash' },
};
export const ALL_STATION_MODELS = Object.keys(STATION_MODELS) as StationModel[];
/** the colours a founder can give a station's lights */
export const STATION_HUES = [205, 175, 140, 50, 28, 345];

export interface StationLook { model: StationModel; hue: number }
export interface Gathering {
  id: string; by: string; at: number; weekly: boolean;
  /** where it was set (an IANA time zone): a weekly one keeps its local hour there through daylight saving */
  zone?: string;
}

export interface Station {
  id: string;
  /** 'st:' + id */
  key: string;
  name: string;
  /** the star it sits beside */
  host: string;
  founder: string;
  members: string[];
  /** what a member besides the founder may do */
  can: Record<string, ('invite' | 'pin')[]>;
  visibility: 'public' | 'private';
  look: StationLook;
  pins: string[];
  invites: { to: string; by: string; at: number }[];
  gatherings: Gathering[];
  createdAt: number;
  /** notes the founder took off the board */
  hidden?: string[];
}

export interface StationBody {
  kind: 'station';
  key: string;
  name: string;
  pos: THREE.Vector3;
  host: string;
  real: false;
}

const KEY = 'syok.stations';
export const MAX_MEMBERS = 30;

class StationStore {
  list = $state.raw<Station[]>([]);
}
export const stations = new StationStore();

let sampleIds = new Set<string>();

/** Samples are rebuilt each visit; anything saved in this browser (stations you built, changes to samples) wins. */
export function initStations(samples: Station[]) {
  sampleIds = new Set(samples.map((s) => s.id));
  let saved: Station[] = [];
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { saved = []; }
  const byId = new Map(saved.map((s) => [s.id, s]));
  stations.list = [...samples.map((s) => byId.get(s.id) ?? s), ...saved.filter((s) => !sampleIds.has(s.id))];
}

/** Replace one station (immutably) and save. */
export function updateStation(s: Station) {
  stations.list = stations.list.map((x) => (x.id === s.id ? s : x));
  saveStations();
}

export function saveStations() {
  try { localStorage.setItem(KEY, JSON.stringify(stations.list)); } catch { /* storage full: changes last this visit */ }
}

export const isStationKey = (key: string) => key.startsWith('st:');

export function stationOf(key: string): Station | undefined {
  return stations.list.find((s) => s.key === key);
}

export function isMember(s: Station, personId = store.me?.id): boolean {
  return !!personId && s.members.includes(personId);
}

/** Public stations, or ones you belong to. Private ones do not exist for anyone else. */
export function canSeeStation(s: Station): boolean {
  return s.visibility === 'public' || isMember(s);
}

export function myStations(): Station[] {
  return stations.list.filter((s) => isMember(s));
}

/** Where a station floats: beside its host star, a little inside the distance you stop at. */
export function stationPos(universe: Universe, s: Station, arrive: (b: Body) => number): THREE.Vector3 | null {
  const host = universe.body(s.host);
  if (!host) return null;
  const r = rng(hash(...[...s.id].map((c) => c.charCodeAt(0))));
  const dir = new THREE.Vector3(r.next() - 0.5, (r.next() - 0.5) * 0.4, r.next() - 0.5).normalize();
  return host.pos.clone().addScaledVector(dir, arrive(host) * 0.6);
}

let placer: { universe: Universe; arrive: (b: Body) => number } | null = null;

/** Puts every station in the universe as a place you can fly to (and any built later). */
export function registerStationBodies(universe: Universe, arrive: (b: Body) => number) {
  placer = { universe, arrive };
  for (const s of stations.list) registerStation(universe, s, arrive);
  resumeSampleInvites();
}

export function registerStation(universe: Universe, s: Station, arrive: (b: Body) => number) {
  const pos = stationPos(universe, s, arrive);
  if (!pos) return;
  const b: StationBody = { kind: 'station', key: s.key, name: s.name, pos, host: s.host, real: false };
  universe.known.set(s.key, b);
}

// ---------- founding and invites ----------

/** Why a station name will not do, or null. */
export function stationNameError(name: string): string | null {
  const n = name.trim();
  return n.length < 2 || n.length > 40 ? 'A name of 2 to 40 characters.' : null;
}

/** Build a station beside `host`, founded by you. The caller checks the name first. */
export function foundStation(host: string, name: string, visibility: 'public' | 'private', look: StationLook): Station {
  const me = store.me!;
  const id = 'u' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  const s: Station = {
    id, key: `st:${id}`, name: name.trim(), host, founder: me.id, members: [me.id], can: {},
    visibility, look, pins: [], invites: [], gatherings: [], createdAt: Date.now(),
  };
  if (placer) registerStation(placer.universe, s, placer.arrive);
  stations.list = [...stations.list, s];
  saveStations();
  return s;
}

export function canInvite(s: Station, personId = store.me?.id): boolean {
  return !!personId && isMember(s, personId) && (s.founder === personId || !!s.can[personId]?.includes('invite'));
}

export type InviteResult = { ok: true } | { ok: false; reason: string };

export function invite(s: Station, personId: string): InviteResult {
  const me = store.me;
  if (!me || !canInvite(s, me.id)) return { ok: false, reason: 'Only the founder, or members they allow, can invite.' };
  if (s.members.includes(personId)) return { ok: false, reason: 'Already a member.' };
  if (s.invites.some((i) => i.to === personId)) return { ok: false, reason: 'Already invited.' };
  if (s.members.length + s.invites.length >= MAX_MEMBERS) return { ok: false, reason: `A station holds ${MAX_MEMBERS} people for now.` };
  updateStation({ ...s, invites: [...s.invites, { to: personId, by: me.id, at: Date.now() }] });
  if (!personId.startsWith('me-')) sampleAccepts(s.id, personId);
  return { ok: true };
}

/** Test build: sample travellers say yes after 20 to 60 seconds. */
function sampleAccepts(stationId: string, personId: string, delay = 20_000 + Math.random() * 40_000) {
  setTimeout(() => {
    const s = stations.list.find((x) => x.id === stationId);
    if (!s || !s.invites.some((i) => i.to === personId)) return;
    updateStation({ ...s, invites: s.invites.filter((i) => i.to !== personId), members: [...s.members, personId] });
    const p = personById(personId);
    if (isMember(s)) toast(`@${p?.handle ?? 'someone'} joined ${s.name}.`);
  }, delay);
}

/** Invites to sample people still waiting from an earlier visit get their answer this visit. */
function resumeSampleInvites() {
  for (const s of stations.list) for (const i of s.invites) if (!i.to.startsWith('me-')) sampleAccepts(s.id, i.to);
}

/** Stations that have invited you and are waiting for your answer. */
export function pendingInvites(): Station[] {
  const me = store.me?.id;
  return me ? stations.list.filter((s) => s.invites.some((i) => i.to === me)) : [];
}

export function acceptInvite(stationId: string) {
  const me = store.me?.id;
  const s = stations.list.find((x) => x.id === stationId);
  if (!me || !s || !s.invites.some((i) => i.to === me)) return;
  updateStation({ ...s, invites: s.invites.filter((i) => i.to !== me), members: s.members.includes(me) ? s.members : [...s.members, me] });
  // test build: the private sample station welcomes you with a letter
  if (s.visibility === 'private' && sampleIds.has(s.id)) scheduleStationLetter(s.key, s.members);
}

export function declineInvite(stationId: string) {
  const me = store.me?.id;
  const s = stations.list.find((x) => x.id === stationId);
  if (!me || !s) return;
  updateStation({ ...s, invites: s.invites.filter((i) => i.to !== me) });
}

const KEY_DEMO_INVITE = 'syok.demoInvite';
/** Test build: once, after you sign in, the private sample station invites you. */
export function ensureDemoInvite() {
  const me = store.me?.id;
  if (!me || localStorage.getItem(KEY_DEMO_INVITE)) return;
  const s = stations.list.find((x) => x.visibility === 'private' && sampleIds.has(x.id));
  if (!s || s.members.includes(me)) return;
  localStorage.setItem(KEY_DEMO_INVITE, '1');
  updateStation({ ...s, invites: [...s.invites.filter((i) => i.to !== me), { to: me, by: s.founder, at: Date.now() - 3600_000 }] });
}

// ---------- pins ----------

export const MAX_PINS = 3;
export function canPin(s: Station, personId = store.me?.id): boolean {
  return !!personId && isMember(s, personId) && (s.founder === personId || !!s.can[personId]?.includes('pin'));
}
export function pin(s: Station, noteId: string): InviteResult {
  if (!canPin(s)) return { ok: false, reason: 'Only the founder, or members they allow, can pin.' };
  if (s.pins.includes(noteId)) return { ok: true };
  if (s.pins.length >= MAX_PINS) return { ok: false, reason: 'Unpin one first: a station keeps 3 pins.' };
  updateStation({ ...s, pins: [...s.pins, noteId] });
  return { ok: true };
}
/** The founder takes a note off the board, for everyone. */
export function hideNote(s: Station, noteId: string) {
  if (!store.me || s.founder !== store.me.id) return;
  updateStation({ ...s, hidden: [...(s.hidden ?? []), noteId], pins: s.pins.filter((id) => id !== noteId) });
}
export function unpin(s: Station, noteId: string) {
  if (!canPin(s)) return;
  updateStation({ ...s, pins: s.pins.filter((id) => id !== noteId) });
}

// ---------- gatherings ----------

const HOUR = 3600_000, WEEK = 7 * 24 * HOUR;
/** the start of a weekly gathering's nth week, at the same local hour where it was set */
function occurrence(g: Gathering, n: number): number {
  if (!g.zone || n === 0) return g.at + n * WEEK;
  try { return fromAbsolute(g.at, g.zone).add({ weeks: n }).toDate().getTime(); } catch { return g.at + n * WEEK; }
}
/** which week of it has most recently started (0 for one-off ones and those not yet begun) */
function weekOf(g: Gathering, now: number): number {
  if (!g.weekly || now < g.at) return 0;
  let n = Math.floor((now - g.at) / WEEK);
  while (n > 0 && occurrence(g, n) > now) n--;
  while (occurrence(g, n + 1) <= now) n++;
  return n;
}
/** when a gathering's current (or, before it begins, first) hour starts */
export function startNear(g: Gathering, now = Date.now()): number {
  return occurrence(g, weekOf(g, now));
}
export function setGathering(s: Station, at: number, weekly: boolean): Gathering | null {
  const me = store.me?.id;
  if (!me || !isMember(s, me)) return null;
  const g: Gathering = { id: 'g' + Date.now().toString(36), by: me, at, weekly, zone: getLocalTimeZone() };
  updateStation({ ...s, gatherings: [...s.gatherings, g] });
  return g;
}
export function cancelGathering(s: Station, id: string) {
  const me = store.me?.id;
  const g = s.gatherings.find((x) => x.id === id);
  if (!me || !g || (g.by !== me && s.founder !== me)) return;
  updateStation({ ...s, gatherings: s.gatherings.filter((x) => x.id !== id) });
}
/** a gathering on now: within the hour after it starts */
export function gatheringNow(s: Station, now = Date.now()): Gathering | undefined {
  return s.gatherings.find((g) => { const t = startNear(g, now); return now >= t && now < t + HOUR; });
}
/** the next one to start, and when */
export function nextGathering(s: Station, now = Date.now()): { g: Gathering; at: number } | undefined {
  let best: { g: Gathering; at: number } | undefined;
  for (const g of s.gatherings) {
    let t = startNear(g, now);
    if (t <= now) { if (!g.weekly) continue; t = occurrence(g, weekOf(g, now) + 1); }
    if (!best || t < best.at) best = { g, at: t };
  }
  return best;
}
/** One-off gatherings an hour past are dropped. */
export function pruneGatherings(now = Date.now()) {
  for (const s of stations.list) {
    const keep = s.gatherings.filter((g) => g.weekly || now < g.at + HOUR);
    if (keep.length !== s.gatherings.length) updateStation({ ...s, gatherings: keep });
  }
}

// ---------- here now ----------

/**
 * Members at the station now: you when you are there, and sample members, a few at a time,
 * changing every 10 minutes; most of them during a gathering.
 */
export function hereNow(s: Station, youAreHere: boolean, now = Date.now()): string[] {
  const me = store.me?.id;
  const window = Math.floor(now / 600_000);
  const others = s.members.filter((m) => m !== me && !m.startsWith('me-'));
  const share = gatheringNow(s, now) ? 0.6 : 0.15;
  const here = others.filter((m) => (hash(window, ...[...m].map((c) => c.charCodeAt(0))) % 1000) / 1000 < share);
  return [...(youAreHere && me && isMember(s, me) ? [me] : []), ...here];
}

// ---------- membership and settings ----------

function founderOnly(s: Station): boolean { return !!store.me && s.founder === store.me.id; }

/** Leave a station. The founder hands it over first. Letters for you stay with you. */
export function leave(s: Station): InviteResult {
  const me = store.me?.id;
  if (!me || !isMember(s, me)) return { ok: false, reason: 'You are not a member.' };
  if (s.founder === me) return { ok: false, reason: 'Hand the station to another member first, or close it.' };
  const { [me]: _gone, ...can } = s.can;
  updateStation({ ...s, members: s.members.filter((m) => m !== me), can });
  return { ok: true };
}
export function removeMember(s: Station, personId: string): InviteResult {
  if (!founderOnly(s)) return { ok: false, reason: 'Only the founder can remove members.' };
  if (personId === s.founder) return { ok: false, reason: 'The founder cannot be removed.' };
  const { [personId]: _gone, ...can } = s.can;
  updateStation({ ...s, members: s.members.filter((m) => m !== personId), can });
  return { ok: true };
}
export function setAllowed(s: Station, personId: string, what: 'invite' | 'pin', on: boolean) {
  if (!founderOnly(s) || !s.members.includes(personId) || personId === s.founder) return;
  const now = new Set(s.can[personId] ?? []);
  if (on) now.add(what); else now.delete(what);
  updateStation({ ...s, can: { ...s.can, [personId]: [...now] } });
}
export function handOver(s: Station, personId: string): InviteResult {
  if (!founderOnly(s)) return { ok: false, reason: 'Only the founder can hand it over.' };
  if (!s.members.includes(personId) || personId === s.founder) return { ok: false, reason: 'Choose another member.' };
  const { [personId]: _new, ...can } = s.can;
  updateStation({ ...s, founder: personId, can });
  return { ok: true };
}
export function closeStation(s: Station) {
  if (!founderOnly(s)) return;
  stations.list = stations.list.filter((x) => x.id !== s.id);
  // it leaves the sky too: no link or old journey can fly there any more
  placer?.universe.known.delete(s.key);
  saveStations();
}
export function setVisibility(s: Station, v: 'public' | 'private') {
  if (!founderOnly(s)) return;
  updateStation({ ...s, visibility: v });
}
export function rename(s: Station, name: string): InviteResult {
  if (!founderOnly(s)) return { ok: false, reason: 'Only the founder can rename it.' };
  const e = stationNameError(name);
  if (e) return { ok: false, reason: e };
  const next = { ...s, name: name.trim() };
  if (placer) registerStation(placer.universe, next, placer.arrive);
  updateStation(next);
  return { ok: true };
}
export function moveTo(s: Station, hostKey: string): InviteResult {
  if (!founderOnly(s)) return { ok: false, reason: 'Only the founder can move it.' };
  if (!placer?.universe.body(hostKey) || placer.universe.body(hostKey)!.kind !== 'star') return { ok: false, reason: 'Choose a star.' };
  const next = { ...s, host: hostKey };
  registerStation(placer.universe, next, placer.arrive);
  updateStation(next);
  return { ok: true };
}
