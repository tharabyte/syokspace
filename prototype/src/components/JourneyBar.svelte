<script lang="ts">
  // Following a traveller: where you are on their path, and the next stop.
  import { fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { ui, world, nameOf, openPerson } from '../lib/ui.svelte';
  import { store, noteById, type Note } from '../lib/notes.svelte';
  import { journey, continuePath, skipFlight, endJourney, resume, currentStop } from '../lib/journey.svelte';
  import Avatar from './Avatar.svelte';

  const j = $derived(journey.now!);
  const cur = $derived((void store.notes, void j.index, currentStop()));
  const next = $derived((void store.notes, j.index < j.stops.length - 1 ? noteById(j.stops[j.index + 1]) : undefined));
  const last = $derived(j.index >= j.stops.length - 1);
  // at the stop, or paused on the way after taking the controls
  const here = $derived((void ui.flight, !!cur && !j.flying && !!world.engine?.isAt(cur.star)));
  const places = $derived(new Set(j.stops.slice(0, j.index + 1).map((id) => noteById(id)?.star)).size);

  const opening = (n: Note) => (n.text.length > 60 ? n.text.slice(0, 58).trimEnd() + '…' : n.text);
</script>

<div class="journey glass" class:panel-open={ui.selected !== null || ui.profileOpen} role="region" aria-label="Following @{j.who.handle}" transition:fly={{ y: -10, duration: 260, easing: cubicOut }}>
  <header>
    <button class="who" onclick={() => openPerson(j.who.id)} title="Open @{j.who.handle}'s page">
      <Avatar name={j.who.name} size={20} />
      <span class="title">@{j.who.handle}'s path</span>
    </button>
    <span class="meta">Stop {j.index + 1} of {j.stops.length}</span>
    <button class="icon-btn end" onclick={() => endJourney()} aria-label="Stop following" title="Stop following">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  </header>

  {#if !cur}
    <p class="say">This note is no longer here.</p>
    {#if !last}<button class="btn btn-ghost btn-sm" onclick={continuePath}>Skip to the next stop</button>{/if}
  {:else if j.flying}
    <div class="row">
      <p class="say"><span class="pulse"></span>Flying to <strong>{nameOf(cur.star)}</strong>…</p>
      <button class="btn btn-ghost btn-sm" onclick={skipFlight} title="Skip the flight and be there now">Jump there</button>
    </div>
  {:else if !here}
    <div class="row">
      <p class="say">Paused on the way to <strong>{nameOf(cur.star)}</strong>.</p>
      <button class="btn btn-primary btn-sm" onclick={resume}>Fly on</button>
    </div>
  {:else if next}
    <button class="go" onclick={continuePath}>
      <span class="where">Continue to <strong>{nameOf(next.star)}</strong>{next.star === cur.star ? ' (same place)' : ''}</span>
      <span class="quote">“{opening(next)}”</span>
      <span class="arrow" aria-hidden="true">→</span>
    </button>
  {:else}
    <div class="row">
      <p class="say">The end of @{j.who.handle}'s path. {j.stops.length} {j.stops.length === 1 ? 'note' : 'notes'} across {places} {places === 1 ? 'place' : 'places'}.</p>
      <button class="btn btn-primary btn-sm" onclick={() => endJourney()}>Finish</button>
    </div>
  {/if}
</div>

<style>
  .journey {
    position: fixed; z-index: 16; top: 76px; left: 50%; translate: -50% 0;
    width: min(440px, calc(100vw - 36px)); box-sizing: border-box; padding: 10px 12px 12px; border-radius: 16px;
    display: grid; gap: 8px; background: var(--glass-strong); box-shadow: 0 16px 50px rgba(0, 0, 0, 0.45);
    transition: left 0.3s ease;
  }
  /* keep it in the open sky, left of the place panel */
  .journey.panel-open { left: calc((100vw - 436px) / 2); }
  header { display: flex; align-items: center; gap: 10px; }
  .who { display: inline-flex; align-items: center; gap: 8px; min-width: 0; padding: 2px 6px 2px 2px; border-radius: 999px; }
  .who:hover { background: rgba(255, 255, 255, 0.06); }
  .title { font-size: 12.5px; font-weight: 650; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta { flex: 1; min-width: 0; font-size: 11.5px; color: var(--text-3); white-space: nowrap; }
  .end { width: 28px; height: 28px; color: var(--text-3); flex: none; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .say { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--text-2); display: flex; align-items: center; gap: 8px; }
  .say strong { color: var(--text); }
  .pulse { width: 7px; height: 7px; border-radius: 50%; background: var(--link); flex: none; animation: beat 1.4s ease-in-out infinite; }
  @keyframes beat { 50% { opacity: 0.3; } }
  .go {
    position: relative; display: grid; gap: 2px; text-align: left; padding: 9px 36px 9px 12px; border-radius: 12px;
    border: 1px solid rgba(92, 196, 234, 0.45); background: rgba(92, 196, 234, 0.08); transition: background 0.15s;
  }
  .go:hover { background: rgba(92, 196, 234, 0.16); }
  .where { font-size: 12px; color: var(--text-2); }
  .where strong { color: var(--link); font-weight: 600; }
  .quote { font-size: 12px; color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .arrow { position: absolute; right: 14px; top: 50%; translate: 0 -50%; color: var(--link); font-size: 16px; }
  @media (max-width: 720px) {
    .journey, .journey.panel-open { top: 70px; left: 10px; right: 10px; translate: none; width: auto; }
  }
</style>
