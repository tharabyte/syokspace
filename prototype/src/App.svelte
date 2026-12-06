<script lang="ts">
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import { Engine } from './engine/Engine';
  import { loadStars } from './engine/data';
  import { loadGalaxies } from './universe/galaxies';
  import { loadExoplanets } from './universe/systems';
  import { galToThree } from './universe/galaxy';
  import { Universe, type Body } from './universe/Universe';
  import { ui, world, flyTo, selectBody, toast, hiddenStation, saveLayers } from './lib/ui.svelte';
  import ConfirmDialog from './components/ConfirmDialog.svelte';
  import { unreadReplies, unreadTags, waitingLetters, inSky, post, link, writtenToday, visibleNotes, canWriteAt, store, initNotes, myNotes, noteById, setShip, watchedPlaces, isSealed, personById, pathOpen, canSee, photoOf, repliesToMe, tagsOfMe, editNote, canEdit } from './lib/notes.svelte';
  import { stations, registerStationBodies, canSeeStation, STATION_MODELS, myStations, gatheringNow, hereNow, pruneGatherings, startNear } from './lib/stations.svelte';
  import * as Stn from './lib/stations.svelte';
  import { recentNotes } from './lib/feed';
  import WelcomeBack from './components/WelcomeBack.svelte';
  import JourneyBar from './components/JourneyBar.svelte';
  import NotePopup from './components/NotePopup.svelte';
  import TravellerPage from './components/TravellerPage.svelte';
  import Profile from './components/Profile.svelte';
  import { journey, onFlight, pathOf, placesOf } from './lib/journey.svelte';
  import { nameIndex } from './lib/bodies';
  import Loader from './components/Loader.svelte';
  import TopBar from './components/TopBar.svelte';
  import StarPanel from './components/StarPanel.svelte';
  import StationPanel from './components/StationPanel.svelte';
  import Hud from './components/Hud.svelte';
  import SignIn from './components/SignIn.svelte';
  import Intro from './components/Intro.svelte';
  import Crossing from './components/Crossing.svelte';
  import HoverCard from './components/HoverCard.svelte';
  import TravellerCard from './components/TravellerCard.svelte';
  import { startAudio, toggleAll, tick } from './lib/audio.svelte';
  import { ALL_SHIPS, GUEST_LIVERY, SHIPS, pilotLivery } from './engine/ShipModels';
  import { pilotHue } from './lib/pilot';

  let canvas: HTMLCanvasElement;
  let labels: HTMLDivElement;
  // Start-up runs in steps; the loading screen stays until the last one is done.
  const STEPS = ['Downloading the star catalogue', 'Galaxy surveys and exoplanets', 'Placing the notes', 'Building the universe', 'The Milky Way', 'Your ship', 'Preparing the first frames'];
  const WEIGHT = [0.42, 0.1, 0.08, 0.1, 0.12, 0.08, 0.1];
  let step = $state(0);
  let stepFraction = $state(0);
  let ready = $state(false);
  const progress = $derived(WEIGHT.slice(0, step).reduce((a, w) => a + w, 0) + WEIGHT[step] * stepFraction);
  let loaded = $state(false);
  const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
  const until = (ok: () => boolean) => new Promise<void>((done) => { const t = () => (ok() ? done() : setTimeout(t, 50)); t(); });
  function go(n: number) { step = n; stepFraction = 0; }
  let failed = $state('');
  let byName: (name: string) => string | undefined = () => undefined;

  onMount(() => {
    boot().catch((e) => (failed = String(e?.message ?? e)));
  });

  async function boot() {
    go(0);
    const galaxiesP = loadGalaxies(), exoP = loadExoplanets();
    const stars = await loadStars((p) => (stepFraction = p));
    go(1);
    const [galaxies, exo] = await Promise.all([galaxiesP, exoP]);
    go(2);
    await nextFrame();
    const universe = new Universe(stars, galaxies);
    universe.setExoplanets(exo);
    world.universe = universe;
    byName = nameIndex(universe);
    initNotes(universe, (key, place) => {
      const [x, y, z] = place.pos;
      universe.known.set(key, { ...place, pos: new THREE.Vector3(x, y, z) } as unknown as Body);
    });
    go(3);
    await nextFrame();
    const engine = new Engine(canvas, labels, universe);
    world.engine = engine;
    // stations float beside their host stars, a little inside where you stop for the star
    registerStationBodies(universe, (b) => engine.arriveDistance(b));
    if (import.meta.env.DEV) Object.assign(window, { syok: { world, ui, store, THREE, galToThree, stations, st: Stn, api: { post, link, writtenToday, visibleNotes, canWriteAt, inSky, pathOf, recentNotes, pathOpen, photoOf, repliesToMe, tagsOfMe, editNote, canEdit } } });
    engine.onSelect = (key) => {
      if (key) tick();
      selectBody(key);
    };
    engine.onHover = (key) => (ui.hovered = key);
    let bumpedAt = 0;
    engine.onBump = (who, strength) => {
      const now = performance.now();
      if (now - bumpedAt < 4000) return;
      bumpedAt = now;
      const whose = who.signedIn ? `@${who.handle}'s ${who.shipName}` : `a guest's Courier`;
      toast(strength > 0.6 ? `Hard bump with ${whose}. Shields held.` : `You bumped into ${whose}.`);
    };
    engine.onTraveller = (who) => { tick(); ui.traveller = who; };
    engine.onFollow = (who) => (ui.flight = { ...ui.flight, following: who });
    let crossId = 0;
    engine.onCrossing = (c) => (ui.crossing = { ...c, id: ++crossId });
    let last = 0;
    engine.onFrame = (f) => {
      const now = performance.now();
      if (now - last < 100) return;
      last = now;
      ui.flight = f;
    };
    engine.onAutopilot = (key) => { ui.flight = { ...ui.flight, autopilot: key }; onFlight(key); };
    loaded = true;
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    go(4);
    await engine.skyReady;
    go(5);
    await until(() => engine.ship.ready);
    go(6);
    await engine.warmUp();
    stepFraction = 1;
    ready = true;
  }

  /**
   * Shared links land straight there, no flight:
   * #n/<note id> a note, #at/<key> any place, #Betelgeuse or #Andromeda Galaxy by name.
   */
  function openFromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (!h) return;
    const e = world.engine!;
    let key: string | undefined;
    let note: string | undefined;
    if (h.startsWith('n/')) {
      const n = noteById(h.slice(2));
      // a private station's note does not exist for you: say so as for any missing note
      if (!n || !canSee(n)) { toast('That note is not here. In this test build, notes live only in the browser they were written in.'); return; }
      key = n.star;
      note = n.id;
    } else if (h.startsWith('at/')) key = h.slice(3);
    else key = byName(h);
    if (!key || !e.body(key) || hiddenStation(key)) { toast('Could not find that place.'); return; }
    if (ui.intro) { ui.intro = false; localStorage.setItem('syok.introSeen', '1'); }
    e.jumpTo(key);
    if (note) ui.focusNote = note;
    selectBody(key);
  }

  // Keep the 3D layers in step with the notes.
  // the Links and Mine switches are remembered
  $effect(() => { void ui.layers.links; void ui.layers.mine; saveLayers(); });

  // a station that stops being visible to you (made private, you were removed, it closed) closes at once
  $effect(() => {
    void stations.list; void store.me;
    const k = ui.selected;
    if (k && hiddenStation(k)) selectBody(null);
    const n = ui.openNote ? noteById(ui.openNote) : undefined;
    if (n && !canSee(n)) ui.openNote = null;
  });

  // a gathering where you are: the members who are there fly around the station
  // (checked every two seconds: arriving is engine state, not something the page watches)
  $effect(() => {
    if (!loaded) return;
    const e = world.engine;
    if (!e) return;
    const check = () => {
      const s = stations.list.find((x) => e.isAt(x.key) && canSeeStation(x) && gatheringNow(x));
      if (!s) { e.gatherAt(null, []); return; }
      const people = hereNow(s, true).filter((id) => id !== store.me?.id).map((id) => personById(id)).filter((p) => !!p)
        .map((p) => ({ name: p!.name, handle: p!.handle, hue: pilotHue(p!.name) }));
      e.gatherAt(s.key, people);
    };
    check();
    const t = setInterval(check, 2000);
    return () => clearInterval(t);
  });

  // gatherings starting while you are here: say so once; old one-off ones are dropped
  let clock = $state(Date.now());
  const told = new Set<string>();
  $effect(() => {
    const t = setInterval(() => {
      clock = Date.now();
      pruneGatherings();
      for (const s of myStations()) {
        const g = gatheringNow(s);
        if (!g) continue;
        // this week's hour of it (one-off ones have only one)
        const start = startNear(g, clock);
        const id = `${g.id}:${start}`;
        if (told.has(id)) continue;
        told.add(id);
        // only when it has just begun: one already going when you arrived is in Welcome back and the panel
        if (clock - start < 45_000) toast(`Gathering now at ${s.name}.`);
      }
    }, 30_000);
    return () => clearInterval(t);
  });

  // stations you can see: the engine draws, labels and flies to these only
  $effect(() => {
    if (!loaded) return;
    const e = world.engine;
    if (!e || !store.ready) return;
    void store.me;
    e.setStations(stations.list.filter(canSeeStation).map((s) => ({ key: s.key, name: s.name, hue: s.look.hue, file: STATION_MODELS[s.look.model].file })));
  });

  $effect(() => {
    if (!loaded) return;
    const e = world.engine;
    if (!e || !store.ready) return;
    const notes = store.notes;
    const meId = store.me?.id;
    const now = Date.now();
    const counts = new Map<string, { count: number; mine: boolean; sealed: number }>();
    for (const n of notes) {
      if (n.removed || !canSee(n)) continue;
      const c = counts.get(n.star) ?? { count: 0, mine: false, sealed: 0 };
      c.count++;
      if (isSealed(n, now)) c.sealed++;
      if (meId && n.author.id === meId) c.mine = true;
      counts.set(n.star, c);
    }
    // something new waiting for you: replies you have not read, new notes where you watch
    void store.seenReplies;
    void store.openedLetters;
    const fresh = new Set<string>([...unreadReplies(), ...unreadTags(), ...waitingLetters()].map((n) => n.star));
    for (const w of watchedPlaces()) if (w.fresh.length) fresh.add(w.key);
    // stations you can see are marked in their own colour, with notes or not
    void store.me;
    const seenStations = stations.list.filter(canSeeStation);
    const hueOf = new Map(seenStations.map((s) => [s.key, s.look.hue]));
    for (const s of seenStations) if (!counts.has(s.key)) counts.set(s.key, { count: 0, mine: false, sealed: 0 });
    e.setNoteBodies([...counts].map(([key, c]) => ({ key, count: c.count, mine: c.mine, fresh: fresh.has(key), sealed: c.count > 0 && c.sealed === c.count, station: hueOf.get(key) })));
    const links: [string, string][] = [];
    for (const n of notes) {
      if (n.removed) continue;
      for (const id of n.links ?? []) {
        const t = noteById(id);
        if (t && !t.removed && t.star !== n.star) links.push([n.star, t.star]);
      }
    }
    e.setLinks(links);
  });

  $effect(() => {
    if (!loaded) return;
    const e = world.engine;
    if (!e || !store.ready) return;
    void store.notes;
    // a constellation: someone's notes joined in the order they wrote them, in their colour.
    // The traveller you are looking at or following; otherwise your own.
    const me = store.me;
    const showing = journey.now?.who ?? (ui.person ? personById(ui.person) : undefined);
    const who = showing && (showing.id === me?.id || pathOpen(showing.id)) ? showing : ui.layers.mine ? me : null;
    const path = who ? placesOf(who.id === me?.id ? myNotes().filter(inSky) : pathOf(who.id)) : [];
    e.setPath(path, who ? new THREE.Color().setHSL(pilotHue(who.name) / 360, 0.7, 0.72).getHex() : 0x8fe3ff);
  });

  // a station open: its members' constellations, each in their colour (those who share their path)
  $effect(() => {
    if (!loaded) return;
    const e = world.engine;
    if (!e || !store.ready) return;
    void store.notes; void stations.list; void store.me; void store.sharePath;
    const k = ui.selected;
    const s = k && k.startsWith('st:') && !hiddenStation(k) ? stations.list.find((x) => x.key === k) : undefined;
    if (!s) { e.setConstellations([]); return; }
    const list = s.members.flatMap((id) => {
      const p = personById(id);
      if (!p || !pathOpen(id)) return [];
      const keys = placesOf(id === store.me?.id ? myNotes().filter(inSky) : pathOf(id));
      return keys.length > 1 ? [{ hue: pilotHue(p.name), keys }] : [];
    });
    e.setConstellations(list);
  });

  // the route of a journey, as far as you have flown
  $effect(() => {
    if (!loaded) return;
    const e = world.engine;
    if (!e) return;
    const j = journey.now;
    const stars: string[] = [];
    if (j) for (const id of j.stops.slice(0, j.index + (j.flying ? 0 : 1))) {
      const s = noteById(id)?.star;
      if (s && stars[stars.length - 1] !== s) stars.push(s);
    }
    e.setJourney(stars);
  });

  // Your own ship: the one you picked; signed in, its lights carry your colour.
  $effect(() => {
    if (!loaded) return;
    const e = world.engine;
    if (!e) return;
    const me = store.me;
    const kind = SHIPS[store.ship] ? store.ship : ALL_SHIPS[0];
    e.setPlayerShip(kind, me ? pilotLivery(pilotHue(me.name)) : GUEST_LIVERY);
  });

  $effect(() => {
    if (!loaded) return;
    world.engine?.setRightInset(ui.selected !== null || (ui.profileOpen && !!store.me) ? 436 : 0);
  });

  $effect(() => {
    if (!loaded) return;
    const e = world.engine;
    if (!e) return;
    e.layers.links = ui.layers.links;
  });

  function goHome() {
    const u = world.universe;
    if (!u) return;
    selectBody(null);
    flyTo(`h:${u.stars.sol}`, false);
    toast('Autopilot engaged. Heading home to the Sun.');
  }

  function onKey(ev: KeyboardEvent) {
    const typing = (ev.target as HTMLElement)?.closest('input, textarea');
    if (ev.key === 'Escape') {
      // an open dialog or popover (Bits UI) takes the Escape itself
      if (document.querySelector('[data-dialog-content], [data-alert-dialog-content], [data-popover-content], [data-dropdown-menu-content]')) return;
      if (ui.signInOpen) { ui.signInOpen = false; return; }
      if (ui.profileOpen) { ui.profileOpen = false; return; }
      if (!typing) selectBody(null);
    }
    if (typing || ev.metaKey && ev.key !== 'k' || ev.altKey) return;
    if (document.querySelector('[data-dialog-content], [data-alert-dialog-content]')) return;
    if (ev.key === '/' || (ev.key === 'k' && (ev.metaKey || ev.ctrlKey))) {
      ev.preventDefault();
      ui.searchOpen = true;
    }
    if ((ev.key === 'f' || ev.key === 'F') && ui.selected !== null) flyTo(ui.selected);
    if (ev.key === 'h' || ev.key === 'H') goHome();
    if (ev.key === 'v' || ev.key === 'V') {
      const next = ALL_SHIPS[(ALL_SHIPS.indexOf(store.ship) + 1) % ALL_SHIPS.length];
      setShip(next);
      toast(`Now flying the ${SHIPS[next].name}, ${SHIPS[next].role.toLowerCase()}.`);
    }
    if (ev.key === 'm' || ev.key === 'M') { startAudio(); toast(toggleAll() ? 'Sound on.' : 'Sound off.'); }
  }
