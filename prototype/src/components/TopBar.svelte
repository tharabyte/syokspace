<script lang="ts">
  import { Popover } from 'bits-ui';
  import FloatingCard from './FloatingCard.svelte';
  import NotesFeed from './NotesFeed.svelte';
  import { ui, world, flyTo, selectBody, toast, nameOf, openPerson } from '../lib/ui.svelte';
  import { store, canSee, inSky, findPeople, pathOpen } from '../lib/notes.svelte';
  import { stations, canSeeStation } from '../lib/stations.svelte';
  import { buildSearch, type SearchHit } from '../lib/bodies';

  const search = buildSearch(world.universe!);
  let q = $state('');
  let active = $state(0);
  let input: HTMLInputElement;
  // stations you can see, then travellers who share their path, then places; "@" finds travellers only
  const hits: SearchHit[] = $derived.by(() => {
    const raw = q.trim(), s = raw.toLowerCase();
    if (!s) return [];
    void store.me; void stations.list;
    const atOnly = s.startsWith('@');
    const who = s.replace(/^@/, '');
    const people = who.length >= (atOnly ? 1 : 2)
      ? findPeople(who, [], 12).filter((p) => pathOpen(p.id)).slice(0, atOnly ? 8 : 3).map((p) => ({ key: `person:${p.id}`, name: p.name, sub: `@${p.handle} · Traveller` }))
      : [];
    if (atOnly) return people;
    const st = stations.list.filter((x) => canSeeStation(x) && x.name.toLowerCase().includes(s)).map((x) => ({ key: x.key, name: x.name, sub: `Station · near ${nameOf(x.host)}` }));
    return [...st, ...people, ...search(q)].slice(0, 12);
  });

  $effect(() => {
    if (ui.searchOpen) input?.focus();
  });

  function go(h: SearchHit) {
    q = '';
    ui.searchOpen = false;
    input.blur();
    if (h.key.startsWith('person:')) { openPerson(h.key.slice(7)); return; }
    selectBody(h.key);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { active = Math.min(hits.length - 1, active + 1); e.preventDefault(); }
    if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); e.preventDefault(); }
    if (e.key === 'Enter' && hits[active]) go(hits[active]);
    if (e.key === 'Escape') { q = ''; input.blur(); ui.searchOpen = false; }
  }

  /** Somewhere with notes, preferring places that are busy or recently active. */
  function somewhere() {
    const counts = new Map<string, { n: number; recent: number }>();
    for (const n of store.notes) {
      // somewhere in the open sky (station notes stay inside their station)
      if (n.removed || n.private || !canSee(n) || !inSky(n)) continue;
      const c = counts.get(n.star) ?? { n: 0, recent: 0 };
      c.n++;
      c.recent = Math.max(c.recent, n.at);
      counts.set(n.star, c);
    }
    const e = world.engine!;
    const options = [...counts].filter(([s]) => s !== ui.selected && !e.isAt(s));
    const weight = ([, c]: [string, { n: number; recent: number }]) =>
      1 + Math.log2(c.n + 1) + (Date.now() - c.recent < 3 * 86400_000 ? 2 : 0);
    const total = options.reduce((a, o) => a + weight(o), 0);
    let r = Math.random() * total;
    for (const o of options) {
      r -= weight(o);
      if (r <= 0) { selectBody(null); flyTo(o[0]); toast(`Autopilot engaged. Heading to ${nameOf(o[0])}.`); return; }
    }
  }

</script>

