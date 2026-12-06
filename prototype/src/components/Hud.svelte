<script lang="ts">
  import { ui, world, nameOf, selectBody } from '../lib/ui.svelte';
  import { store, setShip, unreadReplies, unreadTags, unreadLetters } from '../lib/notes.svelte';
  import { stations, pendingInvites, STATION_MODELS, ALL_STATION_MODELS } from '../lib/stations.svelte';
  import Avatar from './Avatar.svelte';
  import FloatingCard from './FloatingCard.svelte';
  import { Popover, Switch } from 'bits-ui';
  import { ALL_SHIPS, SHIPS } from '../engine/ShipModels';
  import { pilotHue } from '../lib/pilot';
  import { formatDistance, formatSpeed } from '../lib/bodies';
  import { nearbySummary, NEAR_LY } from '../lib/feed';
  import { sound, setMusic, setEffects, skipTrack, startAudio } from '../lib/audio.svelte';

  const f = $derived(ui.flight);
  const unread = $derived(store.me ? (void store.notes, void store.seenReplies, void store.untagged, void stations.list, unreadReplies().length + unreadTags().length + unreadLetters().length + pendingInvites().length) : 0);
  const near = $derived((void store.notes, void ui.flight, nearbySummary()));
  const dataLabel = { real: 'Real', mixed: 'Real + generated', generated: 'Generated', none: '' } as const;
  let helpOpen = $state(false);
  let soundOpen = $state(false);
  let hangarOpen = $state(false);
  const hue = $derived(store.me ? pilotHue(store.me.name) : 220);
  const muted = $derived(!sound.music && !sound.effects);
  const touch = matchMedia('(pointer: coarse)').matches;
  type Row = [string, string[]];
  const groups: { title: string; rows: Row[] }[] = touch
    ? [
        { title: 'Fly', rows: [['Throttle', ['+ −', 'Pinch']], ['Steer', ['Drag']]] },
        { title: 'Explore', rows: [['Open a star or galaxy', ['Tap']], ['Fly there', ['Fly here']]] },
      ]
    : [
        { title: 'Fly', rows: [['Throttle', ['W S', 'Scroll']], ['Steer', ['Drag', 'A D ↑ ↓']], ['Roll', ['Q E']], ['Boost', ['Shift']], ['Stop', ['Space']]] },
        { title: 'Explore', rows: [['Open a star or galaxy', ['Click']], ['Fly there', ['F']], ['Home to the Sun', ['H']], ['Search', ['/']]] },
        { title: 'Ship and sound', rows: [['Look around', ['Right-drag']], ['Next ship', ['V']], ['Sound on or off', ['M']]] },
      ];
  function nudge(d: number) {
    const e = world.engine;
    if (!e) return;
    if (e.autopilot) e.stop();
    e.ship.throttle = Math.min(1, Math.max(0, e.ship.throttle + d));
  }
  function toggleProfile() {
    if (ui.profileOpen) { ui.profileOpen = false; return; }
    selectBody(null);
    ui.profileOpen = true;
  }
</script>

