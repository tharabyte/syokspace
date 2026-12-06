<script lang="ts">
  import { ui, world, flyTo, selectBody, goToNote, nameOf } from '../lib/ui.svelte';
  import { store, timeAgo, tonightsNote, watchedPlaces, unwatch, readableText, lockedLine } from '../lib/notes.svelte';
  import { recentNotes, nearbySummary, NEAR_LY } from '../lib/feed';
  import { formatDistance } from '../lib/bodies';
  import Avatar from './Avatar.svelte';
  import { Popover, Tabs } from 'bits-ui';

  const recent = $derived((void store.notes, recentNotes()));
  const tonight = $derived((void store.notes, tonightsNote()));
  const watched = $derived((void store.notes, void store.watching, watchedPlaces()));
  const near = $derived((void store.notes, void ui.flight, nearbySummary()));
  const shown = $derived(near.within.length ? near.within : near.all.slice(0, 12));

  function distOf(key: string) {
    const e = world.engine!;
    const b = e.body(key);
    return b ? formatDistance(b.pos.distanceTo(e.ship.pos)) : '';
  }

  function openNote(id: string, star: string) {
    ui.feed = null;
    if (world.engine?.isAt(star)) { ui.focusNote = id; selectBody(star); return; }
    goToNote(id, star);
  }

  function openPlace(key: string) {
    ui.feed = null;
    if (world.engine?.isAt(key)) { selectBody(key); return; }
    selectBody(null);
    flyTo(key);
  }

</script>

