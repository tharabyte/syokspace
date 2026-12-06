<script lang="ts">
  import { store, isMine, remove, report, undoReport, timeAgo, linksFrom, linksTo, link, unlink, type Note, isSealed, formatDate, span, readersOf, lightsOn, hasLit, toggleLight, repliesTo, tagsMe, removeMyTag, letterForMe, canReadLetter, openLetter, personById, inSky, canWriteAt, photoOf, canEdit, editNote, editStamp, MAX_CHARS } from '../lib/notes.svelte';
  import { isStationKey, stations, stationOf, canPin, pin, unpin, hideNote } from '../lib/stations.svelte';
  import { ui, goToNote, nameOf, toast, share, shareLink, openPerson, world, selectBody, flyTo, hiddenStation } from '../lib/ui.svelte';
  import { sparkle, tick } from '../lib/audio.svelte';
  import Avatar from './Avatar.svelte';
  import NoteText from './NoteText.svelte';
  import { journey, currentStop } from '../lib/journey.svelte';
  import { pop } from '../lib/motion';
  import { DropdownMenu } from 'bits-ui';
  import { fly } from 'svelte/transition';

  // compact: a short card for the place panel; opening it shows the full note in a pop-up
  let { note, onReply, reply = false, compact = false, children }: { note: Note; onReply?: (n: Note) => void; reply?: boolean; compact?: boolean; children?: import('svelte').Snippet } = $props();
  const reported = $derived(store.reports.includes(note.id));
  const sealed = $derived(isSealed(note));
  const opened = $derived(!!note.opensAt && !sealed);
  const readers = $derived((void store.notes, readersOf(note)));
  const lit = $derived((void store.lit, hasLit(note.id)));
  const lights = $derived((void store.lit, lightsOn(note)));
  const othersLights = $derived(lights - (lit ? 1 : 0));

  function light() {
    if (!store.me) { ui.signInOpen = true; return; }
    const on = toggleLight(note.id);
    if (on) { tick(); toast(`You left a light for @${note.author.handle}. They will see that someone was here.`); }
  }
  const mine = $derived(isMine(note));
  // changing your own words, in place
  const editable = $derived((void store.notes, void stations.list, canEdit(note)));
  let editing = $state(false);
  let draft = $state('');
  function startEdit() { draft = note.text; editing = true; }
  function saveEdit() {
    const r = editNote(note.id, draft);
    if (!r.ok) { toast(r.reason); return; }
    editing = false;
  }
  const what = $derived(note.to ? 'letter' : note.parent ? 'reply' : 'note');
  const outs = $derived((void store.notes, linksFrom(note)));
  const ins = $derived((void store.notes, linksTo(note.id)));
  const onTrail = $derived(outs.length + ins.length > 0);
  const stop = $derived(!!journey.now && !journey.now.flying && (void journey.now.index, currentStop()?.id === note.id));
  // for the short card: how many answered it
  // a photo on a station note
  const pic = $derived((void store.photos, photoOf(note.id)));
  const replyCount = $derived(compact && !reply ? (void store.notes, repliesTo(note.id).length) : 0);
  const taggedMe = $derived((void store.untagged, void store.me, tagsMe(note)));
  // letters: left here for one traveller, who opens them here
  const letter = $derived(!!note.to);
  const forMe = $derived((void store.me, letterForMe(note)));
  const readable = $derived((void store.openedLetters, canReadLetter(note)));
  // linking starts from someone else's note: you choose which of your notes belongs with it.
  // Only notes link, never replies, and only ones you can read.
  const atStation = $derived(isStationKey(note.star));
  // at a station only its members link, and only among its own notes
  const canLink = $derived(!mine && !note.parent && !note.removed && !note.private && readable && !sealed
    && (!atStation || (void stations.list, void store.me, canWriteAt(note.star))));
  /** your notes that could join this one: not already linked either way */
  const linkable = $derived.by(() => {
    void store.notes;
    if (!canLink || !store.me) return [];
    const meId = store.me.id;
    return store.notes
      .filter((n) => n.author.id === meId && !n.parent && !n.removed && !n.to && !n.private)
      .filter((n) => (atStation ? n.star === note.star : inSky(n)))
      .filter((n) => !n.links?.includes(note.id) && !note.links?.includes(n.id))
      .sort((a, b) => b.at - a.at);
  });
  const recipient = $derived(note.to ? personById(note.to) : undefined);
  // a letter at a station you can no longer go to opens wherever you are
  const atPlace = $derived((void ui.flight, void stations.list, !!world.engine?.isAt(note.star) || (atStation && hiddenStation(note.star))));
  function openIt() {
    openLetter(note.id);
    sparkle();
    toast(`You opened a letter from @${note.author.handle}.`);
  }
  function flyThere() {
    const star = note.star;
    ui.openNote = null;
    selectBody(null);
    flyTo(star);
  }
  const canLight = $derived(readable && !note.private && !mine && !note.parent);

  function askDelete() {
    const replies = store.notes.some((n) => n.parent === note.id);
    ui.confirm = {
      title: 'Delete this note?',
      body: replies
        ? 'It has replies, so a small "removed by its author" mark stays in its place to keep the conversation readable. This cannot be undone.'
        : 'It will be gone from this place for everyone, along with any links to it. This cannot be undone.',
      quote: note.text,
      action: 'Delete note',
      cancel: 'Keep it',
      danger: true,
      run: () => { remove(note.id); toast('Note deleted.'); },
    };
  }

  // a station board: its founder (and members they allow) pin; the founder can take a note down
  const boardStation = $derived(atStation ? (void stations.list, stationOf(note.star)) : undefined);
  function askHide() {
    ui.confirm = {
      title: 'Remove this note from the board?',
      body: `Nobody will see it on ${boardStation?.name ?? 'the board'} any more. @${note.author.handle} is not told.`,
      action: 'Remove',
      danger: true,
      run: () => { if (boardStation) hideNote(boardStation, note.id); toast('Removed from the board.'); },
    };
  }
  function askReport() {
    ui.confirm = {
      title: 'Report this note?',
      body: `It will be hidden for you straight away and sent for review. Report notes that are abusive, hateful, spam, or share someone's private details. @${note.author.handle} is not told who reported it.`,
      quote: note.text,
      action: 'Report',
      danger: true,
      run: () => { report(note.id); toast('Reported. Thank you for keeping the sky kind.'); },
    };
  }

  function askUnlink(l: Note) {
    ui.confirm = {
      title: 'Remove this link?',
      body: `Your note will no longer be joined to @${l.author.handle}'s note on ${nameOf(l.star)}, and the line between them goes away. You can link them again later.`,
      action: 'Remove link',
      run: () => { unlink(note.id, l.id); toast('Link removed.'); },
    };
  }

  /** Join one of your notes to this one. */
  function linkMine(mineNote: Note) {
    const r = link(mineNote.id, note.id);
    if (!r.ok) { toast(r.reason); return; }
    tick();
    toast(mineNote.star === note.star ? 'Linked. Your note and this one now point to each other.' : `Linked. A line now joins your note on ${nameOf(mineNote.star)} to this one.`);
  }

  /** A link from one of your notes into this one can be taken back from here too. */
  function askUnlinkIn(l: Note) {
    ui.confirm = {
      title: 'Remove this link?',
      body: `Your note on ${nameOf(l.star)} will no longer be joined to this one, and the line between them goes away.`,
      action: 'Remove link',
      run: () => { unlink(l.id, note.id); toast('Link removed.'); },
    };
  }
