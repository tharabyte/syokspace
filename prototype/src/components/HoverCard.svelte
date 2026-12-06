<script lang="ts">
  import { ui, world, pointer } from '../lib/ui.svelte';
  import { store } from '../lib/notes.svelte';
  import { formatDistance } from '../lib/bodies';

  let { key }: { key: string } = $props();
  const body = $derived(world.engine!.body(key));
  const away = $derived((void ui.flight, world.engine!.distanceTo(key)));
  const count = $derived(store.notes.filter((n) => n.star === key && !n.removed).length);
  let x = $state(pointer.x), y = $state(pointer.y);
</script>

<svelte:window onpointermove={(e) => { x = e.clientX; y = e.clientY; }} />

{#if body}
  <div class="hover glass" style="transform: translate({x + 16}px, {y + 16}px)">
    <strong>{body.name} {#if !body.real}<em>generated</em>{/if}</strong>
    <span>{body.kind === 'galaxy' ? 'Galaxy · ' : body.kind === 'planet' ? (body.real ? 'Planet · ' : 'Generated planet · ') : ''}{formatDistance(away)} away{count ? ` · ${count} ${count === 1 ? 'note' : 'notes'}` : ''}</span>
  </div>
{/if}

<style>
  .hover {
    position: fixed; left: 0; top: 0; z-index: 14; pointer-events: none;
    display: flex; flex-direction: column; padding: 7px 11px; border-radius: 10px; font-size: 12px;
    animation: fade 0.15s;
  }
  strong { font-weight: 700; font-size: 12.5px; }
  em { font-style: normal; font-weight: 400; font-size: 10px; color: #d7b8ff; margin-left: 4px; }
  span { color: var(--text-3); }
</style>
