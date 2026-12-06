<script lang="ts">
  // A note opened on its own, over the sky: read it, light it, reply, and fold its thread.
  import { untrack } from 'svelte';
  import { Dialog } from 'bits-ui';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { sparkle } from '../lib/audio.svelte';
  import { ui, toast, nameOf, placeFor, selectBody, flyTo, world, focusDialog } from '../lib/ui.svelte';
  import { unreadReplies, unreadTags, store, noteById, repliesTo, post, isSealed, MAX_CHARS, type Note, markSeen, canReadLetter, canWriteAt } from '../lib/notes.svelte';
  import { isStationKey, stations } from '../lib/stations.svelte';
  import NoteCard from './NoteCard.svelte';
  import TagPicker from './TagPicker.svelte';

  // replies are one level deep, so the pop-up always shows the note itself with all its replies;
  // opening a reply opens its note, with that reply marked
  const opened = $derived((void store.notes, ui.openNote ? noteById(ui.openNote) : undefined));
  const note = $derived.by(() => {
    let n = opened;
    while (n?.parent) n = noteById(n.parent) ?? undefined;
    return n;
  });
  const replies = $derived.by(() => {
    void store.notes;
    if (!note) return [];
    const out: Note[] = [];
    const walk = (id: string) => { for (const r of repliesTo(id)) { out.push(r); walk(r.id); } };
    walk(note.id);
    return out.sort((a, b) => a.at - b.at);
  });
  // reading a note and its replies counts as seeing any that were waiting for you
  $effect(() => {
    if (!note) return;
    const ids = new Set([note.id, ...replies.map((r) => r.id)]);
    const waiting = untrack(() => [...unreadReplies(), ...unreadTags()]).filter((n) => ids.has(n.id)).map((n) => n.id);
    if (waiting.length) untrack(() => markSeen(waiting));
  });

  let shut = $state(false);

  // ----- reply -----
  let text = $state('');
  let error = $state('');
  let box: HTMLTextAreaElement | undefined = $state();
  // a fresh start for each note opened
  $effect.pre(() => {
    void ui.openNote;
    untrack(() => { text = ''; error = ''; shut = false; });
  });

  function startReply() {
    if (!store.me) { ui.signInOpen = true; return; }
    box?.focus();
  }

  function send() {
    error = '';
    if (!store.me) { ui.signInOpen = true; return; }
    if (!note) return;
    // a reply has no place of its own: it lives with its note
    const r = post(note.star, text, note.id, note.place ?? placeFor(note.star));
    if (!r.ok) { error = r.reason; return; }
    sparkle();
    shut = false;
    text = '';
    toast('Reply left.');
  }

  function onKeys(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send();
  }

  function fly(star: string) {
    ui.openNote = null;
    selectBody(null);
    flyTo(star);
  }

  // private letters take no replies; any letter only once you can read it
  // at a station only members answer; visitors read and leave a light
  const canReply = $derived(!!note && !note.removed && !isSealed(note) && !note.private && (void store.openedLetters, canReadLetter(note))
    && (!isStationKey(note.star) || (void stations.list, void store.me, canWriteAt(note.star))));
</script>