</script>

<svelte:window onkeydown={onKey} onpointerdowncapture={startAudio} onkeydowncapture={startAudio} />

<main>
  <canvas bind:this={canvas} class="sky"></canvas>
  <div bind:this={labels} class="labels" class:hidden={!loaded || ui.intro}></div>

  {#if loaded}
    <TopBar />
    <Hud />
    {#if ui.hovered !== null && ui.hovered !== ui.selected}
      <HoverCard key={ui.hovered} />
    {/if}
    {#if ui.traveller}
      {#key ui.traveller.id}<TravellerCard who={ui.traveller} />{/key}
    {/if}
    {#if ui.selected !== null}
      {#key ui.selected}
        {#if ui.selected.startsWith('st:')}<StationPanel key={ui.selected} />{:else}<StarPanel key={ui.selected} />{/if}
      {/key}
    {:else if ui.profileOpen && store.me}
      <Profile />
    {/if}
    {#if ui.crossing}
      {#key ui.crossing.id}<Crossing c={ui.crossing} />{/key}
    {/if}
    <SignIn />
    {#if ui.intro}<Intro />{/if}
    <ConfirmDialog />
    <WelcomeBack />
<NotePopup />
<TravellerPage />
    {#if journey.now}<JourneyBar />{/if}
    {#if ui.toast}
      {#key ui.toast.id}
        <div class="toast glass">{ui.toast.text}</div>
      {/key}
    {/if}
  {/if}

  <Loader steps={STEPS} {step} {progress} done={ready} error={failed} notes={store.notes.length} />
</main>

<style>
  main { position: fixed; inset: 0; }
  .sky { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: crosshair; }
  .labels { position: absolute; inset: 0; pointer-events: none; overflow: hidden; transition: opacity 1s; }
  .labels.hidden { opacity: 0; }
  .toast {
    position: fixed; left: 50%; bottom: 28px; translate: -50% 0;
    padding: 10px 16px; border-radius: 999px; font-size: 13px; z-index: 50;
    animation: rise 0.25s ease-out;
  }
</style>
