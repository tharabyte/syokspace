<script lang="ts">
  import { ui } from '../lib/ui.svelte';
  import { formatDistance } from '../lib/bodies';

  let { c }: { c: NonNullable<typeof ui.crossing> } = $props();
  const home = $derived(c.name === 'Milky Way');
  const title = $derived(c.entering ? (home ? 'Back in the Milky Way' : c.name) : `Leaving ${home ? 'the Milky Way' : c.name}`);
  const sub = $derived(
    c.entering
      ? home ? 'Our home galaxy' : `${formatDistance(c.fromSun)} from home`
      : 'Into the dark between galaxies',
  );
  $effect(() => {
    const id = c.id;
    const t = setTimeout(() => { if (ui.crossing?.id === id) ui.crossing = null; }, 5200);
    return () => clearTimeout(t);
  });
</script>

<div class="flash" class:out={!c.entering}></div>
<div class="card" aria-live="polite">
  <span class="eyebrow">{c.entering ? 'Entering' : 'Crossing the edge'}</span>
  <span class="name">{title}</span>
  <span class="sub">{sub}</span>
</div>

<style>
  .flash {
    position: fixed; inset: 0; z-index: 5; pointer-events: none;
    background: radial-gradient(ellipse at 50% 45%, rgba(255, 236, 200, 0.22), rgba(140, 170, 255, 0.08) 45%, transparent 75%);
    animation: flash 2.4s ease-out forwards;
  }
  .flash.out { background: radial-gradient(ellipse at 50% 45%, rgba(160, 180, 255, 0.16), transparent 70%); }
  @keyframes flash { 0% { opacity: 0; } 18% { opacity: 1; } 100% { opacity: 0; } }
  .card {
    position: fixed; left: 50%; top: 24%; translate: -50% 0; z-index: 12; pointer-events: none;
    display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center;
    animation: card 5.2s ease-in-out forwards;
  }
  .card::before {
    content: ''; position: absolute; inset: -40px -90px; z-index: -1; border-radius: 50%;
    background: radial-gradient(closest-side, rgba(3, 5, 12, 0.72), rgba(3, 5, 12, 0.35) 60%, transparent);
  }
  @keyframes card { 0% { opacity: 0; transform: translateY(6px); } 14%, 70% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(-4px); } }
  .eyebrow { font-size: 11px; letter-spacing: 0.22em; text-transform: uppercase; color: var(--gold); }
  .name { font-family: var(--serif); font-weight: 700; font-size: 34px; letter-spacing: -0.04em; color: #f7f4ec; text-shadow: 0 2px 24px rgba(0, 0, 0, 0.6); }
  .sub { font-size: 13px; color: var(--text-2); text-shadow: 0 1px 12px rgba(0, 0, 0, 0.8); }
  @media (max-width: 720px) { .name { font-size: 26px; } .card { top: 20%; width: calc(100vw - 32px); } }
</style>
