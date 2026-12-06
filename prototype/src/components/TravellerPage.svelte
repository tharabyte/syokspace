<script lang="ts">
  // A traveller's page: who they are, where they have written, and their path to follow.
  import { Dialog } from 'bits-ui';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { ui, nameOf, openNoteFrom, focusDialog, selectBody } from '../lib/ui.svelte';
  import { stations, canSeeStation } from '../lib/stations.svelte';
  import { store, personById, pathOpen, timeAgo, readableText, lockedLine } from '../lib/notes.svelte';
  import { pathOf, startPath, journey } from '../lib/journey.svelte';
  import Avatar from './Avatar.svelte';

  const who = $derived((void store.notes, ui.person ? personById(ui.person) : undefined));
  const isMe = $derived(!!who && store.me?.id === who.id);
  const open = $derived(!!who && (isMe || pathOpen(who.id)));
  const notes = $derived((void store.notes, void store.reports, who ? pathOf(who.id) : []));
  const places = $derived(new Set(notes.map((n) => n.star)).size);
  const newestFirst = $derived(notes.slice().reverse());
  // stations they belong to: public ones, and private ones you share with them
  const theirStations = $derived((void stations.list, void store.me, who ? stations.list.filter((s) => s.members.includes(who.id) && canSeeStation(s)) : []));
  const following = $derived(journey.now?.who.id === who?.id);

  const openNote = (id: string) => openNoteFrom(id);
</script>

<Dialog.Root bind:open={() => !!who, (v) => { if (!v) ui.person = null; }}>
<Dialog.Portal>
<Dialog.Overlay forceMount>
  {#snippet child({ props, open: o })}
    {#if o}<div {...props} class="scrim" transition:fade={{ duration: 180 }}></div>{/if}
  {/snippet}
</Dialog.Overlay>
<!-- handing over to a note: do not pull focus back, or the note closes as "outside" -->
<Dialog.Content forceMount aria-label="Traveller" onOpenAutoFocus={focusDialog('.page')} onCloseAutoFocus={(e) => { if (ui.openNote) e.preventDefault(); }}>
  {#snippet child({ props, open: o })}
  {#if o && who}
  <div {...props} tabindex="-1" class="page glass" transition:scale={{ start: 0.96, duration: 220, easing: cubicOut }}>
    <header>
      <Avatar name={who.name} size={48} />
      <div class="id">
        <Dialog.Title class="name">{who.name}{#if isMe}<span class="you">you</span>{/if}</Dialog.Title>
        <p class="handle">@{who.handle}{who.place ? ` · ${who.place}` : ''}</p>
      </div>
      <Dialog.Close>
        {#snippet child({ props })}
          <button {...props} class="icon-btn" aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        {/snippet}
      </Dialog.Close>
    </header>

    {#if theirStations.length}
      <div class="stations">
        <span class="lbl">Stations</span>
        {#each theirStations as s (s.id)}
          <button class="schip" style="--c: hsl({s.look.hue} 75% 66%)" onclick={() => { ui.person = null; selectBody(s.key); }}><i></i>{s.name}</button>
        {/each}
      </div>
    {/if}

    {#if open}
      <div class="lead">
        <p class="sum">{notes.length} {notes.length === 1 ? 'note' : 'notes'} across {places} {places === 1 ? 'place' : 'places'}{isMe && !store.sharePath ? ' · your path is private' : ''}</p>
        {#if notes.length > 1 && !following}
          <button class="btn btn-primary follow" onclick={() => startPath(who)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 17c5-1 4-9 10-10" stroke-dasharray="2 3"/></svg>
            {isMe ? 'Fly your path' : 'Follow their path'}
          </button>
        {/if}
      </div>
      <ol class="list">
        {#each newestFirst as n (n.id)}
          <li>
            <button class="row" onclick={() => openNote(n.id)}>
              <span class="top"><strong>{nameOf(n.star)}</strong> · {timeAgo(n.at)}</span>
              {#if readableText(n) === null}
                <span class="txt sealed">{lockedLine(n)}</span>
              {:else}
                <span class="txt">{n.text}</span>
              {/if}
            </button>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="closed">@{who.handle} keeps their path to themselves. Their notes are still there to find, one place at a time.</p>
    {/if}
  </div>
  {/if}
  {/snippet}
</Dialog.Content>
</Dialog.Portal>
</Dialog.Root>

<style>
  .stations { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 0 22px 12px; }
  .stations .lbl { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); margin-right: 4px; }
  .schip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12px; color: var(--text-2); border: 1px solid var(--line-strong); }
  .schip:hover { color: var(--text); background: rgba(255, 255, 255, 0.05); }
  .schip i { width: 7px; height: 7px; border-radius: 2px; rotate: 45deg; background: var(--c); box-shadow: 0 0 6px var(--c); }
  .scrim { position: fixed; inset: 0; z-index: 30; background: rgba(3, 5, 12, 0.35); }
  .page {
    position: fixed; z-index: 31; left: 24px; top: 50%; translate: 0 -50%;
    width: min(400px, calc(100vw - 28px)); max-height: min(720px, calc(100dvh - 120px));
    display: flex; flex-direction: column; border-radius: 20px; background: var(--glass-strong);
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6); outline: none; overflow: hidden;
  }
  header { display: flex; align-items: center; gap: 14px; padding: 20px 14px 16px 22px; }
  .id { flex: 1; min-width: 0; }
  .page :global(.name) { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.02em; display: flex; align-items: center; gap: 8px; }
  .you { display: inline-block; padding: 2px 8px; font-size: 10.5px; font-weight: 600; line-height: 14px; letter-spacing: 0.02em; color: var(--ice); border: 1px solid rgba(143, 227, 255, 0.3); border-radius: 999px; }
  .handle { margin: 6px 0 0; font-size: 12px; color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lead { display: grid; gap: 12px; padding: 0 22px 16px; border-bottom: 1px solid var(--line); }
  .sum { margin: 0; font-size: 12.5px; color: var(--text-2); }
  .follow { height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
  .list { list-style: none; margin: 0; padding: 6px 12px 14px; overflow-y: auto; overscroll-behavior: contain; }
  .row { display: grid; gap: 4px; width: 100%; text-align: left; padding: 10px; border-radius: 12px; transition: background 0.15s; }
  .row:hover { background: rgba(255, 255, 255, 0.045); }
  .top { font-size: 11px; color: var(--text-3); }
  .top strong { color: var(--text-2); font-weight: 600; }
  .txt { font-size: 13px; line-height: 1.5; color: #f1f2f7; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .txt.sealed { color: var(--text-3); font-size: 12px; }
  .closed { margin: 0; padding: 4px 22px 24px; font-size: 13px; line-height: 1.6; color: var(--text-3); }
  @media (max-width: 560px) {
    .page { left: 0; top: auto; bottom: 0; translate: none; width: 100vw; max-height: 85dvh; border-radius: 20px 20px 0 0; }
  }
</style>
