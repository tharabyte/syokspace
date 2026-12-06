<script lang="ts">
  import { untrack } from 'svelte';
  import { sparkle } from '../lib/audio.svelte';
  import { ui, world, flyTo, selectBody, toast, share, shareLink, focusDialog } from '../lib/ui.svelte';
  import { repliesToMe, unreadTags, store, notesOnStar, noteById, firstLight, post, writtenToday, timeAgo, MAX_CHARS, DAILY_LIMIT, type Note, type Place, isWatching, watch, unwatch, markPlaceSeen, markSeen, formatDate, type Person } from '../lib/notes.svelte';
  import { bodyInfo, formatDistance } from '../lib/bodies';
  import NoteCard from './NoteCard.svelte';
  import TagPicker from './TagPicker.svelte';
  import FoundStation from './FoundStation.svelte';
  import { Dialog } from 'bits-ui';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { arrive, leave, hush } from '../lib/motion';
  import { TYPE_TEXT } from '../universe/systems';
  import { PLANET_COLOR } from '../engine/Planets';

  let { key }: { key: string } = $props();
  // opening a place, or switching to another, shows its notes still; changes after that move
  hush();
  $effect.pre(() => { void key; hush(); });
  const engine = world.engine!;
  const body = $derived(engine.body(key)!);
  const info = $derived(bodyInfo(world.universe!, body));
  const color = $derived(info.color);
  const flying = $derived(ui.flight.autopilot === key);
  const here = $derived((void ui.flight, engine.isAt(key)));
  const away = $derived((void ui.flight, engine.distanceTo(key)));

  const planets = $derived(info.kind === 'star' ? world.universe!.system(key) : []);
  const planetsReal = $derived(planets.some((p) => p.real));
  function sizeText(re: number) {
    return re < 0.95 || re > 1.05 ? `${re < 10 ? re.toFixed(re < 1 ? 2 : 1) : Math.round(re)}× Earth` : 'Earth-sized';
  }
  const kindText = $derived(info.kind === 'galaxy' ? 'Galaxy' : info.kind === 'planet' ? 'Planet' : info.isSun ? 'Our star' : 'Star');
  // the facts and planets, in a dialog of their own
  let aboutOpen = $state(false);
  let founding = $state(false);
  $effect.pre(() => { void key; aboutOpen = false; founding = false; });

  function openPlanet(k: string) {
    if (engine.isAt(k)) { selectBody(k); return; }
    selectBody(null);
    flyTo(k);
  }

  const all = $derived((void store.notes, notesOnStar(key)));
  const first = $derived(all.length ? firstLight(key) : undefined);
  /** the notes here; their replies are read in the note's pop-up */
  const roots = $derived(all.filter((n) => !n.parent).reverse());
  // people who wrote here come first when you tag someone
  const here_people = $derived([...new Map(all.map((n) => [n.author.id, n.author] as [string, Person])).values()]);
  // the panel lists notes, not replies, so this counts what it lists
  const count = $derived(roots.filter((n) => !n.removed).length);


  // bring a note into view when we were sent here for it
  let scroller: HTMLDivElement | undefined = $state();

  // opening a place counts as seeing what is new there: replies to you, and notes where you watch
  // depends only on which place is open: marking writes the very state it reads, so it
  // must not be tracked (that looped forever once a place was watched)
  $effect(() => {
    const k = key;
    untrack(() => {
      markPlaceSeen(k);
      markSeen([...repliesToMe(), ...unreadTags()].filter((n) => n.star === k).map((n) => n.id));
    });
    return () => untrack(() => markPlaceSeen(k));
  });
  const watching = $derived((void store.watching, isWatching(key)));
  function toggleWatch() {
    if (watching) { unwatch(key); toast(`Stopped watching ${info.name}.`); return; }
    watch(key);
    toast(`Watching ${info.name}. New notes here will be waiting when you come back.`);
  }
  // once the name scrolls out of view, the top bar shows it and gets a solid background
  let scrolled = $state(false);
  $effect.pre(() => { void key; scrolled = false; });
  $effect(() => {
    const id = ui.focusNote;
    if (!id || !scroller || noteById(id)?.star !== key) return;
    setTimeout(() => {
      scroller?.querySelector(`[data-note="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(() => { if (ui.focusNote === id) ui.focusNote = null; }, 2600);
    }, 350);
  });

  /** Generated places are not in any catalogue, so the note carries where it is. */
  function placeOf(): Place | undefined {
    if (key.startsWith('h:') || key.startsWith('r:') || key === 'mw') return undefined;
    return { ...(body as unknown as Record<string, unknown>), pos: [body.pos.x, body.pos.y, body.pos.z] };
  }

  // ----- composer -----
  let text = $state('');
  let box: HTMLTextAreaElement | undefined = $state();
  let error = $state('');
  // "open later": a note sealed until a date you choose
  let sealing = $state(false);
  let sealChoice = $state<'week' | 'month' | 'year' | 'date'>('month');
  let sealDate = $state('');
  const DAY_MS = 86400_000;
  const tomorrowISO = new Date(Date.now() + DAY_MS).toISOString().slice(0, 10);
  function opensAt(): number | undefined {
    if (!sealing) return undefined;
    const now = Date.now();
    if (sealChoice === 'week') return now + 7 * DAY_MS;
    if (sealChoice === 'month') return now + 30 * DAY_MS;
    if (sealChoice === 'year') return now + 365 * DAY_MS;
    if (!sealDate) return undefined;
    const d = new Date(sealDate + 'T09:00:00');
    return d.getTime() > now ? d.getTime() : undefined;
  }
  const left = $derived(store.me ? DAILY_LIMIT - (void store.notes, writtenToday()) : DAILY_LIMIT);

  function submit() {
    error = '';
    if (!store.me) { ui.signInOpen = true; return; }
    if (sealing && sealChoice === 'date' && !opensAt()) { error = 'Pick a date from tomorrow on.'; return; }
    const r = post(key, text, undefined, placeOf(), opensAt());
    if (r.ok) sparkle();
    if (!r.ok) { error = r.reason; return; }
    text = '';
    sealing = false;
    if (r.note.opensAt) toast(`Sealed until ${formatDate(r.note.opensAt)}. Only you can read it until then.`);
    else toast(`Note left on ${info.name}.`);
  }

  function onKeys(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
  }
</script>

<aside class="panel glass">
  <header class="topbar" class:scrolled>
    <!-- at the top: what this is and where you are; once scrolled: its name -->
    <div class="lead">
      <span class="status" aria-hidden={scrolled}>
        <span class="kind">{kindText}</span>
        <span class="pill" class:live={here || flying}>
          {#if here}<i class="pulse"></i>You are here
          {:else if flying}<i class="pulse"></i>Flying there
          {:else}{formatDistance(away)} away{/if}
        </span>
      </span>
      <span class="mini" aria-hidden={!scrolled}>
        <i class="dot" style="--c:{color}"></i>
        <strong>{info.name}</strong>
      </span>
    </div>
    <div class="actions">
    {#if info.kind !== 'planet'}
      <button class="icon-btn watch" class:on={watching} onclick={toggleWatch} aria-pressed={watching}
        aria-label={watching ? 'Stop watching this place' : 'Watch this place'}
        title={watching ? 'Watching: new notes here wait for you. Click to stop.' : 'Watch this place: new notes here will be waiting when you come back'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill={watching ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill={watching ? 'var(--bg, #070a14)' : 'none'}/></svg>
      </button>
    {/if}
    <button class="icon-btn" onclick={() => share(shareLink('place', key), info.name)} aria-label="Share this place" title="Share a link that opens right here">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M16 6l-4-4-4 4M12 2v13"/></svg>
    </button>
    <button class="icon-btn" onclick={() => selectBody(null)} aria-label="Close">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
    </div>
  </header>

  <div class="scroll" bind:this={scroller} onscroll={() => (scrolled = (scroller?.scrollTop ?? 0) > 70)}>
    <!-- just the name and the two things to do; the facts and planets wait behind About -->
    <section class="star">
      <div class="named">
        <div class="orb" class:galaxy={info.kind === 'galaxy'} class:planet={info.kind === 'planet'} style="--c:{color}"></div>
        <div>
          <!-- the top bar already says what kind of place this is -->
          {#if info.eyebrow.toLowerCase() !== kindText.toLowerCase()}<p class="eyebrow">{info.eyebrow}</p>{/if}
          <h1>{info.name}</h1>
        </div>
      </div>
      <div class="doers">
        <button class="btn btn-ghost about" onclick={() => (aboutOpen = true)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>
          About
          {#if info.kind === 'star' && planets.length}<span class="sub">{planets.length} {planets.length === 1 ? 'planet' : 'planets'}</span>{/if}
        </button>
        {#if !here && !flying}
          <button class="btn btn-ghost fly" onclick={() => flyTo(key)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
            Fly here
            <kbd>F</kbd>
          </button>
        {/if}
      </div>
    </section>

    <Dialog.Root bind:open={aboutOpen}>
      <Dialog.Portal>
        <Dialog.Overlay forceMount>
          {#snippet child({ props, open })}
            {#if open}<div {...props} class="about-scrim" transition:fade={{ duration: 180 }}></div>{/if}
          {/snippet}
        </Dialog.Overlay>
        <Dialog.Content forceMount aria-label="About {info.name}" onOpenAutoFocus={focusDialog('.about-pop')}>
          {#snippet child({ props, open })}
            {#if open}
              <div {...props} tabindex="-1" class="about-pop glass" transition:scale={{ start: 0.96, duration: 220, easing: cubicOut }}>
                <header>
                  <div class="orb sm" class:galaxy={info.kind === 'galaxy'} class:planet={info.kind === 'planet'} style="--c:{color}"></div>
                  <div class="ttl">
                    <p class="eyebrow">{info.eyebrow}</p>
                    <Dialog.Title class="about-name">{info.name}</Dialog.Title>
                    {#if info.designation}<p class="desig">{info.designation}</p>{/if}
                  </div>
                  <Dialog.Close>
                    {#snippet child({ props })}
                      <button {...props} class="icon-btn" aria-label="Close">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                      </button>
                    {/snippet}
                  </Dialog.Close>
                </header>
                <div class="about-body">
                  <dl>
                    {#each info.facts as f (f.label)}
                      <div><dt>{f.label}</dt><dd>{f.value}</dd></div>
                    {/each}
                  </dl>
                  <p class="source" class:gen={!info.real}>
                    <span class="chip">{info.real ? 'Real' : 'Generated'}</span>
                    {info.source}
                  </p>
                  {#if info.kind === 'star'}
                    <section class="planets">
                      <h2>
                        {planets.length ? `${planets.length} ${planets.length === 1 ? 'planet' : 'planets'}` : 'No planets'}
                        {#if planets.length}<span class="kind">{planetsReal ? 'real' : 'generated'}</span>{/if}
                      </h2>
                      {#if planets.length}
                        <div class="worlds">
                          {#each planets as p (p.key)}
                            <button class="world" onclick={() => { aboutOpen = false; openPlanet(p.key); }} title="Fly to {p.name}">
                              <span class="ball" style="--c:{p.def?.color ?? PLANET_COLOR[p.type]}"></span>
                              <span class="pn">{p.name.startsWith(info.name + ' ') ? p.name.slice(info.name.length + 1) : p.name}</span>
                              <span class="pt">{p.def ? (p.def.dwarf ? 'Dwarf planet' : p.def.id === 'moon' ? 'Moon' : p.def.kind) : TYPE_TEXT[p.type]} · {sizeText(p.earthRadii)}</span>
                            </button>
                          {/each}
                        </div>
                      {:else}
                        <p class="none">Nothing orbits this star that we know of.</p>
                      {/if}
                    </section>
                    {#if store.me}
                      <section class="build">
                        <p>A station is a home for a group: a class, a family, a night shift. Members write on its board; others read it if it is public.</p>
                        <button class="btn btn-ghost" onclick={() => { aboutOpen = false; founding = true; }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                          Build a station here
                        </button>
                      </section>
                    {/if}
                  {/if}
                </div>
              </div>
            {/if}
          {/snippet}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    <FoundStation bind:open={founding} host={key} />

    {#if info.kind === 'planet'}
      <section class="planet-note">
        <p>Planets are places to visit. Notes live on stars and galaxies.</p>
        {#if info.host}
          <button class="btn btn-ghost host" onclick={() => selectBody(info.host!.key)}>
            Open {info.host.name}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>
          </button>
        {/if}
      </section>
    {:else}
    <section class="notes">
      <div class="notes-head">
        <h2>{count ? `${count} ${count === 1 ? 'note' : 'notes'}` : 'No notes yet'}</h2>
        {#if first}
          <span class="first" title="The first person to leave a note here">
            <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" fill="currentColor"/></svg>
            First light · @{first.author.handle} · {timeAgo(first.at)}
          </span>
        {/if}
      </div>

      {#if !roots.length}
        <div class="empty">
          <p>Nobody has written here yet.</p>
          <p class="sub">Leave the first note and {info.kind === 'galaxy' ? 'this galaxy' : 'this star'} will remember you as its first light.</p>
        </div>
      {/if}

      <!-- notes only: open one to read its replies and answer it -->
      {#each roots as n (n.id)}
        <div class="thread" in:arrive out:leave>
          <NoteCard note={n} compact />
        </div>
      {/each}
    </section>
    {/if}
  </div>

  {#if info.kind !== 'planet'}
  <footer class="composer">
    {#if !store.me}
      <button class="btn btn-primary wide" onclick={() => (ui.signInOpen = true)}>Sign in to leave a note</button>
      <p class="hint">Reading is open. Writing needs a sign-in.</p>
    {:else}
      <div class="field" class:over={text.length > MAX_CHARS}>
        <textarea
          bind:this={box}
          bind:value={text}
          onkeydown={onKeys}
          rows="3"
          placeholder={`Leave a note on ${info.name}…  Type @ to tag a traveller.`}
        ></textarea>
        <TagPicker {box} bind:text prefer={here_people} />
        {#if sealing}
          <div class="seal">
            <span class="lbl">Opens</span>
            {#each [['week', 'In a week'], ['month', 'In a month'], ['year', 'In a year'], ['date', 'On a date']] as [v, label] (v)}
              <button class="when" class:on={sealChoice === v} onclick={() => (sealChoice = v as typeof sealChoice)}>{label}</button>
            {/each}
            {#if sealChoice === 'date'}<input type="date" min={tomorrowISO} bind:value={sealDate} aria-label="Opening date" />{/if}
            <p class="seal-note">Until then only you can read it. Others see a sealed light here.</p>
          </div>
        {/if}
        <div class="row">
          <button class="seal-btn" class:on={sealing} onclick={() => (sealing = !sealing)} aria-pressed={sealing} title="Seal this note until a date you choose">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
              Open later
            </button>
          <!-- the count only matters near the limit -->
          <span class="count" class:warn={text.length > MAX_CHARS - 20}>
            {#if text.length > MAX_CHARS}{text.length - MAX_CHARS} too long{:else if MAX_CHARS - text.length <= 60}{MAX_CHARS - text.length} left{/if}
          </span>
          <button class="btn btn-primary btn-sm" onclick={submit} disabled={!text.trim() || text.length > MAX_CHARS || left <= 0}>
            {sealing ? 'Seal note' : 'Leave note'}
          </button>
        </div>
      </div>
      <p class="quota" class:out={left <= 0}>
        {left > 0 ? `You can leave ${left} more ${left === 1 ? 'note' : 'notes'} today (${DAILY_LIMIT} a day).` : `That's ${DAILY_LIMIT} notes today. You can write again tomorrow.`}
      </p>
      {#if error}<p class="error">{error}</p>{/if}
    {/if}
  </footer>
  {/if}
</aside>

<style>
  .build { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line); display: grid; gap: 10px; }
  .build p { margin: 0; font-size: 12px; line-height: 1.5; color: var(--text-3); }
  .build .btn { justify-self: start; display: inline-flex; gap: 8px; align-items: center; }
  .planets { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line); }
  .planets h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; }
  .planets .kind { font-size: 10px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
  .worlds { display: grid; gap: 2px; margin: 0 -8px; }
  .world { display: grid; grid-template-columns: auto auto 1fr; column-gap: 10px; align-items: center; text-align: left; padding: 7px 8px; border-radius: 10px; min-width: 0; }
  .world:hover { background: rgba(255, 255, 255, 0.05); }
  .ball { width: 12px; height: 12px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, var(--c), color-mix(in srgb, var(--c) 30%, #000) 75%); }
  .pn { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pt { font-size: 11px; color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: right; }
  .none { margin: 0; font-size: 12px; color: var(--text-3); }
  .planet-note { padding: 4px 24px 22px; display: grid; gap: 10px; }
  .planet-note p { margin: 0; font-size: 12.5px; color: var(--text-3); }
  .host { justify-self: start; display: inline-flex; gap: 8px; align-items: center; }
  .orb.planet { background: radial-gradient(circle at 35% 35%, var(--c), color-mix(in srgb, var(--c) 30%, #000) 70%); box-shadow: none; }
  .panel {
    position: fixed; top: 18px; right: 18px; bottom: 18px; width: 400px; z-index: 15;
    border-radius: 20px; display: flex; flex-direction: column; overflow: hidden;
    animation: slide 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  @keyframes slide { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
  /* a top bar that never scrolls: share and close always sit on a background of their own */
  .topbar {
    position: absolute; top: 0; left: 0; right: 0; z-index: 3;
    display: flex; flex-wrap: nowrap; align-items: center; gap: 8px; padding: 10px 12px 8px 24px; min-height: 52px; box-sizing: border-box;
    border-bottom: 1px solid transparent; transition: background 0.2s, border-color 0.2s;
  }
  .topbar.scrolled { background: rgba(8, 11, 22, 0.92); border-bottom-color: var(--line); backdrop-filter: blur(10px); }
  /* the two buttons are one group that never wraps or shrinks, whatever the width */
  .actions { flex: none; display: flex; flex-direction: row; flex-wrap: nowrap; gap: 4px; margin-left: auto; }
  .topbar .icon-btn { color: var(--text-2); flex: none; width: 38px; height: 38px; }
  .lead { flex: 1; min-width: 0; display: grid; }
  .lead > * { grid-area: 1 / 1; min-width: 0; transition: opacity 0.2s, transform 0.2s; }
  .status { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--text-3); white-space: nowrap; overflow: hidden; }
  .status .kind { letter-spacing: 0.12em; text-transform: uppercase; font-size: 10.5px; color: var(--text-2); }
  .pill {
    display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; flex: none;
    border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); font-variant-numeric: tabular-nums;
  }
  .pill.live { color: var(--gold); border-color: rgba(243, 201, 122, 0.3); background: rgba(243, 201, 122, 0.07); }
  .pulse { width: 6px; height: 6px; border-radius: 50%; background: currentColor; animation: beat 1.8s ease-in-out infinite; }
  @keyframes beat { 50% { opacity: 0.35; } }
  .topbar.scrolled .status { opacity: 0; transform: translateY(-4px); pointer-events: none; }
  .mini { display: flex; align-items: center; gap: 8px; opacity: 0; transform: translateY(4px); pointer-events: none; }
  .topbar.scrolled .mini { opacity: 1; transform: none; }
  .mini strong { font-size: 14px; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mini .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--c); box-shadow: 0 0 8px var(--c); }
  /* the bar floats over the top of the scroll area, so nothing is clipped beneath it */
  .scroll { flex: 1; overflow-y: auto; padding-top: 52px; scroll-padding-top: 60px; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.15) transparent; }

  .star { padding: 0 24px 18px; border-bottom: 1px solid var(--line); position: relative; }
  .named { display: flex; align-items: center; gap: 14px; }
  .named > div:last-child { min-width: 0; }
  .named .orb { flex: none; margin: 0; }
  .named h1 { font-size: 26px; overflow-wrap: anywhere; }
  .doers { display: flex; gap: 8px; margin-top: 14px; }
  .doers .btn { flex: 1; height: 38px; min-width: 0; }
  .about .sub { margin-left: auto; font-weight: 400; font-size: 11.5px; color: var(--text-3); }
  .about-scrim { position: fixed; inset: 0; z-index: 30; background: rgba(3, 5, 12, 0.5); backdrop-filter: blur(2px); }
  .about-pop {
    position: fixed; z-index: 31; left: 50%; top: 50%; translate: -50% -50%;
    width: min(460px, calc(100vw - 28px)); max-height: min(720px, calc(100dvh - 40px));
    display: flex; flex-direction: column; border-radius: 20px; background: var(--glass-strong);
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6); outline: none; overflow: hidden;
  }
  .about-pop header { display: flex; align-items: flex-start; gap: 14px; padding: 20px 14px 14px 22px; border-bottom: 1px solid var(--line); }
  .about-pop .ttl { flex: 1; min-width: 0; }
  .about-pop :global(.about-name) { margin: 2px 0 0; font-family: var(--serif); font-weight: 700; font-size: 26px; line-height: 1.1; letter-spacing: -0.04em; color: #f7f4ec; }
  .about-pop .orb.sm { position: static; flex: none; width: 14px; height: 14px; margin: 6px 0 0; }
  .about-pop .orb.sm.galaxy { width: 20px; height: 8px; margin-top: 7px; }
  .about-body { overflow-y: auto; padding: 4px 22px 20px; overscroll-behavior: contain; }
  .about-body dl { margin-top: 16px; }
  @media (max-width: 560px) {
    .about-pop { top: auto; bottom: 0; translate: -50% 0; width: 100vw; max-height: 88dvh; border-radius: 20px 20px 0 0; }
  }
  .orb {
    width: 14px; height: 14px; border-radius: 50%; margin-bottom: 14px;
    background: radial-gradient(circle, #fff 0%, var(--c) 55%, transparent 72%);
    box-shadow: 0 0 18px 4px color-mix(in srgb, var(--c) 55%, transparent), 0 0 46px 10px color-mix(in srgb, var(--c) 22%, transparent);
  }
  .eyebrow { margin: 0; font-size: 11.5px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-3); font-weight: 500; }
  h1 { margin: 4px 0 0; font-family: var(--serif); font-weight: 700; font-size: 30px; line-height: 1.1; letter-spacing: -0.04em; color: #f7f4ec; }
  .desig { margin: 6px 0 0; color: var(--text-3); font-size: 12.5px; }
  dl { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; margin: 20px 0 0; background: var(--line); border-radius: 12px; overflow: hidden; border: 1px solid var(--line); }
  dl div { background: rgba(8, 11, 22, 0.55); padding: 10px 12px; }
  dt { font-size: 10.5px; color: var(--text-3); letter-spacing: 0.02em; text-transform: uppercase; }
  dd { margin: 2px 0 0; font-size: 12.5px; font-weight: 700; color: var(--text); font-variant-numeric: tabular-nums; }
  .orb.galaxy { width: 26px; height: 10px; border-radius: 50%; transform: rotate(-18deg); }
  .source { display: flex; gap: 8px; align-items: flex-start; margin: 14px 0 0; font-size: 11.5px; line-height: 1.5; color: var(--text-3); }
  .chip {
    flex: none; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; line-height: 18px;
    padding: 0 7px; border-radius: 999px; color: #a8f0c6; background: rgba(120, 230, 170, 0.1); border: 1px solid rgba(120, 230, 170, 0.25);
  }
  .gen .chip { color: #d7b8ff; background: rgba(190, 150, 255, 0.1); border-color: rgba(190, 150, 255, 0.28); }
  .fly kbd { margin-left: auto; font: 500 11px var(--sans); color: var(--text-3); border: 1px solid var(--line-strong); border-radius: 6px; padding: 1px 6px; }

  .notes { padding: 6px 24px 18px; }
  .notes-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 14px 0 4px; flex-wrap: wrap; }
  h2 { margin: 0; font-size: 13px; font-weight: 600; letter-spacing: 0.01em; }
  .first { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--gold); }
  .thread { border-bottom: 1px solid var(--line); padding-bottom: 6px; }
  .thread:last-child { border-bottom: 0; }
  .empty { padding: 26px 0 12px; text-align: left; }
  .empty p { margin: 0; font-family: var(--serif); font-weight: 700; font-size: 16px; color: #f1ede3; letter-spacing: -0.02em; }
  .empty .sub { margin-top: 6px; font-family: var(--sans); font-size: 13px; color: var(--text-3); }

  .composer { padding: 14px 16px 16px; border-top: 1px solid var(--line); background: rgba(6, 9, 18, 0.55); }
  .wide { width: 100%; height: 42px; }
  .hint { margin: 8px 0 0; text-align: center; color: var(--text-3); font-size: 12px; }
  .field { position: relative; border: 1px solid var(--line-strong); border-radius: 14px; background: rgba(255,255,255,0.03); transition: border-color 0.15s; }
  .field:focus-within { border-color: rgba(243, 201, 122, 0.45); }
  .field.over { border-color: rgba(255, 138, 128, 0.6); }
  textarea { width: 100%; resize: none; border: 0; outline: 0; background: none; padding: 12px 14px 4px; font-size: 13px; line-height: 1.5; }
  textarea::placeholder { color: var(--text-3); }
  .row { display: flex; align-items: center; gap: 8px; padding: 6px 8px 8px 14px; }
  .count { font-size: 11.5px; color: var(--text-3); font-variant-numeric: tabular-nums; margin-right: auto; white-space: nowrap; }
  .count.warn { color: var(--danger); }
  .seal { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 4px 12px 2px; }
  .seal .lbl { font-size: 11px; color: var(--text-3); margin-right: 2px; }
  .when { font-size: 11px; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--line-strong); color: var(--text-2); }
  .when.on { background: rgba(243, 201, 122, 0.14); border-color: rgba(243, 201, 122, 0.5); color: var(--gold); }
  .seal input { font-size: 11.5px; padding: 3px 8px; border-radius: 8px; border: 1px solid var(--line-strong); background: rgba(255,255,255,0.04); color-scheme: dark; }
  .seal-note { flex-basis: 100%; margin: 2px 0 0; font-size: 11px; color: var(--text-3); }
  .seal-btn { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--text-3); padding: 3px 8px; margin-left: -6px; border-radius: 999px; flex: none; }
  .seal-btn:hover { color: var(--text-2); background: rgba(255,255,255,0.05); }
  .seal-btn.on { color: var(--gold); background: rgba(243, 201, 122, 0.1); }
  .actions .watch.on { color: #fff; }
  .quota { margin: 8px 4px 0; font-size: 11.5px; color: var(--text-3); }
  .quota.out { color: var(--gold); }
  .error { margin: 8px 4px 0; color: var(--danger); font-size: 12.5px; }

  @media (max-width: 720px) {
    .panel { top: auto; left: 8px; right: 8px; bottom: 8px; width: auto; max-height: 72vh; border-radius: 20px; animation-name: up; }
    @keyframes up { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
    h1 { font-size: 26px; }
  }
</style>
