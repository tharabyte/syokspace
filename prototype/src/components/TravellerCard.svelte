<script lang="ts">
  import { ui, world, toast } from '../lib/ui.svelte';
  import { store } from '../lib/notes.svelte';
  import { SHIPS } from '../engine/ShipModels';
  import type { TravellerInfo } from '../engine/Travellers';
  import Avatar from './Avatar.svelte';

  let { who }: { who: TravellerInfo } = $props();
  const spec = $derived(SHIPS[who.ship]);
  const following = $derived(ui.flight.following?.id === who.id);
  const label = $derived(who.signedIn ? `@${who.handle}` : 'the guest');

  // closes by itself unless you are following this ship
  $effect(() => {
    if (following) return;
    const t = setTimeout(() => { if (ui.traveller?.id === who.id && ui.flight.following?.id !== who.id) ui.traveller = null; }, 12000);
    return () => clearTimeout(t);
  });

  function toggle() {
    const e = world.engine;
    if (!e) return;
    if (following) { e.follow(null); toast(`Broke formation with ${label}.`); return; }
    e.follow(who.id);
    toast(`Following ${label}. Steer or throttle to break away.`);
  }
</script>

<!-- beside the side panel when one is open, never under it -->
<div class="card glass" class:beside={ui.selected !== null || (ui.profileOpen && !!store.me)} role="dialog" aria-label="Traveller">
  <button class="x" onclick={() => (ui.traveller = null)} aria-label="Close">
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
  </button>
  <div class="who">
    {#if who.signedIn}
      <Avatar name={who.name} size={36} />
      <div>
        <strong>{who.name}</strong>
        <span>@{who.handle} · <b class="in">Signed in</b></span>
      </div>
    {:else}
      <span class="ghost" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.2-3.6 3.8-5.4 7-5.4s5.8 1.8 7 5.4"/></svg>
      </span>
      <div>
        <strong>Guest</strong>
        <span>Not signed in · can fly and read, not write</span>
      </div>
    {/if}
  </div>
  <dl>
    <div><dt>Ship</dt><dd>{spec.name} <em>{spec.role}</em></dd></div>
    <div><dt>Heading for</dt><dd>{who.heading}</dd></div>
  </dl>
  <button class="follow" class:on={following} onclick={toggle}>
    {#if following}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6h12v12H6z"/></svg>
      Stop following
    {:else}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg>
      Follow this ship
    {/if}
  </button>
  <p class="sample">Sample traveller. Real people show up here once there is a server.</p>
</div>

<style>
  .card {
    position: fixed; right: 18px; bottom: 18px; z-index: 13; width: 300px; padding: 14px 16px 12px;
    border-radius: 16px; animation: rise 0.2s ease-out;
  }
  .card.beside { right: 430px; }
  .x { position: absolute; top: 10px; right: 10px; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; color: var(--text-3); }
  .x:hover { color: var(--text); background: rgba(255,255,255,0.06); }
  .who { display: flex; align-items: center; gap: 10px; }
  .who div { display: flex; flex-direction: column; line-height: 1.35; }
  .who strong { font-size: 14px; font-weight: 700; }
  .who span { font-size: 11.5px; color: var(--text-3); }
  .in { font-weight: 500; color: var(--gold); }
  .ghost { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; border: 1px dashed rgba(220, 225, 235, 0.35); color: var(--text-3); flex: none; }
  dl { margin: 12px 0 0; display: grid; gap: 6px; }
  dl div { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
  dt { color: var(--text-3); }
  dd { margin: 0; text-align: right; }
  dd em { font-style: normal; color: var(--text-3); margin-left: 4px; }
  .follow {
    margin-top: 12px; width: 100%; height: 36px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    font-size: 12.5px; font-weight: 700; color: #1a1408; background: var(--gold); transition: filter 0.15s;
  }
  .follow:hover { filter: brightness(1.08); }
  .follow.on { background: transparent; color: var(--text); border: 1px solid var(--line-strong); font-weight: 500; }
  .sample { margin: 10px 0 0; padding-top: 9px; border-top: 1px solid var(--line); font-size: 11px; color: var(--text-3); }
  @media (max-width: 720px) { .card, .card.beside { left: 10px; right: 10px; width: auto; bottom: auto; top: 120px; } }
</style>