<Tabs.Root value={ui.feed ?? 'recent'} onValueChange={(v) => (ui.feed = v as 'recent' | 'nearby' | 'watching')} class="notes-feed glass">
  <header>
    <Tabs.List class="tabs">
      <Tabs.Trigger value="recent">Recent</Tabs.Trigger>
      <Tabs.Trigger value="nearby">Nearby</Tabs.Trigger>
      <Tabs.Trigger value="watching">Watching{#if watched.some((w) => w.fresh.length)}<i class="newdot" aria-label="new notes"></i>{/if}</Tabs.Trigger>
    </Tabs.List>
    <Popover.Close>
      {#snippet child({ props })}
        <button {...props} class="icon-btn x" aria-label="Close">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      {/snippet}
    </Popover.Close>
  </header>

  <div class="list">
    {#if ui.feed === 'watching'}
      {#each watched as w (w.key)}
        <div class="watched">
          <button class="place" onclick={() => openPlace(w.key)}>
            <span class="glow" class:fresh={w.fresh.length}></span>
            <span class="name">{nameOf(w.key)}</span>
            {#if w.fresh.length}<span class="count new">{w.fresh.length} new</span>{:else}<span class="quiet">{w.total} {w.total === 1 ? 'note' : 'notes'}</span>{/if}
            <span class="dist">{distOf(w.key)}</span>
          </button>
          <button class="unwatch" onclick={() => unwatch(w.key)} aria-label="Stop watching {nameOf(w.key)}" title="Stop watching">×</button>
        </div>
      {:else}
        <p class="empty">You are not watching any places yet. Open a star or a galaxy and press the eye at the top to watch it: new notes there will be waiting when you come back.</p>
      {/each}
    {:else if ui.feed !== 'nearby'}
      {#if tonight}
        <button class="note tonight" onclick={() => openNote(tonight.id, tonight.star)}>
          <span class="body">
            <span class="meta tag">✦ Tonight's note</span>
            <span class="text">{tonight.text}</span>
            <span class="where">@{tonight.author.handle} on <strong>{nameOf(tonight.star)}</strong> · {distOf(tonight.star)}</span>
          </span>
        </button>
      {/if}
      {#each recent as n (n.id)}
        <button class="note" onclick={() => openNote(n.id, n.star)}>
          <Avatar name={n.author.name} size={24} />
          <span class="body">
            <span class="meta">@{n.author.handle} · {timeAgo(n.at)}{n.parent ? ' · reply' : ''}</span>
            {#if readableText(n) === null}
              <span class="text sealed">{lockedLine(n)}</span>
            {:else}
              <span class="text">{n.text}</span>
            {/if}
            <span class="where">on <strong>{nameOf(n.star)}</strong> · {distOf(n.star)}</span>
          </span>
        </button>
      {:else}
        <p class="empty">No notes yet.</p>
      {/each}
    {:else}
      <p class="sum">
        {#if near.count}
          <strong>{near.count} {near.count === 1 ? 'note' : 'notes'}</strong> within {NEAR_LY} light years of you.
        {:else if near.nearest}
          No notes within {NEAR_LY} light years. These are the closest.
        {:else}
          No notes anywhere yet.
        {/if}
      </p>
      {#each shown as p (p.key)}
        <button class="place" onclick={() => openPlace(p.key)}>
          <span class="glow"></span>
          <span class="name">{p.name}</span>
          <span class="count">{p.count}</span>
          <span class="dist">{formatDistance(p.dist)}</span>
        </button>
      {/each}
    {/if}
  </div>
</Tabs.Root>

<style>
  :global(.notes-feed) {
    width: 340px; max-width: calc(100vw - 24px); box-sizing: border-box; height: min(540px, calc(100vh - 170px));
    border-radius: 18px; display: flex; flex-direction: column; overflow: hidden;
  }
  header { display: flex; align-items: center; justify-content: space-between; padding: 10px 10px 8px 12px; border-bottom: 1px solid var(--line); }
  /* Bits UI renders the tab list and triggers, so these are reached through the panel */
  :global(.notes-feed .tabs) { display: flex; gap: 4px; }
  :global(.notes-feed .tabs button) { padding: 6px 12px; border-radius: 999px; font-size: 12.5px; color: var(--text-3); }
  :global(.notes-feed .tabs button:hover) { color: var(--text-2); }
  :global(.notes-feed .tabs button[data-state='active']) { background: rgba(255, 255, 255, 0.08); color: var(--text); }
  .x { color: var(--text-3); }
  .list { overflow-y: auto; padding: 6px; scrollbar-width: thin; }
  .note { width: 100%; display: flex; gap: 10px; align-items: flex-start; text-align: left; padding: 10px; border-radius: 12px; }
  .note:hover, .place:hover { background: rgba(255, 255, 255, 0.05); }
  .body { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .meta { font-size: 11px; color: var(--text-3); }
  .text { font-size: 12.5px; line-height: 1.5; color: var(--text); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .where { font-size: 11px; color: var(--text-3); }
  .where strong { color: var(--gold); font-weight: 550; }
  .sum { margin: 4px 8px 8px; font-size: 12.5px; color: var(--text-2); }
  .sum strong { color: var(--gold); }
  .place { width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 10px; text-align: left; font-size: 13px; }
  .glow { width: 8px; height: 8px; border-radius: 50%; background: var(--gold); box-shadow: 0 0 10px 2px rgba(243, 201, 122, 0.45); flex: none; }
  .name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .count { font-size: 11px; color: var(--gold); border: 1px solid rgba(243, 201, 122, 0.35); border-radius: 999px; padding: 0 7px; }
  .dist { font-size: 11.5px; color: var(--text-3); min-width: 74px; text-align: right; }
  .tonight { background: rgba(243, 201, 122, 0.06); border: 1px solid rgba(243, 201, 122, 0.18); margin-bottom: 4px; }
  .tonight .tag { color: var(--gold); letter-spacing: 0.04em; }
  .text.sealed { color: var(--text-3); font-style: italic; }
  .watched { display: flex; align-items: center; }
  .watched .place { flex: 1; min-width: 0; }
  .glow.fresh { background: #fff; box-shadow: 0 0 12px 3px rgba(255, 255, 255, 0.55); }
  .count.new { color: #fff; border-color: rgba(255, 255, 255, 0.45); }
  .quiet { font-size: 11px; color: var(--text-3); }
  .unwatch { color: var(--text-3); font-size: 16px; padding: 4px 8px; border-radius: 8px; }
  .unwatch:hover { color: var(--text); background: rgba(255,255,255,0.05); }
  .newdot { display: inline-block; width: 6px; height: 6px; margin-left: 6px; border-radius: 50%; background: #fff; vertical-align: middle; }
  .empty { margin: 12px; color: var(--text-3); font-size: 12.5px; }
  @media (max-width: 720px) { .feed { top: auto; bottom: 8px; left: 8px; right: 8px; width: auto; max-height: 70vh; } }
</style>