<header>
  <div class="left">
    <button class="brand" onclick={() => { selectBody(null); flyTo(`h:${world.universe!.stars.sol}`, false); }} title="Fly home (H)">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" fill="currentColor"/></svg>
      <span>syokspace</span>
    </button>
    <div class="search glass" class:open={q.length > 0}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input
        bind:this={input}
        bind:value={q}
        oninput={() => (active = 0)}
        onkeydown={onKey}
        onblur={() => setTimeout(() => (ui.searchOpen = false), 150)}
        placeholder="Stars, stations, @people"
        spellcheck="false"
        autocomplete="off"
      />
      <kbd>/</kbd>
      {#if hits.length}
        <ul>
          {#each hits as h, i (h.key)}
            <li>
              <button class:active={i === active} onmouseenter={() => (active = i)} onmousedown={(e) => { e.preventDefault(); go(h); }}>
                <span class="n">{h.name}</span>
                {#if h.sub}<span class="s">{h.sub}</span>{/if}
              </button>
            </li>
          {/each}
        </ul>
      {:else if q.trim()}
        <ul><li class="empty">{q.trim().startsWith('@') ? 'No traveller by that name, or they keep their path to themselves.' : 'Nothing by that name. Try "Vega", "Andromeda" or "@" and a name.'}</li></ul>
      {/if}
    </div>
    <Popover.Root bind:open={() => ui.feed !== null, (v) => (ui.feed = v ? (ui.feed ?? 'recent') : null)}>
      <Popover.Trigger>
        {#snippet child({ props })}
          <button {...props} class="btn btn-ghost glass go notes" class:on={ui.feed !== null} data-feed-toggle title="Recent notes, and notes near you">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h13"/></svg>
            Notes
          </button>
        {/snippet}
      </Popover.Trigger>
      <FloatingCard label="Notes" side="bottom" keepOpenFor="[data-feed-toggle]" sideOffset={10}><NotesFeed /></FloatingCard>
    </Popover.Root>
    <button class="btn btn-ghost glass go" onclick={somewhere}>
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" fill="var(--gold)"/></svg>
      Take me somewhere
    </button>
  </div>

</header>

<style>
  header {
    position: fixed; top: 0; left: 0; right: 0; z-index: 20;
    display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
    padding: 18px 20px; pointer-events: none;
  }
  header > * { pointer-events: auto; }
  .left { display: flex; align-items: center; gap: 12px; }
  .brand {
    display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 6px;
    font-family: var(--serif); font-weight: 700; font-size: 18px; letter-spacing: -0.05em; color: #f4f1ea;
  }
  .brand svg { color: var(--gold); }
  .search {
    position: relative; display: flex; align-items: center; gap: 8px;
    height: 38px; width: 280px; padding: 0 10px 0 14px; border-radius: 999px; color: var(--text-3);
    transition: width 0.25s, border-radius 0.15s;
  }
  .search:focus-within { width: 340px; border-color: var(--line-strong); }
  .search input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: var(--text); font-size: 12.5px; }
  .search input::placeholder { color: var(--text-3); }
  kbd {
    font: 500 11px var(--sans); color: var(--text-3); border: 1px solid var(--line-strong);
    border-radius: 6px; padding: 1px 6px;
  }
  .search:focus-within kbd { display: none; }
  ul {
    position: absolute; top: 46px; left: 0; right: 0; margin: 0; padding: 6px; list-style: none;
    background: var(--glass-strong); backdrop-filter: var(--blur); -webkit-backdrop-filter: var(--blur);
    border: 1px solid var(--line); border-radius: var(--radius); animation: rise 0.15s ease-out;
  }
  li button {
    width: 100%; display: flex; justify-content: space-between; align-items: baseline; gap: 12px;
    padding: 8px 10px; border-radius: 8px; text-align: left;
  }
  li button.active { background: rgba(255,255,255,0.07); }
  .n { color: var(--text); font-weight: 500; }
  .s { color: var(--text-3); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .empty { padding: 10px; color: var(--text-3); font-size: 12.5px; }
  .go { gap: 8px; }
  .notes.on { border-color: rgba(243, 201, 122, 0.45); color: var(--text); }
  @media (max-width: 720px) {
    header { padding: 12px; flex-wrap: wrap; }
    .brand span { display: none; }
    .search, .search:focus-within { width: calc(100vw - 210px); min-width: 120px; }
    .go { padding: 0 12px; font-size: 0; gap: 0; }
    .go svg { width: 16px; height: 16px; }
  }
</style>