<div class="hud">
  <div class="where glass">
    <span class="region">{f.region}</span>
    <span class="big">{f.fromSun < 1e-7 ? 'At the Sun' : formatDistance(f.fromSun)} {#if f.fromSun >= 1e-7}<em>from the Sun</em>{/if}</span>
    <span class="small">
      {#if f.following}Following {f.following.signedIn ? '@' + f.following.handle : 'a guest'}
      {:else if f.autopilot}Autopilot to {nameOf(f.autopilot)}
      {:else if f.near}Near {f.near.name} · {formatDistance(f.near.dist)}
      {:else if f.regionKey === null}Between galaxies
      {:else}Between the stars{/if}
    </span>
    {#if near.nearest}
      <button class="small nearby" data-feed-toggle onclick={() => (ui.feed = ui.feed === 'nearby' ? null : 'nearby')} title="Notes around you">
        <i class="dot note"></i>
        {#if near.count}{near.count} {near.count === 1 ? 'note' : 'notes'} within {NEAR_LY} ly
        {:else}Nearest note: {near.nearest.name} · {formatDistance(near.nearest.dist)}{/if}
      </button>
    {/if}
    {#if f.travellers.total}
      <span class="small travellers" title="Sample travellers in this test build">
        <i class="dot pilot"></i>{f.travellers.signedIn} signed in
        <i class="dot guest"></i>{f.travellers.total - f.travellers.signedIn} {f.travellers.total - f.travellers.signedIn === 1 ? 'guest' : 'guests'}
        <em>nearby · samples</em>
      </span>
    {/if}
    <div class="data">
      {#if f.stars !== 'none'}<span class="chip {f.stars}" title="Where the stars around you come from">Stars · {dataLabel[f.stars]}</span>{/if}
      <span class="chip {f.galaxies}" title="Where the galaxies around you come from">Galaxies · {dataLabel[f.galaxies]}</span>
    </div>
  </div>

  <div class="flight glass" class:auto={!!f.autopilot || !!f.following}>
    <div class="gauge" title="Throttle: W / S, scroll, or pinch">
      <div class="fill" style="height:{(f.autopilot || f.following ? 1 : f.throttle) * 100}%"></div>
    </div>
    <div class="read">
      <span class="speed">{formatSpeed(f.speed)}</span>
      <span class="small">{f.following ? `In formation with the ${f.following.shipName} · steer to break away` : f.autopilot ? 'Autopilot · steer to take over' : f.boost ? 'Boost' : f.throttle > 0 ? `Throttle ${Math.round(f.throttle * 100)}%` : touch ? 'Engines idle · tap + to fly' : 'Engines idle · W or scroll to fly'}</span>
    </div>
    {#if touch}
      <button class="stop" onclick={() => nudge(-0.2)} aria-label="Slower">−</button>
      <button class="stop" onclick={() => nudge(0.2)} aria-label="Faster">+</button>
    {:else if f.autopilot || f.following || f.throttle > 0}
      <button class="stop" onclick={() => world.engine?.stop()} title="Stop (Space)">Stop</button>
    {/if}
  </div>

  <div class="toggles glass">
    <button class:on={ui.layers.links} onclick={() => (ui.layers.links = !ui.layers.links)} title="Links between notes that belong together">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
      Links
    </button>
    {#if store.me}
      <button class:on={ui.layers.mine} class="mine" onclick={() => (ui.layers.mine = !ui.layers.mine)} title="Your constellation: your notes joined in your colour, in the order you wrote them">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 18 9 9l5 5 6-9"/></svg>
        Mine
      </button>
    {/if}
    <span class="sep"></span>
    {#if store.me}
      <!-- your profile opens as a side panel, in place of a place's panel -->
      <button class="me" class:on={ui.profileOpen} onclick={toggleProfile} aria-label="Your profile" aria-expanded={ui.profileOpen} title="Your profile: replies, tags, your notes, settings">
        <Avatar name={store.me!.name} size={24} />
        {#if unread > 0}<span class="unread">{unread}</span>{/if}
      </button>
    {:else}
      <button class="signin" onclick={() => (ui.signInOpen = true)}>Sign in</button>
    {/if}
    <Popover.Root bind:open={hangarOpen}>
      <Popover.Trigger>
        {#snippet child({ props })}
          <button {...props} class:on={hangarOpen} title="Choose your ship (V for next)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3 9 12l-6 4 1 2 8-2 8 2 1-2-6-4z"/><path d="M10 19.5h4"/></svg>
            {SHIPS[store.ship]?.name ?? 'Ship'}
          </button>
        {/snippet}
      </Popover.Trigger>
      <FloatingCard label="Your ship" sideOffset={14}>{@render hangar()}</FloatingCard>
    </Popover.Root>
    <Popover.Root bind:open={soundOpen}>
      <Popover.Trigger>
        {#snippet child({ props })}
          <button {...props} class="help" class:on={soundOpen} onclick={(e) => { startAudio(); (props.onclick as ((e: MouseEvent) => void) | undefined)?.(e); }} aria-label="Sound" title="Sound (M)">
            {#if muted}
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>
            {:else}
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>
            {/if}
          </button>
        {/snippet}
      </Popover.Trigger>
      <FloatingCard label="Sound" sideOffset={14}>{@render soundCard()}</FloatingCard>
    </Popover.Root>
    <Popover.Root bind:open={helpOpen}>
      <Popover.Trigger>
        {#snippet child({ props })}<button {...props} class="help" class:on={helpOpen} aria-label="Controls">?</button>{/snippet}
      </Popover.Trigger>
      <FloatingCard label="Controls and credits" sideOffset={14}>{@render help()}</FloatingCard>
    </Popover.Root>
  </div>
</div>

{#snippet hangar()}
    <div class="help-card hangar glass" style="--h:{hue}">
      <span class="label">Your ship</span>
      <div class="pick">
        {#each ALL_SHIPS as k}
          <button class:on={store.ship === k} onclick={() => setShip(k)}>
            <strong>{SHIPS[k].name}</strong>
            <span>{SHIPS[k].role} · {SHIPS[k].length * 2} m</span>
          </button>
        {/each}
      </div>
      <p class="credit">
        {#if store.me}Signed in: your lights glow in your colour and your handle flies with you.
        {:else}As a guest you fly with plain white lights and a "Guest" tag. Sign in to carry your colour and name.{/if}
        <kbd>V</kbd> switches to the next ship.
      </p>
    </div>
{/snippet}

{#snippet soundCard()}
    <div class="help-card sound-card glass">
      <div class="row">
        <label for="sw-music">Music</label>
        <Switch.Root id="sw-music" class="switch" checked={sound.music} onCheckedChange={setMusic}><Switch.Thumb class="thumb" /></Switch.Root>
      </div>
      <!-- always there, so the card keeps its size when music is turned off -->
      <div class="track" class:off={!sound.music}>
        <span>{sound.music ? (sound.track || 'Starting…') : 'Music is off'}</span>
        <button onclick={skipTrack} disabled={!sound.music}>Next</button>
      </div>
      <div class="row">
        <label for="sw-fx">Sound effects</label>
        <Switch.Root id="sw-fx" class="switch" checked={sound.effects} onCheckedChange={setEffects}><Switch.Thumb class="thumb" /></Switch.Root>
      </div>
      <p class="credit">Calm ambient tracks, CC0, from OpenGameArt. <kbd>M</kbd> mutes everything.</p>
    </div>
{/snippet}

{#snippet help()}
    <div class="help-card controls glass">
      <header><strong>Controls</strong><Popover.Close>{#snippet child({ props })}<button {...props} class="close" aria-label="Close">×</button>{/snippet}</Popover.Close></header>
      {#each groups as g}
        <section>
          <span class="label">{g.title}</span>
          <dl>
            {#each g.rows as [what, keys]}
              <div><dt>{what}</dt><dd>{#each keys as k, i}{#if i}<i>or</i>{/if}{#each k.split(' ') as part}<kbd>{part}</kbd>{/each}{/each}</dd></div>
            {/each}
          </dl>
        </section>
      {/each}
      <p class="note">Speed follows your surroundings: slow near stars, fast between them, fastest between galaxies.</p>
      <p class="note legend"><i class="dot pilot"></i>pilot <i class="dot guest"></i>guest · other ships are samples</p>
      <p class="note legend"><i class="dl reply"></i>reply <i class="dl link"></i>link · a link says two notes belong together</p>
      <details>
        <summary>About the data</summary>
        <ul>
          <li><b>Stars</b> HYG Database v4, astronexus (CC BY-SA 4.0)</li>
          <li><b>Planets</b> NASA Exoplanet Archive; Solar System orbits from NASA JPL</li>
          <li><b>Galaxies</b> Updated Nearby Galaxy Catalog (Karachentsev et al. 2013), 2MASS Redshift Survey (Huchra et al. 2012), via VizieR</li>
          <li><b>Milky Way</b> NASA/Goddard SVS, Gaia DR2 (ESA/Gaia/DPAC)</li>
          <li><b>Ships</b> {ALL_SHIPS.map((k) => SHIPS[k].credit).join(', ')}, Sketchfab (CC BY 4.0)</li>
          <li><b>Stations</b> {ALL_STATION_MODELS.map((k) => STATION_MODELS[k].credit).join(', ')}, Sketchfab (CC BY 4.0)</li>
          <li><b>Music</b> The Cynic Project, joth, Adiutorium, OpenGameArt (CC0)</li>
          <li>Everything beyond the catalogues is generated. Notes are samples, saved only in this browser.</li>
        </ul>
      </details>
    </div>
{/snippet}

<style>
  .hud { position: fixed; left: 18px; bottom: 18px; z-index: 12; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
  .where, .flight { box-sizing: border-box; width: 340px; max-width: calc(100vw - 36px); }
  .where { display: flex; flex-direction: column; padding: 10px 16px 12px; border-radius: 14px; overflow-wrap: anywhere; }
  .where .small { white-space: normal; }
  .region { font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--gold); }
  .big { font-size: 15px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .data { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
  .chip { font-size: 10px; letter-spacing: 0.04em; line-height: 18px; padding: 0 8px; border-radius: 999px; border: 1px solid; }
  .chip.real { color: #a8f0c6; background: rgba(120, 230, 170, 0.08); border-color: rgba(120, 230, 170, 0.22); }
  .chip.mixed { color: #e9e2b8; background: rgba(230, 220, 150, 0.08); border-color: rgba(230, 220, 150, 0.22); }
  .chip.generated { color: #d7b8ff; background: rgba(190, 150, 255, 0.08); border-color: rgba(190, 150, 255, 0.25); }
  .flight { display: flex; align-items: center; gap: 12px; padding: 10px 12px 10px 12px; border-radius: 14px; }
  .gauge { width: 6px; height: 34px; border-radius: 3px; background: rgba(255,255,255,0.08); position: relative; overflow: hidden; flex: none; }
  .fill { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(to top, #6fa8ff, #bfe0ff); border-radius: 3px; transition: height 0.12s; }
  .auto .fill { background: linear-gradient(to top, #c99a4a, var(--gold)); }
  .read { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .speed { font-size: 14px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .stop { font-size: 11.5px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line-strong); color: var(--text-2); }
  .stop:hover { color: var(--text); background: rgba(255,255,255,0.06); }
  .big em { font-style: normal; font-weight: 400; color: var(--text-2); }
  .small { font-size: 12px; color: var(--text-3); }
  .travellers { display: flex; align-items: center; gap: 5px; margin-top: 2px; }
  .travellers em { font-style: normal; opacity: 0.7; }
  .dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
  .dot + .dot, .travellers .dot.guest { margin-left: 6px; }
  .dot.pilot { background: var(--gold); box-shadow: 0 0 6px rgba(240, 200, 120, 0.7); }
  .nearby { display: flex; align-items: center; gap: 6px; margin-top: 2px; text-align: left; color: var(--text-2); }
  .nearby:hover { color: var(--gold); }
  .dot.note { background: var(--gold); box-shadow: 0 0 8px 1px rgba(243, 201, 122, 0.6); }
  .dot.guest { border: 1px solid rgba(220, 225, 235, 0.6); }

  .hangar { width: 360px; gap: 8px; }
  .label { font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-3); }
  .pick { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .pick button { text-align: left; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--line); display: flex; flex-direction: column; transition: border-color 0.15s, background 0.15s; }
  .pick button:hover { background: rgba(255,255,255,0.04); }
  .pick button.on { border-color: hsl(var(--h) 85% 62% / 0.7); background: hsl(var(--h) 85% 62% / 0.09); }
  .pick strong { font-size: 12.5px; font-weight: 700; color: var(--text); }
  .pick span { font-size: 10.5px; color: var(--text-3); }
  .row { display: flex; align-items: center; justify-content: space-between; color: var(--text); min-height: 26px; }
  .row label { cursor: pointer; flex: 1; }
  /* Bits UI Switch: the root and thumb are its elements, so they are styled through the card */
  .sound-card :global(.switch) {
    position: relative; width: 36px; height: 20px; flex: none; border-radius: 999px; padding: 0;
    background: rgba(255, 255, 255, 0.12); border: 1px solid var(--line-strong); transition: background 0.18s, border-color 0.18s;
  }
  .sound-card :global(.switch[data-state='checked']) { background: var(--gold); border-color: var(--gold); }
  .sound-card :global(.switch:focus-visible) { outline: 2px solid var(--gold); outline-offset: 2px; }
  .sound-card :global(.thumb) {
    position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #e9ecf5;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4); transition: transform 0.18s cubic-bezier(0.3, 0.7, 0.3, 1);
  }
  .sound-card :global(.thumb[data-state='checked']) { transform: translateX(16px); background: #1a1408; }
  .track { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 11.5px; color: var(--text-3); margin-top: -4px; min-height: 22px; }
  .track.off { opacity: 0.5; }
  .track button:disabled { cursor: default; opacity: 0.6; }
  .track span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .track button { font-size: 11px; padding: 2px 9px; border: 1px solid var(--line-strong); border-radius: 999px; color: var(--text-2); }
  .toggles { display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 999px; }
  .toggles button {
    display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: 999px;
    font-size: 12.5px; color: var(--text-3); transition: background 0.15s, color 0.15s;
  }
  .toggles button:hover { color: var(--text-2); }
  .toggles button.on { color: var(--text); background: rgba(255,255,255,0.08); }
  .toggles button.mine.on { color: var(--ice); background: rgba(143, 227, 255, 0.1); }
  .sep { width: 1px; height: 18px; background: var(--line-strong); margin: 0 4px; }
  .toggles .help { width: 30px; padding: 0; justify-content: center; font-weight: 600; }
  .toggles .help.on { color: var(--text); background: rgba(255,255,255,0.08); }
  .controls { width: 340px; gap: 12px; padding: 14px 16px 12px; }
  .controls header { display: flex; justify-content: space-between; align-items: center; }
  .controls header strong { color: var(--text); font-size: 13px; }
  .close { width: 24px; height: 24px; border-radius: 50%; color: var(--text-3); font-size: 16px; line-height: 1; }
  .close:hover { color: var(--text); background: rgba(255,255,255,0.06); }
  .controls section { display: grid; gap: 6px; }
  .controls dl { margin: 0; display: grid; gap: 5px; }
  .controls dl div { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .controls dt { color: var(--text-2); font-size: 12px; }
  .controls dd { margin: 0; display: flex; align-items: center; gap: 3px; }
  .controls dd kbd { margin: 0; }
  .controls dd i { font-style: normal; font-size: 10.5px; color: var(--text-3); margin: 0 4px; }
  .note { margin: 0; font-size: 11.5px; color: var(--text-3); line-height: 1.5; }
  .legend { display: flex; align-items: center; gap: 5px; }
  .toggles .me { position: relative; padding: 0 4px; }
  .unread {
    position: absolute; top: -4px; right: -4px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px;
    background: var(--gold); color: #1a1408; font-size: 10px; font-weight: 700; display: grid; place-items: center; box-shadow: 0 0 0 2px #05070f;
  }
  .toggles .signin { color: #1a1408; background: var(--gold); font-weight: 600; }
  .toggles .signin:hover { background: #f7d796; color: #1a1408; }
  .legend .dot.guest { margin-left: 8px; }
  .dl { display: inline-block; width: 18px; height: 3px; flex: none; background-size: 6px 3px; background-repeat: repeat-x; }
  .dl.reply { background-image: radial-gradient(circle, var(--reply) 1.3px, transparent 1.6px); }
  .dl.link { background-image: radial-gradient(circle, var(--link) 0.9px, transparent 1.2px); background-size: 5px 3px; margin-left: 8px; }
  details { border-top: 1px solid var(--line); padding-top: 8px; }
  summary { cursor: pointer; font-size: 11.5px; color: var(--text-3); list-style: none; }
  summary::before { content: '›'; display: inline-block; margin-right: 6px; transition: transform 0.15s; }
  details[open] summary::before { transform: rotate(90deg); }
  summary:hover { color: var(--text-2); }
  details ul { margin: 8px 0 0; padding: 0; list-style: none; display: grid; gap: 5px; font-size: 11px; color: var(--text-3); line-height: 1.45; }
  details b { color: var(--text-2); font-weight: 600; margin-right: 4px; }
  .help-card { width: 380px; max-width: calc(100vw - 24px); box-sizing: border-box; padding: 14px 16px; border-radius: 14px; font-size: 12.5px; color: var(--text-2); display: grid; gap: 6px; }
  kbd { font: 500 11px var(--sans); color: var(--text); border: 1px solid var(--line-strong); border-radius: 6px; padding: 1px 6px; margin-right: 4px; }
  .credit + .credit { border-top: 0; padding-top: 0; }
  .credit { margin: 6px 0 0; padding-top: 10px; border-top: 1px solid var(--line); font-size: 11.5px; color: var(--text-3); line-height: 1.5; }
  @media (max-width: 720px) {
    .hud { left: 10px; bottom: 10px; }
    .where, .flight { width: calc(100vw - 20px); padding: 8px 12px; }
    .data { display: none; }
    .toggles button { font-size: 0; gap: 0; padding: 0 9px; }
    .toggles .help { font-size: 12.5px; }
  }
  .help-card.sound-card { width: 300px; gap: 10px; }
  /* long track names must shorten with an ellipsis, not stretch the card */
  .sound-card > * { min-width: 0; }
  .track span { flex: 1; min-width: 0; }
  .track button { flex: none; }
</style>