</script>

{#snippet linkIcon()}
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
{/snippet}

{#snippet letterLabel()}
  <span class="lettertag" class:me={forMe}>
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
    {forMe ? 'A letter for you' : `To @${recipient?.handle ?? 'someone'}`}{note.private ? ' · private' : ''}
  </span>
{/snippet}

<article class:reply class:mine class:stop class:compact class:focus={ui.focusNote === note.id} data-note={note.id}>
  {#if compact && !note.removed && !reported}
    <button class="open" onclick={() => (ui.openNote = note.id)} aria-label="Open the note by @{note.author.handle}">
      <span class="chead">
        <Avatar name={note.author.name} size={reply ? 22 : 26} />
        <span class="who">
          <span class="name">{note.author.name}</span>
          <span class="meta">@{note.author.handle}{note.author.place ? ` · ${note.author.place}` : ''} · {timeAgo(note.at)}{#if note.edited}{' · '}<span title="Edited {editStamp(note.edited)}">edited</span>{/if}</span>
        </span>
      </span>
      {#if letter}{@render letterLabel()}{/if}
      {#if letter && !readable}
        <span class="sealed small envelope">
          {#if sealed}Opens on {formatDate(note.opensAt!)}{:else if forMe}Waiting for you to open it{/if}
        </span>
      {:else if sealed && !mine}
        <span class="sealed small">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
          Sealed until {formatDate(note.opensAt!)}
        </span>
      {:else}
        <span class="text clamp" class:dim={sealed}><NoteText {note} live={false} /></span>
        {#if pic && !(sealed && !mine)}<img class="photo thumb" src={pic} alt="Shared by @{note.author.handle}" loading="lazy" />{/if}
      {/if}
      {#if !sealed && (replyCount || onTrail || lit)}
        <span class="hints">
          {#if replyCount}<span class="hint"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>{replyCount} {replyCount === 1 ? 'reply' : 'replies'}</span>{/if}
          {#if onTrail}<span class="hint trail"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>{outs.length + ins.length} {outs.length + ins.length === 1 ? 'link' : 'links'}</span>{/if}
          {#if lit}<span class="hint lit">✦ You left a light</span>{/if}
        </span>
      {/if}
      <!-- context (such as "A reply to…") belongs to the card, inside it -->
      {@render children?.()}
    </button>
  {:else if note.removed}
    <p class="muted" in:pop>This note was removed by its author.</p>
  {:else if reported}
    <p class="muted" in:pop>You reported this note. It stays hidden while it is reviewed. <button class="link" onclick={() => undoReport(note.id)}>Undo</button></p>
  {:else}
    <header>
      <!-- the author opens their page -->
      <button class="author" onclick={() => openPerson(note.author.id)} title="See @{note.author.handle}'s notes">
        <Avatar name={note.author.name} size={reply ? 24 : 28} />
        <span class="who">
          <span class="name">{note.author.name}</span>
          <span class="meta">@{note.author.handle}{note.author.place ? ` · ${note.author.place}` : ''} · {timeAgo(note.at)}{note.edited ? ` · Edited ${editStamp(note.edited)}` : ''}</span>
        </span>
      </button>
    </header>
    {@render children?.()}
    {#if letter}{@render letterLabel()}{/if}
    {#if letter && !readable}
      <div class="sealed envelope big">
        {#if sealed}
          <span>{forMe ? 'A letter for you' : `A letter to @${recipient?.handle ?? 'someone'}`}. It opens on {formatDate(note.opensAt!)}.</span>
        {:else if atPlace}
          <span>A letter for you, left here by @{note.author.handle}.</span>
          <button class="btn btn-primary btn-sm" onclick={openIt}>Open the letter</button>
        {:else}
          <span>A letter for you is waiting on {nameOf(note.star)}. Fly there to open it.</span>
          <button class="btn btn-ghost btn-sm" onclick={flyThere}>Fly there</button>
        {/if}
      </div>
    {:else if sealed && !mine}
      <p class="sealed">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
        A sealed note. It opens on {formatDate(note.opensAt!)}.
      </p>
    {:else}
      {#if sealed}
        <p class="tag seal">Sealed until {formatDate(note.opensAt!)} · only you can read it</p>
      {:else if opened}
        <p class="tag open">Opened {timeAgo(note.opensAt!)} ago · sealed for {span(note.opensAt! - note.at)}</p>
      {/if}
      {#if editing}
        <div class="editor">
          <!-- svelte-ignore a11y_autofocus -->
          <textarea bind:value={draft} maxlength={MAX_CHARS} rows="3" aria-label="Your {what}" autofocus
            onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); editing = false; } if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveEdit(); }}></textarea>
          <div class="erow">
            <span class="count" class:near={draft.length > MAX_CHARS - 20}>{MAX_CHARS - draft.length} chars left</span>
            <button class="btn btn-ghost btn-sm" onclick={() => (editing = false)}>Cancel</button>
            <button class="btn btn-primary btn-sm" onclick={saveEdit} disabled={!draft.trim()}>Save</button>
          </div>
        </div>
      {:else}
        <p class="text" class:dim={sealed}><NoteText {note} /></p>
      {/if}
      {#if pic && !(sealed && !mine)}<img class="photo full" src={pic} alt="Shared by @{note.author.handle}" />{/if}
    {/if}
    {#if outs.length || ins.length}
      <!-- where this note's links go -->
      <div class="trailbox">
        {#each outs as l (l.id)}
          <span class="lk" transition:pop>
            <button onclick={() => goToNote(l.id, l.star)} title="Go to that note">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
              <span class="lt">Linked to @{l.author.handle} on <strong>{nameOf(l.star)}</strong></span>
            </button>
            {#if mine}<button class="un" onclick={() => askUnlink(l)} aria-label="Remove this link" title="Remove this link">×</button>{/if}
          </span>
        {/each}
        {#each ins as l (l.id)}
          <span class="lk" transition:pop>
            <button onclick={() => goToNote(l.id, l.star)} title="Go to that note">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
              <span class="lt">Linked from {isMine(l) ? 'your note' : `@${l.author.handle}`} on <strong>{nameOf(l.star)}</strong></span>
            </button>
            {#if isMine(l)}<button class="un" onclick={() => askUnlinkIn(l)} aria-label="Remove this link" title="Remove this link">×</button>{/if}
          </span>
        {/each}
      </div>
    {/if}

    {#if !reply && !sealed && readable && (readers || othersLights || canLight)}
      <!-- quiet signs that people were here, one per line; the light is yours to leave -->
      <div class="seen">
        {#if readers}
          <p class="si" title="Travellers who passed through and read this">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
            Read by {readers} {readers === 1 ? 'traveller' : 'travellers'}
          </p>
        {/if}
        {#if canLight}
          <button class="si light" class:on={lit} onclick={light} aria-pressed={lit}
            title={lit ? 'You left a light here. Click to take it back.' : 'A wordless “I read this, I’m with you”'}>
            <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" fill={lit ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.8"/></svg>
            {lit ? 'You left a light' : 'Leave a light'}{#if othersLights}<span class="also">{lit ? ' · others did too' : ' · others already have'}</span>{/if}
          </button>
        {:else if othersLights}
          <p class="si lights">
            <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" fill="currentColor"/></svg>
            {mine ? `${othersLights} ${othersLights === 1 ? 'person' : 'people'} left a light` : 'Others left a light'}
          </p>
        {/if}
      </div>
    {/if}

    <footer>
      {#if onReply}
        <button class="act" onclick={() => onReply(note)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>
          Reply
        </button>
      {/if}
      {#if canLink && !store.me}
        <button class="act" onclick={() => (ui.signInOpen = true)} title="Link one of your notes to this one: these belong together">
          {@render linkIcon()}
          Link
        </button>
      {:else if canLink}
        <!-- link one of your notes to this one -->
        <DropdownMenu.Root>
          <DropdownMenu.Trigger class="act" title="Link one of your notes to this one: these belong together">
            {@render linkIcon()}
            Link
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content forceMount side="top" align="start" sideOffset={6}>
              {#snippet child({ wrapperProps, props, open })}
                {#if open}
                  <div {...wrapperProps} style:z-index="40">
                    <div {...props} class="menu glass linkmenu" transition:fly={{ y: 6, duration: 160 }}>
                      <p class="lmh">Link one of your notes to this one</p>
                      {#each linkable as m (m.id)}
                        <DropdownMenu.Item class="mi lmi" onSelect={() => linkMine(m)}>
                          <span class="lmt">{m.text}</span>
                          <span class="lmw">{nameOf(m.star)} · {timeAgo(m.at)}</span>
                        </DropdownMenu.Item>
                      {:else}
                        <p class="lme">{store.notes.some((n) => n.author.id === store.me?.id && !n.parent && !n.removed) ? 'Your notes are all linked to this one already.' : 'You have no notes yet. Leave one on any star, then link it here.'}</p>
                      {/each}
                    </div>
                  </div>
                {/if}
              {/snippet}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      {/if}
      {#if !note.private && !(atStation && stationOf(note.star)?.visibility === 'private')}
        <button class="act" onclick={() => share(shareLink('note', note.id), `A note on ${nameOf(note.star)}`, note.text)} title="Share a link that opens right at this note">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M16 6l-4-4-4 4M12 2v13"/></svg>
          Share
        </button>
      {/if}
      {#if mine || store.me}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger class="act more" aria-label="More for this note" title="More">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content forceMount side="top" align="end" sideOffset={6}>
              {#snippet child({ wrapperProps, props, open })}
                {#if open}
                  <div {...wrapperProps} style:z-index="40">
                    <div {...props} class="menu glass" transition:fly={{ y: 6, duration: 160 }}>
                      {#if boardStation && !note.parent && canPin(boardStation)}
                        {#if boardStation.pins.includes(note.id)}
                          <DropdownMenu.Item class="mi" onSelect={() => unpin(boardStation!, note.id)}>Unpin</DropdownMenu.Item>
                        {:else}
                          <DropdownMenu.Item class="mi" onSelect={() => { const r = pin(boardStation!, note.id); toast(r.ok ? 'Pinned to the top of the board.' : r.reason); }}>Pin to the top</DropdownMenu.Item>
                        {/if}
                      {/if}
                      {#if boardStation && !mine && boardStation.founder === store.me?.id}
                        <DropdownMenu.Item class="mi danger" onSelect={askHide}>Remove from the board</DropdownMenu.Item>
                      {/if}
                      {#if taggedMe}
                        <DropdownMenu.Item class="mi" onSelect={() => { removeMyTag(note.id); toast('Your tag is removed. You will not be pointed here again.'); }}>Remove my tag</DropdownMenu.Item>
                      {/if}
                      {#if editable && !editing}
                        <DropdownMenu.Item class="mi" onSelect={startEdit}>Edit {what}</DropdownMenu.Item>
                      {/if}
                      {#if mine}
                        <DropdownMenu.Item class="mi danger" onSelect={askDelete}>Delete note</DropdownMenu.Item>
                      {:else}
                        <DropdownMenu.Item class="mi danger" onSelect={askReport}>Report note</DropdownMenu.Item>
                      {/if}
                    </div>
                  </div>
                {/if}
              {/snippet}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      {/if}
    </footer>
  {/if}
</article>

<style>
  article { padding: 14px 0; animation: fade 0.3s; }
  article.reply { padding: 12px 14px; margin: 6px 0 0 24px; border-radius: 14px; background: rgba(255, 255, 255, 0.03); }
  header { display: flex; align-items: center; gap: 10px; }
  .author { display: flex; align-items: center; gap: 10px; min-width: 0; margin: -4px -6px; padding: 4px 6px; border-radius: 10px; text-align: left; transition: background 0.15s; }
  .author:hover { background: rgba(255, 255, 255, 0.05); }
  .author:hover .name { text-decoration: underline; text-underline-offset: 3px; text-decoration-color: rgba(255, 255, 255, 0.3); }
  .who { display: flex; flex-direction: column; gap: 4px; min-width: 0; line-height: 1.25; }
  .name { font-weight: 700; font-size: 13px; letter-spacing: -0.02em; }
  .meta { color: var(--text-3); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .text { margin: 8px 0 0; font-size: 13.5px; line-height: 1.6; color: #f1f2f7; white-space: pre-wrap; overflow-wrap: anywhere; }
  .reply .text { font-size: 13px; }
  /* a small pill of its own height, so it is never squeezed by the name's line */
  .mine .name::after {
    content: 'you'; display: inline-block; vertical-align: 1px; margin-left: 8px; padding: 2px 8px;
    font-size: 10.5px; font-weight: 600; line-height: 14px; letter-spacing: 0.02em; color: var(--ice);
    border: 1px solid rgba(143, 227, 255, 0.3); border-radius: 999px;
  }
  /* actions: one roomy row, wrapping rather than squeezing; the menu keeps to the right */
  footer { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 10px 0 0 -10px; }
  .act, footer :global(.act) {
    display: inline-flex; align-items: center; gap: 7px; min-height: 32px; padding: 0 10px; border-radius: 10px;
    font-size: 12.5px; color: var(--text-2); white-space: nowrap; transition: background 0.15s, color 0.15s;
  }
  .act:hover, footer :global(.act:hover) { background: rgba(255,255,255,0.06); color: var(--text); }
  footer :global(.act.more) { margin-left: auto; padding: 0 8px; color: var(--text-3); }
  footer :global(.act.more[data-state='open']) { background: rgba(255,255,255,0.08); color: var(--text); }
  :global(.menu) { min-width: 160px; padding: 4px; border-radius: 12px; background: var(--glass-strong); box-shadow: 0 12px 40px rgba(0,0,0,0.5); outline: none; }
  :global(.menu .mi) { display: flex; align-items: center; height: 34px; padding: 0 12px; border-radius: 8px; font-size: 12.5px; color: var(--text-2); cursor: pointer; outline: none; }
  :global(.menu .mi[data-highlighted]) { background: rgba(255,255,255,0.07); color: var(--text); }
  :global(.menu .mi.danger[data-highlighted]) { color: var(--danger); }
  /* choosing which of your notes to link: each shows its words and where it is */
  :global(.linkmenu) { width: 300px; max-height: 320px; overflow-y: auto; overscroll-behavior: contain; }
  :global(.linkmenu .lmh) { margin: 6px 10px 6px; font-size: 11px; color: var(--text-3); }
  :global(.linkmenu .mi.lmi) { height: auto; display: grid; gap: 2px; padding: 8px 10px; }
  :global(.linkmenu .lmt) { font-size: 12.5px; line-height: 1.45; color: var(--text); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  :global(.linkmenu .lmw) { font-size: 11px; color: var(--text-3); }
  :global(.linkmenu .lme) { margin: 4px 10px 10px; font-size: 12px; line-height: 1.5; color: var(--text-3); }

  /* links, kept together */
  .trailbox {
    display: flex; flex-direction: column; align-items: stretch; gap: 6px; margin-top: 12px; padding: 10px;
    border-radius: 12px; border: 1px solid rgba(92, 196, 234, 0.18); background: rgba(92, 196, 234, 0.04);
  }
  .lk { display: flex; align-items: center; min-width: 0; }
  .lk > button:first-child {
    display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; text-align: left;
    font-size: 12px; color: var(--text-3); padding: 4px 6px; border-radius: 8px;
  }
  .lk .lt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lk strong { color: var(--link); font-weight: 550; }
  .lk > button:first-child:hover { color: var(--text-2); background: rgba(255,255,255,0.04); }
  .un { color: var(--text-3); font-size: 15px; line-height: 1; padding: 2px 6px; }
  .un:hover { color: var(--danger); }
  /* highlights are a soft tint, never a line at the side, and never move the text:
     on a short card the tint is on its button; on a full card a spread shadow widens it */
  article.stop:not(.compact) { background: rgba(92, 196, 234, 0.07); box-shadow: 0 0 0 8px rgba(92, 196, 234, 0.07); border-radius: 6px; }
  article.compact.stop .open { background: rgba(92, 196, 234, 0.09); }
  article.focus:not(.compact) { animation: glow 2.4s ease-out; }
  article.compact.focus .open { animation: glow 2.4s ease-out; }
  article:global(.arrived) { animation: arrived 2.6s ease-out; border-radius: 6px; }
  @media (prefers-reduced-motion: reduce) { article:global(.arrived) { animation: none; } }
  @keyframes glow { 0%, 30% { background: rgba(243, 201, 122, 0.1); } 100% { background: transparent; } }
  .sealed { display: flex; align-items: center; gap: 8px; margin: 8px 0 0; padding: 10px 12px; border-radius: 10px; font-size: 12.5px; color: var(--text-3); border: 1px dashed var(--line-strong); background: rgba(255,255,255,0.02); }
  .tag { margin: 8px 0 0; font-size: 11px; display: inline-block; padding: 2px 8px; border-radius: 999px; }
  .tag.seal { color: #c4c9dc; border: 1px dashed rgba(196, 201, 220, 0.4); }
  .tag.open { color: var(--gold); background: rgba(243, 201, 122, 0.1); }
  .text.dim { color: var(--text-2); }
  .seen { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin: 12px 0 0 -6px; }
  .si { display: inline-flex; align-items: center; gap: 8px; margin: 0; min-height: 26px; padding: 0 6px; border-radius: 8px; font-size: 12px; color: var(--text-3); }
  .si.lights { color: rgba(243, 201, 122, 0.85); }
  .si.light { color: var(--text-2); transition: background 0.15s, color 0.15s; }
  .si.light:hover { background: rgba(243, 201, 122, 0.08); color: var(--gold); }
  .si.light.on { color: var(--gold); }
  .si .also { color: var(--text-3); }
  .photo { display: block; border-radius: 12px; object-fit: cover; background: rgba(255, 255, 255, 0.04); }
  .photo.thumb { width: 100%; height: 96px; margin-top: 8px; border-radius: 10px; }
  .photo.full { width: 100%; max-height: 360px; object-fit: contain; margin-top: 10px; }
  /* compact card: the whole card opens the note */
  article.compact { padding: 6px 0; }
  article.compact.reply { padding: 4px 0 4px 12px; }
  .open { display: grid; gap: 6px; width: calc(100% + 16px); margin: 0 -8px; padding: 8px; border-radius: 12px; text-align: left; transition: background 0.15s; }
  .open:hover { background: rgba(255, 255, 255, 0.045); }
  .chead { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .text.clamp { margin: 0; display: -webkit-box; -webkit-line-clamp: 4; line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; white-space: normal; }
  .sealed.small { margin: 0; padding: 7px 10px; font-size: 12px; }
  .hints { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; color: var(--text-3); }
  .hint { display: inline-flex; align-items: center; gap: 5px; }
  .hint.trail { color: var(--link); }
  .hint.lit { color: var(--gold); }
  .lettertag { display: inline-flex; align-items: center; gap: 6px; justify-self: start; margin-top: 8px; padding: 2px 9px; border-radius: 999px; font-size: 11px; color: #d9c8ff; background: rgba(190, 160, 255, 0.1); }
  .compact .lettertag { margin-top: 0; }
  .lettertag.me { color: var(--ice); background: rgba(143, 227, 255, 0.1); }
  .envelope.big { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
  .muted { margin: 0; color: var(--text-3); font-size: 13px; font-style: italic; }
  .link { color: var(--gold); font-style: normal; }
  .editor { display: grid; gap: 8px; margin: 8px 0 4px; }
  .editor textarea { font: 14px/1.5 var(--sans); padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line-strong); background: rgba(255, 255, 255, 0.04); color: var(--text); outline: none; resize: vertical; min-height: 70px; }
  .editor textarea:focus { border-color: rgba(143, 227, 255, 0.5); }
  .erow { display: flex; align-items: center; gap: 8px; justify-content: flex-end; }
  .erow .count { margin-right: auto; font-size: 11.5px; color: var(--text-3); }
  .erow .count.near { color: var(--gold); }
</style>
