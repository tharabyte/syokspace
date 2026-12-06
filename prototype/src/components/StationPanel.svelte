<script lang="ts">
  import { untrack } from 'svelte';
  import { sparkle } from '../lib/audio.svelte';
  import { ui, world, flyTo, selectBody, toast, nameOf, share, shareLink, focusDialog, openPerson } from '../lib/ui.svelte';
  import { repliesToMe, unreadTags, store, notesOnStar, noteById, post, MAX_CHARS, markSeen, personById, findPeople, formatDate, type Person } from '../lib/notes.svelte';
  import { stations, stationOf, isMember, canInvite, invite, MAX_MEMBERS, gatheringNow, nextGathering, setGathering, startNear, type Gathering, cancelGathering, hereNow, leave as leaveStation, removeMember, setAllowed, handOver, closeStation, setVisibility, rename, moveTo } from '../lib/stations.svelte';
  import { buildSearch } from '../lib/bodies';
  import { DropdownMenu } from 'bits-ui';
  import { fly } from 'svelte/transition';
  import { formatDistance } from '../lib/bodies';
  import NoteCard from './NoteCard.svelte';
  import Avatar from './Avatar.svelte';
  import TagPicker from './TagPicker.svelte';
  import PhotoPick from './PhotoPick.svelte';
  import { Dialog } from 'bits-ui';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { arrive, leave, hush } from '../lib/motion';

  let { key }: { key: string } = $props();
  hush();
  $effect.pre(() => { void key; hush(); });
  const engine = world.engine!;
  const station = $derived((void stations.list, stationOf(key))!);
  const color = $derived(`hsl(${station.look.hue} 75% 66%)`);
  const flying = $derived(ui.flight.autopilot === key);
  const here = $derived((void ui.flight, engine.isAt(key)));
  const away = $derived((void ui.flight, engine.distanceTo(key)));
  const member = $derived((void store.me, isMember(station)));

  const all = $derived((void store.notes, notesOnStar(key)));
  const roots = $derived(all.filter((n) => !n.parent && !n.removed));
  // pinned notes first, in the order they were pinned; then the rest, newest first
  const pinned = $derived(station.pins.map((id) => roots.find((n) => n.id === id)).filter((n) => !!n));
  const latest = $derived(roots.filter((n) => !station.pins.includes(n.id)).reverse());
  const people = $derived(station.members.map((id) => personById(id)).filter((p): p is Person => !!p));

  let membersOpen = $state(false);
  let settingsOpen = $state(false);
  $effect.pre(() => { void key; membersOpen = false; settingsOpen = false; });
  const founder = $derived((void store.me, store.me?.id === station.founder));

  // ----- gatherings and who is here -----
  let now = $state(Date.now());
  $effect(() => { const t = setInterval(() => (now = Date.now()), 30_000); return () => clearInterval(t); });
  const gNow = $derived(gatheringNow(station, now));
  const gNext = $derived(nextGathering(station, now));
  const here_now = $derived(hereNow(station, here, now).map((id) => personById(id)).filter((p): p is Person => !!p));
  function when(t: number) {
    const d = new Date(t), soon = t - Date.now() < 6 * 86400_000;
    return d.toLocaleString(undefined, soon ? { weekday: 'long', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  const clock = (t: number, timeZone?: string) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone });
  const myZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  /** the hour where it was set, when that reads differently from yours: "8:00 PM in Berlin" */
  function theirs(g: Gathering, t: number) {
    if (!g.zone || g.zone === myZone) return '';
    const there = clock(t, g.zone);
    return there === clock(t) ? '' : ` · ${there} in ${g.zone.split('/').pop()!.replace(/_/g, ' ')}`;
  }
  const mayCancel = (by: string) => store.me?.id === by || founder;
  let planning = $state(false);
  let planAt = $state('');
  let planWeekly = $state(false);
  function plan() {
    const t = planAt ? new Date(planAt).getTime() : NaN;
    if (!Number.isFinite(t) || t < Date.now() - 60_000) { toast('Pick a time from now on.'); return; }
    setGathering(station, t, planWeekly);
    toast(`Gathering set for ${when(t)}${planWeekly ? ', every week' : ''}. Members will be told.`);
    planning = false; planAt = ''; planWeekly = false;
  }

  // ----- leaving -----
  function askLeave() {
    ui.confirm = {
      title: `Leave ${station.name}?`,
      body: `You will not see its board any more${station.visibility === 'private' ? ', or find it in the sky' : ''}. Your notes stay on it, and letters left for you stay yours. Coming back needs a new invite.`,
      action: 'Leave', danger: true,
      run: () => { const r = leaveStation(station); if (!r.ok) { toast(r.reason); return; } membersOpen = false; toast(`You left ${station.name}.`); if (station.visibility === 'private') selectBody(null); },
    };
  }
  function askRemove(p: Person) {
    ui.confirm = {
      title: `Remove @${p.handle}?`,
      body: `They lose the board. Their notes stay on it, and letters left for them stay theirs.`,
      action: 'Remove', danger: true,
      run: () => { const r = removeMember(station, p.id); toast(r.ok ? `@${p.handle} is no longer a member.` : r.reason); },
    };
  }
  function askHandOver(p: Person) {
    ui.confirm = {
      title: `Hand ${station.name} to @${p.handle}?`,
      body: 'They become its founder, with every say over it. You stay a member.',
      action: 'Hand over',
      run: () => { const r = handOver(station, p.id); toast(r.ok ? `@${p.handle} is now the founder.` : r.reason); },
    };
  }

  // ----- founder settings -----
  let newName = $state('');
  let renameError = $state('');
  $effect.pre(() => { if (settingsOpen) { newName = station.name; renameError = ''; starQ = ''; } });
  function saveName() {
    const r = rename(station, newName);
    if (!r.ok) { renameError = r.reason; return; }
    renameError = '';
    toast('Renamed.');
  }
  function chooseVisibility(v: 'public' | 'private') {
    if (v === station.visibility) return;
    if (v === 'private') { setVisibility(station, 'private'); toast(`${station.name} is private. Only members can find it.`); return; }
    ui.confirm = {
      title: 'Make it public?',
      body: 'Anyone will be able to read this board. Only members can still write.',
      action: 'Make public',
      run: () => { setVisibility(station, 'public'); toast(`${station.name} is public.`); },
    };
  }
  const search = buildSearch(world.universe!);
  let starQ = $state('');
  const starHits = $derived(starQ.trim() ? search(starQ).filter((h) => world.universe!.body(h.key)?.kind === 'star').slice(0, 5) : []);
  function move(k: string) {
    const r = moveTo(station, k);
    starQ = '';
    toast(r.ok ? `${station.name} now sits near ${nameOf(k)}.` : r.reason);
  }
  function askClose() {
    ui.confirm = {
      title: `Close ${station.name}?`,
      body: 'It leaves the sky for everyone, with its board. Letters already left for members stay theirs.',
      action: 'Close station', danger: true,
      run: () => { settingsOpen = false; selectBody(null); closeStation(station); toast('The station is closed.'); },
    };
  }

  // inviting, for the founder and members they allow
  const inviter = $derived((void store.me, canInvite(station)));
  const invited = $derived(station.invites.map((i) => personById(i.to)).filter((p): p is Person => !!p));
  let who = $state('');
  let inviteError = $state('');
  const matches = $derived(who.trim()
    ? findPeople(who.trim().replace(/^@/, ''), [], 8).filter((p) => !station.members.includes(p.id) && !station.invites.some((i) => i.to === p.id)).slice(0, 5)
    : []);
  function send(p: Person) {
    const r = invite(station, p.id);
    if (!r.ok) { inviteError = r.reason; return; }
    who = ''; inviteError = '';
    toast(`Invited @${p.handle} to ${station.name}.`);
  }

  // opening the station counts as seeing replies and tags for you here
  $effect(() => {
    const k = key;
    untrack(() => markSeen([...repliesToMe(), ...unreadTags()].filter((n) => n.star === k).map((n) => n.id)));
  });

  let scroller: HTMLDivElement | undefined = $state();
  let scrolled = $state(false);
  $effect.pre(() => { void key; scrolled = false; });
  $effect(() => {
    const id = ui.focusNote;
    if (!id || !scroller || noteById(id)?.star !== key) return;
    setTimeout(() => {
      scroller?.querySelector(`[data-note="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(() => { if (ui.focusNote === id) ui.focusNote = null; }, 2600);
    }, 350);
  });

  // ----- composer (members only) -----
  let text = $state('');
  let box: HTMLTextAreaElement | undefined = $state();
  let error = $state('');
  // "open later": sealed until a date you choose
  let sealing = $state(false);
  let sealChoice = $state<'week' | 'month' | 'year' | 'date'>('month');
  let sealDate = $state('');
  const DAY_MS = 86400_000;
  const tomorrowISO = new Date(Date.now() + DAY_MS).toISOString().slice(0, 10);
  function opensAt(): number | undefined {
    if (!sealing) return undefined;
    const now = Date.now();
    if (sealChoice === 'week') return now + 7 * DAY_MS;
    if (sealChoice === 'month') return now + 30 * DAY_MS;
    if (sealChoice === 'year') return now + 365 * DAY_MS;
    if (!sealDate) return undefined;
    const d = new Date(sealDate + 'T09:00:00');
    return d.getTime() > now ? d.getTime() : undefined;
  }
  // a letter, for one of the other members
  let lettering = $state(false);
  let recipient = $state<Person | null>(null);
  let toQuery = $state('');
  let onlyThem = $state(false);
  let photo = $state<string | null>(null);
  const others = $derived(people.filter((p) => p.id !== store.me?.id));
  const toMatches = $derived(toQuery.trim() ? findPeople(toQuery.trim().replace(/^@/, ''), others, 30).filter((p) => others.some((o) => o.id === p.id)).slice(0, 5) : []);

  function submit() {
    error = '';
    if (sealing && sealChoice === 'date' && !opensAt()) { error = 'Pick a date from tomorrow on.'; return; }
    if (lettering && !recipient) { error = 'Choose who the letter is for.'; return; }
    const r = post(key, text, undefined, undefined, opensAt(), lettering && recipient ? { to: recipient.id, private: onlyThem } : undefined, photo ?? undefined);
    if (!r.ok) { error = r.reason; return; }
    sparkle();
    const forWho = lettering && recipient ? recipient : null;
    text = ''; sealing = false; photo = null;
    if (r.warn) toast(`${r.warn} Your note is posted without it.`);
    lettering = false; recipient = null; toQuery = ''; onlyThem = false;
    if (forWho) toast(`Letter left for @${forWho.handle} at ${station.name}. They will be told it is here${r.note.opensAt ? `, and can open it on ${formatDate(r.note.opensAt)}` : ''}.`);
    else if (r.warn) { /* said above */ }
    else if (r.note.opensAt) toast(`Sealed until ${formatDate(r.note.opensAt)}. Only you can read it until then.`);
    else toast(`Note left at ${station.name}.`);
  }
  function onKeys(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
  }
</script>

<aside class="panel glass">
  <header class="topbar" class:scrolled>
    <div class="lead">
      <span class="status" aria-hidden={scrolled}>
        <span class="kind">Station</span>
        <span class="pill" class:live={here || flying}>
          {#if here}<i class="pulse"></i>You are here
          {:else if flying}<i class="pulse"></i>Flying there
          {:else}{formatDistance(away)} away{/if}
        </span>
      </span>
      <span class="mini" aria-hidden={!scrolled}>
        <i class="dot" style="--c:{color}"></i>
        <strong>{station.name}</strong>
      </span>
    </div>
    <div class="actions">
      {#if founder}
        <button class="icon-btn settings" onclick={() => (settingsOpen = true)} aria-label="Station settings" title="Station settings">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>
        </button>
      {/if}
      {#if station.visibility === 'public'}
        <button class="icon-btn" onclick={() => share(shareLink('place', key), station.name)} aria-label="Share this station" title="Share a link that opens right here">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M16 6l-4-4-4 4M12 2v13"/></svg>
        </button>
      {/if}
      <button class="icon-btn" onclick={() => selectBody(null)} aria-label="Close">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
  </header>

  <div class="scroll" bind:this={scroller} onscroll={() => (scrolled = (scroller?.scrollTop ?? 0) > 70)}>
    <section class="head">
      <div class="named">
        <div class="orb" style="--c:{color}"></div>
        <div>
          <h1>{station.name}</h1>
          <p class="stline">{station.visibility === 'public' ? 'Public' : 'Private'} · near {nameOf(station.host)}</p>
        </div>
      </div>
      {#if gNow || gNext || member}
        <div class="gather" class:live={!!gNow}>
          {#if gNow}
            <span><i class="pulse"></i><strong>Gathering now</strong> · until {clock(startNear(gNow, now) + 3_600_000)}</span>
            {#if mayCancel(gNow.by)}<button class="link" onclick={() => cancelGathering(station, gNow!.id)}>Cancel</button>{/if}
          {:else if gNext}
            <span>Next gathering <strong>{when(gNext.at)}</strong>{gNext.g.weekly ? ', every week' : ''}{theirs(gNext.g, gNext.at)}</span>
            {#if mayCancel(gNext.g.by)}<button class="link" onclick={() => cancelGathering(station, gNext!.g.id)}>Cancel</button>{/if}
          {:else}
            <span class="muted">No gathering planned.</span>
          {/if}
          {#if member && !gNow && !planning}<button class="link" onclick={() => (planning = true)}>Set a gathering</button>{/if}
        </div>
        {#if planning}
          <div class="plan">
            <input type="datetime-local" bind:value={planAt} aria-label="When" />
            <label><input type="checkbox" bind:checked={planWeekly} /> Every week</label>
            <button class="btn btn-primary btn-sm" onclick={plan}>Set</button>
            <button class="btn btn-ghost btn-sm" onclick={() => (planning = false)}>Cancel</button>
          </div>
        {/if}
      {/if}
      {#if here_now.length}
        <div class="herenow">
          <span class="lbl">Here now</span>
          <span class="faces">{#each here_now.slice(0, 8) as p (p.id)}<button onclick={() => openPerson(p.id)} title="@{p.handle}"><Avatar name={p.name} size={24} /></button>{/each}</span>
          {#if here_now.length > 8}<span class="more">+{here_now.length - 8}</span>{/if}
        </div>
      {/if}
      <div class="doers">
        <button class="btn btn-ghost" onclick={() => (membersOpen = true)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/></svg>
          Members
          <span class="sub">{station.members.length}</span>
        </button>
        {#if !here && !flying}
          <button class="btn btn-ghost fly" onclick={() => flyTo(key)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
            Fly here
            <kbd>F</kbd>
          </button>
        {/if}
      </div>
    </section>

    <Dialog.Root bind:open={membersOpen}>
      <Dialog.Portal>
        <Dialog.Overlay forceMount>
          {#snippet child({ props, open })}
            {#if open}<div {...props} class="about-scrim" transition:fade={{ duration: 180 }}></div>{/if}
          {/snippet}
        </Dialog.Overlay>
        <Dialog.Content forceMount aria-label="Members of {station.name}" onOpenAutoFocus={focusDialog('.members-pop')}>
          {#snippet child({ props, open })}
            {#if open}
              <div {...props} class="members-pop" tabindex="-1" transition:scale={{ start: 0.96, duration: 200, easing: cubicOut }}>
                <header>
                  <div class="ttl">
                    <p class="eyebrow">Members</p>
                    <Dialog.Title class="about-name">{station.name}</Dialog.Title>
                  </div>
                  <Dialog.Close>
                    {#snippet child({ props })}
                      <button {...props} class="icon-btn" aria-label="Close">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                      </button>
                    {/snippet}
                  </Dialog.Close>
                </header>
                <div class="members-body">
                  {#if inviter}
                    <div class="invite">
                      <input bind:value={who} placeholder="Invite someone: name or @handle" aria-label="Invite someone" autocomplete="off"
                        disabled={station.members.length + station.invites.length >= MAX_MEMBERS}
                        oninput={() => (inviteError = '')} onkeydown={(e) => { if (e.key === 'Enter' && matches[0]) send(matches[0]); }} />
                      {#if matches.length}
                        <div class="inv-list">
                          {#each matches as p (p.id)}
                            <button onclick={() => send(p)}><Avatar name={p.name} size={22} /><span>{p.name}</span><span class="h">@{p.handle}</span></button>
                          {/each}
                        </div>
                      {/if}
                      {#if inviteError}<p class="inv-err">{inviteError}</p>
                      {:else if station.members.length + station.invites.length >= MAX_MEMBERS}<p class="inv-err">A station holds {MAX_MEMBERS} people for now.</p>{/if}
                    </div>
                  {/if}
                  <!-- who is invited is for those who invite, not for visitors -->
                  {#each inviter ? invited : [] as p (p.id)}
                    <div class="mem waiting">
                      <Avatar name={p.name} size={30} />
                      <span class="who"><span class="nm">{p.name}</span><span class="hd">@{p.handle}</span></span>
                      <span class="role muted">Invited</span>
                    </div>
                  {/each}
                  {#each people as p (p.id)}
                    <div class="memrow"><button class="mem" onclick={() => { membersOpen = false; openPerson(p.id); }}>
                      <Avatar name={p.name} size={30} />
                      <span class="who"><span class="nm">{p.name}</span><span class="hd">@{p.handle}</span></span>
                      {#if p.id === station.founder}<span class="role">founder</span>
                      {:else if station.can[p.id]?.length}<span class="role muted">{station.can[p.id].includes('invite') && station.can[p.id].includes('pin') ? 'invites, pins' : station.can[p.id].includes('invite') ? 'invites' : 'pins'}</span>{/if}
                    </button>
                    {#if founder && p.id !== station.founder}
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger class="icon-btn memmore" aria-label="More for @{p.handle}">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content forceMount side="bottom" align="end" sideOffset={4}>
                            {#snippet child({ wrapperProps, props, open })}
                              {#if open}
                                <div {...wrapperProps} style:z-index="40">
                                  <div {...props} class="menu glass" transition:fly={{ y: -6, duration: 160 }}>
                                    <DropdownMenu.CheckboxItem class="mi" checked={!!station.can[p.id]?.includes('invite')} onCheckedChange={(v) => setAllowed(station, p.id, 'invite', v)}>
                                      {#snippet children({ checked })}<span class="tick">{checked ? '✓' : ''}</span>Can invite{/snippet}
                                    </DropdownMenu.CheckboxItem>
                                    <DropdownMenu.CheckboxItem class="mi" checked={!!station.can[p.id]?.includes('pin')} onCheckedChange={(v) => setAllowed(station, p.id, 'pin', v)}>
                                      {#snippet children({ checked })}<span class="tick">{checked ? '✓' : ''}</span>Can pin{/snippet}
                                    </DropdownMenu.CheckboxItem>
                                    <DropdownMenu.Item class="mi" onSelect={() => askHandOver(p)}>Hand the station over</DropdownMenu.Item>
                                    <DropdownMenu.Item class="mi danger" onSelect={() => askRemove(p)}>Remove from station</DropdownMenu.Item>
                                  </div>
                                </div>
                              {/if}
                            {/snippet}
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    {/if}
                    </div>
                  {/each}
                  {#if member && !founder}
                    <button class="btn btn-ghost leave" onclick={askLeave}>Leave {station.name}</button>
                  {/if}
                </div>
              </div>
            {/if}
          {/snippet}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>

    <Dialog.Root bind:open={settingsOpen}>
      <Dialog.Portal>
        <Dialog.Overlay forceMount>
          {#snippet child({ props, open })}
            {#if open}<div {...props} class="about-scrim" transition:fade={{ duration: 180 }}></div>{/if}
          {/snippet}
        </Dialog.Overlay>
        <Dialog.Content forceMount aria-label="Settings for {station.name}" onOpenAutoFocus={focusDialog('.settings-pop')}>
          {#snippet child({ props, open })}
            {#if open}
              <div {...props} class="members-pop settings-pop" tabindex="-1" transition:scale={{ start: 0.96, duration: 200, easing: cubicOut }}>
                <header>
                  <div class="ttl">
                    <p class="eyebrow">Settings</p>
                    <Dialog.Title class="about-name">{station.name}</Dialog.Title>
                  </div>
                  <Dialog.Close>
                    {#snippet child({ props })}
                      <button {...props} class="icon-btn" aria-label="Close">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                      </button>
                    {/snippet}
                  </Dialog.Close>
                </header>
                <div class="set-body">
                  <p class="slbl">Name</p>
                  <div class="rowin">
                    <input bind:value={newName} maxlength="60" aria-label="Station name" onkeydown={(e) => { if (e.key === 'Enter') saveName(); }} oninput={() => (renameError = '')} />
                    <button class="btn btn-ghost btn-sm" onclick={saveName} disabled={newName.trim() === station.name}>Save</button>
                  </div>
                  {#if renameError}<p class="inv-err">{renameError}</p>{/if}

                  <p class="slbl">Who can see it</p>
                  <div class="vises">
                    <button class="vis" class:on={station.visibility === 'public'} onclick={() => chooseVisibility('public')}><strong>Public</strong><span>Anyone can find it and read its board.</span></button>
                    <button class="vis" class:on={station.visibility === 'private'} onclick={() => chooseVisibility('private')}><strong>Private</strong><span>Only members know it is there.</span></button>
                  </div>

                  <p class="slbl">Near {nameOf(station.host)}</p>
                  <input bind:value={starQ} placeholder="Move it beside another star…" aria-label="Move it beside another star" autocomplete="off" />
                  {#if starHits.length}
                    <div class="inv-list">
                      {#each starHits as h (h.key)}
                        <button onclick={() => move(h.key)}><span>{h.name}</span>{#if h.sub}<span class="h">{h.sub}</span>{/if}</button>
                      {/each}
                    </div>
                  {/if}

                  <p class="slbl">Hand it over</p>
                  <p class="hint2">Open Members and choose ⋯ beside someone to make them the founder, or to let them invite and pin.</p>

                  <button class="btn btn-ghost closebtn" onclick={askClose}>Close this station</button>
                </div>
              </div>
            {/if}
          {/snippet}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>

    {#if pinned.length}
      <section class="board pinned">
        <h2>Pinned</h2>
        {#each pinned as n (n.id)}
          <div class="thread" in:arrive out:leave><NoteCard note={n} compact /></div>
        {/each}
      </section>
    {/if}
    <section class="board latest">
      <h2>{latest.length || pinned.length ? `${roots.length} ${roots.length === 1 ? 'note' : 'notes'}` : 'No notes yet'}</h2>
      {#if !roots.length}
        <p class="empty">{member ? 'Leave the first note on your board.' : 'Nothing on the board yet.'}</p>
      {/if}
      {#each latest as n (n.id)}
        <div class="thread" in:arrive out:leave><NoteCard note={n} compact /></div>
      {/each}
    </section>
  </div>

  <footer class="composer">
    {#if member}
      <div class="field" class:over={text.length > MAX_CHARS}>
        <textarea bind:this={box} bind:value={text} onkeydown={onKeys} rows="3" placeholder={`Leave a note for ${station.name}…  Type @ to tag a traveller.`}></textarea>
        <TagPicker {box} bind:text prefer={people} />
        {#if lettering}
          <!-- a letter: who it is for, and whether anyone else may know -->
          <div class="letter">
            <div class="to">
              <span class="lbl">To</span>
              {#if recipient}
                <span class="who-chip"><Avatar name={recipient.name} size={18} />@{recipient.handle}<button onclick={() => { recipient = null; toQuery = ''; }} aria-label="Choose someone else">×</button></span>
              {:else}
                <input bind:value={toQuery} placeholder="a member: name or @handle" aria-label="Who the letter is for" onkeydown={(e) => { if (e.key === 'Enter' && toMatches[0]) { e.preventDefault(); recipient = toMatches[0]; } }} />
                {#if toMatches.length}
                  <div class="to-list">
                    {#each toMatches as p (p.id)}
                      <button onmousedown={(e) => { e.preventDefault(); recipient = p; }}><Avatar name={p.name} size={20} /><span>{p.name}</span><span class="h">@{p.handle}</span></button>
                    {/each}
                  </div>
                {/if}
              {/if}
            </div>
            <div class="seal">
              <button class="when" class:on={!onlyThem} onclick={() => (onlyThem = false)}>Addressed</button>
              <button class="when" class:on={onlyThem} onclick={() => (onlyThem = true)}>Only them</button>
              <p class="seal-note">{onlyThem ? `Nobody but ${recipient ? '@' + recipient.handle : 'them'} will ever see it. They are told it is here and come here to open it.` : `Everyone who can read this board sees it is for ${recipient ? '@' + recipient.handle : 'them'}, and can read it once it opens. They are told first.`}</p>
            </div>
          </div>
        {/if}
        {#if sealing}
          <div class="seal">
            <span class="lbl">Opens</span>
            {#each [['week', 'In a week'], ['month', 'In a month'], ['year', 'In a year'], ['date', 'On a date']] as [v, label] (v)}
              <button class="when" class:on={sealChoice === v} onclick={() => (sealChoice = v as typeof sealChoice)}>{label}</button>
            {/each}
            {#if sealChoice === 'date'}<input type="date" min={tomorrowISO} bind:value={sealDate} aria-label="Opening date" />{/if}
            <p class="seal-note">Until then only you can read it.</p>
          </div>
        {/if}
        <div class="row">
          <button class="seal-btn" class:on={sealing} onclick={() => (sealing = !sealing)} aria-pressed={sealing} title="Seal this until a date you choose">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
            Open later
          </button>
          {#if others.length}
            <button class="seal-btn" class:on={lettering} onclick={() => (lettering = !lettering)} aria-pressed={lettering} title="Leave this for one member, who comes here to open it">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
              For someone
            </button>
          {/if}
          <PhotoPick bind:photo onerror={(m) => (error = m)} />
          <span class="count" class:warn={text.length > MAX_CHARS - 20}>
            {#if text.length > MAX_CHARS}{text.length - MAX_CHARS} too long{:else if MAX_CHARS - text.length <= 60}{MAX_CHARS - text.length} left{/if}
          </span>
          <button class="btn btn-primary btn-sm" onclick={submit} disabled={!text.trim() || text.length > MAX_CHARS || (lettering && !recipient)}>
            {lettering ? (sealing ? 'Seal letter' : 'Leave letter') : sealing ? 'Seal note' : 'Leave note'}
          </button>
        </div>
      </div>
      {#if error}<p class="error">{error}</p>{/if}
    {:else}
      <p class="hint">Only members write here.</p>
    {/if}
  </footer>
</aside>

<style>
  .panel {
    position: fixed; top: 18px; right: 18px; bottom: 18px; width: 400px; z-index: 15;
    border-radius: 20px; display: flex; flex-direction: column; overflow: hidden;
    animation: slide 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  @keyframes slide { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
  .topbar {
    position: absolute; top: 0; left: 0; right: 0; z-index: 3;
    display: flex; flex-wrap: nowrap; align-items: center; gap: 8px; padding: 10px 12px 8px 24px; min-height: 52px; box-sizing: border-box;
    border-bottom: 1px solid transparent; transition: background 0.2s, border-color 0.2s;
  }
  .topbar.scrolled { background: rgba(8, 11, 22, 0.92); border-bottom-color: var(--line); backdrop-filter: blur(10px); }
  .actions { flex: none; display: flex; gap: 4px; margin-left: auto; }
  .topbar .icon-btn { color: var(--text-2); flex: none; width: 38px; height: 38px; }
  .lead { flex: 1; min-width: 0; display: grid; }
  .lead > * { grid-area: 1 / 1; min-width: 0; transition: opacity 0.2s, transform 0.2s; }
  .status { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--text-3); white-space: nowrap; overflow: hidden; }
  .status .kind { letter-spacing: 0.12em; text-transform: uppercase; font-size: 10.5px; color: var(--text-2); }
  .pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; flex: none; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); font-variant-numeric: tabular-nums; }
  .pill.live { color: var(--gold); border-color: rgba(243, 201, 122, 0.3); background: rgba(243, 201, 122, 0.07); }
  .pulse { width: 6px; height: 6px; border-radius: 50%; background: currentColor; animation: beat 1.8s ease-in-out infinite; }
  @keyframes beat { 50% { opacity: 0.35; } }
  .topbar.scrolled .status { opacity: 0; transform: translateY(-4px); pointer-events: none; }
  .mini { display: flex; align-items: center; gap: 8px; opacity: 0; transform: translateY(4px); pointer-events: none; }
  .topbar.scrolled .mini { opacity: 1; transform: none; }
  .mini strong { font-size: 14px; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mini .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--c); box-shadow: 0 0 8px var(--c); }
  .scroll { flex: 1; overflow-y: auto; padding-top: 52px; scroll-padding-top: 60px; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.15) transparent; }

  .head { padding: 0 24px 18px; border-bottom: 1px solid var(--line); }
  .named { display: flex; align-items: center; gap: 14px; }
  .named > div:last-child { min-width: 0; }
  /* a station's light: a small square turned on its corner, in its own colour */
  .orb { flex: none; width: 12px; height: 12px; border-radius: 3px; rotate: 45deg; background: var(--c); box-shadow: 0 0 16px 3px color-mix(in srgb, var(--c) 50%, transparent); }
  h1 { margin: 0; font-family: var(--serif); font-weight: 700; font-size: 26px; line-height: 1.1; letter-spacing: -0.04em; color: #f7f4ec; overflow-wrap: anywhere; }
  .stline { margin: 6px 0 0; font-size: 12px; color: var(--text-3); }
  .doers { display: flex; gap: 8px; margin-top: 14px; }
  .doers .btn { flex: 1; height: 38px; min-width: 0; }
  .doers .sub { margin-left: auto; font-weight: 400; font-size: 11.5px; color: var(--text-3); }
  .fly kbd { margin-left: auto; font: 500 11px var(--sans); color: var(--text-3); border: 1px solid var(--line-strong); border-radius: 6px; padding: 1px 6px; }

  .gather { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; margin-top: 12px; padding: 8px 12px; border-radius: 12px; background: rgba(255, 255, 255, 0.03); font-size: 12.5px; color: var(--text-2); }
  .gather.live { color: var(--gold); background: rgba(243, 201, 122, 0.08); }
  .gather span { display: inline-flex; align-items: center; gap: 6px; }
  .gather .muted { color: var(--text-3); }
  .gather .link, .link { font-size: 12px; color: var(--ice); padding: 0; }
  .gather .link:hover, .link:hover { text-decoration: underline; }
  .gather .link:first-of-type { margin-left: auto; }
  .plan { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; font-size: 12px; color: var(--text-2); }
  .plan input[type='datetime-local'] { font: 12px var(--sans); padding: 5px 8px; border-radius: 8px; border: 1px solid var(--line-strong); background: rgba(255,255,255,0.04); color: var(--text); color-scheme: dark; }
  .plan label { display: inline-flex; align-items: center; gap: 5px; }
  .herenow { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
  .herenow .lbl { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
  .faces { display: flex; }
  .faces button { margin-left: -6px; border-radius: 50%; box-shadow: 0 0 0 2px var(--glass-strong, #0c1020); }
  .faces button:first-child { margin-left: 0; }
  .herenow .more { font-size: 11.5px; color: var(--text-3); }
  .memrow { display: flex; align-items: center; gap: 4px; }
  .memrow .mem { flex: 1; min-width: 0; }
  :global(.memmore) { width: 32px; height: 32px; color: var(--text-3); flex: none; }
  .tick { display: inline-block; width: 16px; color: var(--gold); }
  .leave { margin-top: 10px; height: 38px; color: var(--text-3); }
  .leave:hover { color: var(--danger); }
  .set-body { overflow-y: auto; padding: 4px 22px 20px; display: grid; overscroll-behavior: contain; }
  .slbl { margin: 16px 0 8px; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
  .set-body input { font: 13px var(--sans); padding: 9px 12px; border-radius: 12px; border: 1px solid var(--line-strong); background: rgba(255,255,255,0.04); color: var(--text); outline: none; min-width: 0; }
  .rowin { display: flex; gap: 8px; }
  .rowin input { flex: 1; }
  .vises { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .vis { display: grid; gap: 4px; text-align: left; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line-strong); }
  .vis strong { font-size: 13px; }
  .vis span { font-size: 11.5px; line-height: 1.45; color: var(--text-3); }
  .vis.on { border-color: rgba(243, 201, 122, 0.55); background: rgba(243, 201, 122, 0.08); }
  .hint2 { margin: 0; font-size: 12px; line-height: 1.5; color: var(--text-3); }
  .closebtn { margin-top: 22px; height: 40px; color: var(--danger); }
  .board { padding: 6px 24px 10px; }
  .board.pinned { border-bottom: 1px solid var(--line); background: rgba(255, 255, 255, 0.015); }
  h2 { margin: 0; padding: 14px 0 4px; font-size: 13px; font-weight: 600; letter-spacing: 0.01em; }
  .thread { border-bottom: 1px solid var(--line); padding-bottom: 6px; }
  .thread:last-child { border-bottom: 0; }
  .empty { margin: 14px 0 8px; font-size: 13px; color: var(--text-3); }

  .about-scrim { position: fixed; inset: 0; z-index: 30; background: rgba(3, 5, 12, 0.5); backdrop-filter: blur(2px); }
  .members-pop {
    position: fixed; z-index: 31; left: 50%; top: 50%; translate: -50% -50%;
    width: min(420px, calc(100vw - 28px)); max-height: min(620px, calc(100dvh - 40px));
    display: flex; flex-direction: column; border-radius: 20px; background: var(--glass-strong);
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6); outline: none; overflow: hidden;
  }
  .members-pop header { display: flex; align-items: flex-start; gap: 14px; padding: 20px 14px 14px 22px; border-bottom: 1px solid var(--line); }
  .members-pop .ttl { flex: 1; min-width: 0; }
  .eyebrow { margin: 0; font-size: 11.5px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-3); font-weight: 500; }
  .members-pop :global(.about-name) { margin: 2px 0 0; font-family: var(--serif); font-weight: 700; font-size: 24px; line-height: 1.1; letter-spacing: -0.04em; color: #f7f4ec; }
  .members-body { overflow-y: auto; padding: 8px 10px 14px; display: grid; gap: 2px; overscroll-behavior: contain; }
  .mem { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: 12px; text-align: left; }
  .mem:hover { background: rgba(255, 255, 255, 0.05); }
  .mem .who { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .mem .nm { font-size: 13px; font-weight: 700; }
  .mem .hd { font-size: 11.5px; color: var(--text-3); }
  .invite { position: relative; padding: 4px 2px 10px; }
  .invite input { width: 100%; box-sizing: border-box; font: 13px var(--sans); padding: 9px 12px; border-radius: 12px; border: 1px solid var(--line-strong); background: rgba(255,255,255,0.04); color: var(--text); outline: none; }
  .invite input:focus { border-color: rgba(143, 227, 255, 0.45); }
  .inv-list { display: grid; gap: 2px; margin-top: 6px; padding: 4px; border-radius: 12px; background: #0c1020; border: 1px solid var(--line-strong); }
  .inv-list button { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; font-size: 12.5px; text-align: left; }
  .inv-list button:hover { background: rgba(255,255,255,0.07); }
  .inv-list .h { margin-left: auto; color: var(--text-3); font-size: 11.5px; }
  .inv-err { margin: 6px 4px 0; font-size: 12px; color: var(--text-3); }
  .mem.waiting { opacity: 0.7; }
  .role.muted { color: var(--text-3); background: rgba(255, 255, 255, 0.05); }
  .role { margin-left: auto; font-size: 10.5px; padding: 2px 8px; border-radius: 999px; color: var(--ice); background: rgba(143, 227, 255, 0.1); }

  .composer { padding: 14px 16px 16px; border-top: 1px solid var(--line); background: rgba(6, 9, 18, 0.55); }
  .hint { margin: 2px 0; text-align: center; color: var(--text-3); font-size: 12.5px; }
  .field { position: relative; border: 1px solid var(--line-strong); border-radius: 14px; background: rgba(255,255,255,0.03); transition: border-color 0.15s; }
  .field:focus-within { border-color: rgba(243, 201, 122, 0.45); }
  .field.over { border-color: rgba(255, 138, 128, 0.6); }
  textarea { width: 100%; resize: none; border: 0; outline: 0; background: none; padding: 12px 14px 4px; font-size: 13px; line-height: 1.5; }
  textarea::placeholder { color: var(--text-3); }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 6px 8px 8px 14px; }
  .row .btn { margin-left: auto; }
  .count { font-size: 11.5px; color: var(--text-3); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .count:empty { display: none; }
  .count.warn { color: var(--danger); }
  .seal { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 4px 12px 2px; }
  .seal .lbl { font-size: 11px; color: var(--text-3); margin-right: 2px; }
  .when { font-size: 11px; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--line-strong); color: var(--text-2); }
  .when.on { background: rgba(243, 201, 122, 0.14); border-color: rgba(243, 201, 122, 0.5); color: var(--gold); }
  .seal input { font-size: 11.5px; padding: 3px 8px; border-radius: 8px; border: 1px solid var(--line-strong); background: rgba(255,255,255,0.04); color-scheme: dark; }
  .seal-note { flex-basis: 100%; margin: 2px 0 0; font-size: 11px; color: var(--text-3); }
  .seal-btn { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--text-3); padding: 3px 8px; margin-left: -6px; border-radius: 999px; flex: none; }
  .seal-btn:hover { color: var(--text-2); background: rgba(255,255,255,0.05); }
  .seal-btn.on { color: var(--gold); background: rgba(243, 201, 122, 0.1); }
  .letter { display: grid; gap: 4px; padding: 10px 12px 0; }
  .to { position: relative; display: flex; align-items: center; gap: 8px; }
  .to .lbl { font-size: 11px; color: var(--text-3); }
  .to input { flex: 1; min-width: 0; font: 12.5px var(--sans); padding: 5px 9px; border-radius: 8px; border: 1px solid var(--line-strong); background: rgba(255,255,255,0.04); color: var(--text); outline: none; }
  .to input:focus { border-color: rgba(143, 227, 255, 0.45); }
  .who-chip { display: inline-flex; align-items: center; gap: 6px; padding: 2px 4px 2px 3px; border-radius: 999px; font-size: 12px; color: var(--ice); background: rgba(143, 227, 255, 0.1); }
  .who-chip button { width: 18px; height: 18px; border-radius: 50%; color: var(--text-3); font-size: 13px; line-height: 1; }
  .who-chip button:hover { color: var(--text); background: rgba(255,255,255,0.08); }
  .to-list { position: absolute; bottom: calc(100% + 4px); left: 24px; right: 0; z-index: 5; display: grid; gap: 2px; padding: 4px; border-radius: 12px; background: #0c1020; border: 1px solid var(--line-strong); box-shadow: 0 12px 40px rgba(0,0,0,0.6); }
  .to-list button { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; font-size: 12.5px; text-align: left; }
  .to-list button:hover { background: rgba(255,255,255,0.07); }
  .to-list .h { margin-left: auto; color: var(--text-3); font-size: 11.5px; }
  .error { margin: 8px 4px 0; color: var(--danger); font-size: 12.5px; }

  @media (max-width: 720px) {
    .panel { top: auto; left: 8px; right: 8px; bottom: 8px; width: auto; max-height: 72vh; border-radius: 20px; animation-name: up; }
    @keyframes up { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
    .members-pop { top: auto; bottom: 0; translate: -50% 0; width: 100vw; max-height: 88dvh; border-radius: 20px 20px 0 0; }
  }
</style>