<Dialog.Root bind:open={() => !!note, (v) => { if (!v) ui.openNote = null; }}>
<Dialog.Portal>
<Dialog.Overlay forceMount>
  {#snippet child({ props, open })}
    {#if open}<div {...props} class="scrim" transition:fade={{ duration: 180 }}></div>{/if}
  {/snippet}
</Dialog.Overlay>
<Dialog.Content forceMount aria-label="Note" onOpenAutoFocus={focusDialog('.pop')} onCloseAutoFocus={(e) => { if (ui.person) e.preventDefault(); }}>
  {#snippet child({ props, open })}
  {#if open && note}
  <div {...props} tabindex="-1" class="pop glass" transition:scale={{ start: 0.96, duration: 220, easing: cubicOut }}>
    <header>
      <Dialog.Title class="where">A note on <strong>{nameOf(note.star)}</strong></Dialog.Title>
      {#if !(void ui.flight, world.engine?.isAt(note.star))}
        <button class="btn btn-ghost btn-sm flyto" onclick={() => fly(note.star)}>Fly there</button>
      {/if}
      <Dialog.Close>
        {#snippet child({ props })}
          <button {...props} class="icon-btn" aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        {/snippet}
      </Dialog.Close>
    </header>

    <div class="body">
      <NoteCard {note} onReply={canReply ? startReply : undefined} />
      {#if replies.length}
        <button class="fold" class:shut onclick={() => (shut = !shut)} aria-expanded={!shut}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          {shut ? `Show ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}` : 'Hide replies'}
        </button>
        {#if !shut}
          <div class="kids">
            {#each replies as r (r.id)}
              <div class="kid" class:marked={r.id === opened?.id && opened?.id !== note.id}>
                <NoteCard note={r} reply />
              </div>
            {/each}
          </div>
        {/if}
      {/if}
    </div>

    {#if canReply}
      <footer>
        {#if !store.me}
          <button class="btn btn-primary wide" onclick={() => (ui.signInOpen = true)}>Sign in to reply</button>
        {:else}
          <div class="field" class:over={text.length > MAX_CHARS}>
            <textarea bind:this={box} bind:value={text} onkeydown={onKeys} rows="2"
              placeholder={`Reply to @${note.author.handle}…`}></textarea>
            <TagPicker {box} bind:text prefer={[note.author, ...replies.map((r) => r.author)]} />
            <div class="row">
              <span class="left" class:warn={MAX_CHARS - text.length < 20}>{MAX_CHARS - text.length} chars left</span>
              <span class="grow"></span>
              <button class="btn btn-primary btn-sm" onclick={send} disabled={!text.trim() || text.length > MAX_CHARS}>Reply</button>
            </div>
          </div>
          {#if error}<p class="err">{error}</p>{/if}
        {/if}
      </footer>
    {/if}
  </div>
  {/if}
  {/snippet}
</Dialog.Content>
</Dialog.Portal>
</Dialog.Root>

<style>
  .scrim { position: fixed; inset: 0; z-index: 30; background: rgba(3, 5, 12, 0.5); backdrop-filter: blur(2px); }
  .pop {
    position: fixed; z-index: 31; left: 50%; top: 50%; translate: -50% -50%;
    width: min(540px, calc(100vw - 28px)); max-height: min(760px, calc(100dvh - 40px));
    display: flex; flex-direction: column; border-radius: 20px; background: var(--glass-strong);
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6); outline: none; overflow: hidden;
  }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 14px 10px 22px; border-bottom: 1px solid var(--line); }
  .flyto { margin-left: auto; }
  .pop :global(.where) { margin: 0; font-size: 12.5px; font-weight: 500; color: var(--text-3); }
  .pop :global(.where strong) { color: var(--text); font-weight: 650; }
  .body { overflow-y: auto; padding: 6px 22px 16px; overscroll-behavior: contain; }
  .kids { display: grid; gap: 2px; padding-bottom: 6px; }
  /* the reply you opened: the card itself is tinted, nothing around it */
  .kid.marked :global(article.reply) { background: rgba(92, 196, 234, 0.1); }
  .fold {
    display: inline-flex; align-items: center; gap: 6px; margin: 2px 0 4px 10px; padding: 4px 9px; border-radius: 8px;
    font-size: 12px; font-weight: 550; color: var(--link); transition: background 0.15s;
  }
  .fold:hover { background: rgba(92, 196, 234, 0.1); }
  .fold svg { transition: rotate 0.2s; rotate: 180deg; }
  .fold.shut svg { rotate: 0deg; }
  footer { padding: 12px 16px 16px; border-top: 1px solid var(--line); display: grid; gap: 8px; }
  .wide { width: 100%; }
  .field { position: relative; border: 1px solid var(--line-strong); border-radius: 14px; background: rgba(255, 255, 255, 0.03); padding: 10px 12px 8px; }
  .field:focus-within { border-color: rgba(143, 227, 255, 0.45); }
  .field.over { border-color: var(--danger); }
  textarea { width: 100%; resize: none; background: none; border: 0; outline: none; color: var(--text); font: 13.5px/1.55 var(--sans); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .left { font-size: 11px; color: var(--text-3); }
  .grow { flex: 1; }
  .row { gap: 8px; }
  .left.warn { color: var(--gold); }
  .err { margin: 0; font-size: 12px; color: var(--danger); }
  @media (max-width: 560px) {
    .pop { top: auto; bottom: 0; translate: -50% 0; width: 100vw; max-height: 88dvh; border-radius: 20px 20px 0 0; }
    .body { padding: 6px 16px 14px; }
  }
</style>
