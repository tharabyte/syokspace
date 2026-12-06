<script lang="ts">
  // Your profile, as a side panel in the same place as a place's panel: who you are,
  // what is waiting for you (replies, tags), your notes, and your settings.
  import { arrive, leave, hush } from '../lib/motion';
  hush();
  import { ui, nameOf, openPerson } from '../lib/ui.svelte';
  import { inSky, store, myNotes, repliesToMe, unreadReplies, markRepliesSeen, signOut, noteById, timeAgo, isSealed, formatDate, lightsOn, setSharePath, tagsOfMe, unreadTags, markSeen,
    lettersForMe, lettersFromMe, unreadLetters, hasOpened, personById } from '../lib/notes.svelte';
  import { pilotHue } from '../lib/pilot';
  import { stations, myStations, pendingInvites, acceptInvite, declineInvite, stationOf } from '../lib/stations.svelte';
  import { selectBody, toast } from '../lib/ui.svelte';
  import Avatar from './Avatar.svelte';
  import { Tabs, Switch } from 'bits-ui';

  const me = $derived(store.me!);
  let tab = $state<'replies' | 'tags' | 'letters' | 'stations' | 'mine' | 'settings'>(unreadLetters().length ? 'letters' : pendingInvites().length ? 'stations' : unreadReplies().length ? 'replies' : unreadTags().length ? 'tags' : 'mine');
  const invites = $derived((void stations.list, void store.me, pendingInvites()));
  const ours = $derived((void stations.list, void store.me, myStations()));
  function accept(id: string) {
    acceptInvite(id);
    const s = stationOf(`st:${id}`);
    if (s) toast(`You joined ${s.name}.`);
  }
  const forMe = $derived((void store.notes, void store.openedLetters, lettersForMe()));
  const fromMe = $derived((void store.notes, lettersFromMe()));
  const unreadLetterIds = $derived(new Set((void store.seenReplies, void store.notes, void store.openedLetters, unreadLetters()).map((n) => n.id)));
  const tags = $derived((void store.notes, void store.untagged, tagsOfMe()));
  const unreadTagIds = $derived(new Set((void store.seenReplies, void store.notes, unreadTags()).map((n) => n.id)));
  // station notes stay inside their station
  const mine = $derived((void store.notes, myNotes()).filter(inSky).reverse());
  const replies = $derived((void store.notes, repliesToMe()));
  const unread = $derived(new Set((void store.seenReplies, unreadReplies()).map((n) => n.id)));
  const places = $derived(new Set(mine.map((n) => n.star)).size);
  const lights = $derived((void store.lit, mine.reduce((a, n) => a + lightsOn(n), 0)));
  const hue = $derived(pilotHue(me.name));

  // what you looked at is no longer new
  $effect(() => {
    if (tab === 'replies' && unread.size) {
      const t = setTimeout(markRepliesSeen, 1500);
      return () => clearTimeout(t);
    }
    if (tab === 'letters' && unreadLetterIds.size) {
      const ids = [...unreadLetterIds];
      const t = setTimeout(() => markSeen(ids), 1500);
      return () => clearTimeout(t);
    }
    if (tab === 'tags' && unreadTagIds.size) {
      const ids = [...unreadTagIds];
      const t = setTimeout(() => markSeen(ids), 1500);
      return () => clearTimeout(t);
    }
  });

  /** Read it in the note pop-up; the profile stays open behind it. */
  const openNote = (id: string) => (ui.openNote = id);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
</script>

<aside class="ppanel glass" aria-label="Your profile">
  <header class="topbar">
    <span class="kind">Your profile</span>
    <span class="acts">
    <button class="icon-btn gear" class:on={tab === 'settings'} onclick={() => (tab = tab === 'settings' ? 'mine' : 'settings')} aria-pressed={tab === 'settings'} aria-label="Settings" title="Settings">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>
    </button>
    <button class="icon-btn" onclick={() => (ui.profileOpen = false)} aria-label="Close">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
    </span>
  </header>

  <section class="me">
    <Avatar name={me.name} size={52} />
    <div class="id">
      <h1>{me.name}</h1>
      <p class="handle">@{me.handle}{me.place ? ` · ${me.place}` : ''}</p>
      <p class="sum">{plural(mine.length, 'note', 'notes')} · {plural(places, 'place', 'places')}{lights ? ` · ${plural(lights, 'light', 'lights')} left for you` : ''}</p>
    </div>
  </section>

  <Tabs.Root bind:value={tab} class="ptabs">
    <Tabs.List>
      <Tabs.Trigger value="mine">Notes</Tabs.Trigger>
      <Tabs.Trigger value="replies">Replies{#if unread.size}<span class="badge">{unread.size}</span>{/if}</Tabs.Trigger>
      <Tabs.Trigger value="tags">Tags{#if unreadTagIds.size}<span class="badge">{unreadTagIds.size}</span>{/if}</Tabs.Trigger>
      <Tabs.Trigger value="letters">Letters{#if unreadLetterIds.size}<span class="badge">{unreadLetterIds.size}</span>{/if}</Tabs.Trigger>
      <Tabs.Trigger value="stations">Stations{#if invites.length}<span class="badge">{invites.length}</span>{/if}</Tabs.Trigger>
    </Tabs.List>
  </Tabs.Root>

  <div class="list">
    {#if tab === 'replies'}
      {#each replies as r (r.id)}
        {@const p = noteById(r.parent!)}
        <button class="item" class:new={unread.has(r.id)} onclick={() => openNote(r.id)} in:arrive={{ glow: false }} out:leave>
          <span class="top"><Avatar name={r.author.name} size={22} /><span><strong>@{r.author.handle}</strong> replied · {timeAgo(r.at)}</span></span>
          <span class="text">{r.text}</span>
          {#if p}<span class="quote">On your note on {nameOf(p.star)}: “{p.text || 'removed note'}”</span>{/if}
        </button>
      {:else}
        <p class="empty">No replies yet. When someone answers one of your notes, it shows up here.</p>
      {/each}
    {:else if tab === 'tags'}
      {#each tags as n (n.id)}
        <button class="item" class:new={unreadTagIds.has(n.id)} onclick={() => openNote(n.id)} in:arrive={{ glow: false }} out:leave>
          <span class="top"><Avatar name={n.author.name} size={22} /><span><strong>@{n.author.handle}</strong> tagged you on {nameOf(n.star)} · {timeAgo(n.at)}</span></span>
          <span class="text">{n.text}</span>
        </button>
      {:else}
        <p class="empty">No tags yet. When someone writes @{me.handle} in a note or reply, it shows up here.</p>
      {/each}
    {:else if tab === 'letters'}
      {#if forMe.length}<p class="group">For you</p>{/if}
      {#each forMe as n (n.id)}
        {@const sealedL = isSealed(n)}
        <button class="item" class:new={unreadLetterIds.has(n.id)} onclick={() => openNote(n.id)} in:arrive={{ glow: false }} out:leave>
          <span class="top"><Avatar name={n.author.name} size={22} /><span><strong>@{n.author.handle}</strong> left you a letter on {nameOf(n.star)} · {timeAgo(n.at)}</span></span>
          {#if hasOpened(n)}<span class="text">{n.text}</span>
          {:else}<span class="state">{sealedL ? `Opens on ${formatDate(n.opensAt!)}` : 'Waiting for you. Fly there to open it.'}{n.private ? ' · private' : ''}</span>{/if}
        </button>
      {/each}
      {#if fromMe.length}<p class="group">You sent</p>{/if}
      {#each fromMe as n (n.id)}
        {@const to = n.to ? personById(n.to) : undefined}
        <button class="item" onclick={() => openNote(n.id)} in:arrive={{ glow: false }} out:leave>
          <span class="top"><span>To <strong>@{to?.handle ?? 'someone'}</strong> on {nameOf(n.star)} · {timeAgo(n.at)}{n.private ? ' · private' : ''}</span></span>
          {#if isSealed(n)}<span class="seal">Opens on {formatDate(n.opensAt!)}</span>{/if}
          <span class="text">{n.text}</span>
        </button>
      {/each}
      {#if !forMe.length && !fromMe.length}
        <p class="empty">No letters yet. A letter is left at a station for one of its members: choose "For someone" when you write on its board.</p>
      {/if}
    {:else if tab === 'stations'}
      {#if invites.length}<p class="group">Invited</p>{/if}
      {#each invites as s (s.id)}
        {@const by = personById(s.invites.find((i) => i.to === me.id)?.by ?? '')}
        <div class="item new inv" in:arrive={{ glow: false }} out:leave>
          <span class="top">{#if by}<Avatar name={by.name} size={22} />{/if}<span><strong>@{by?.handle ?? 'someone'}</strong> invited you to <strong>{s.name}</strong></span></span>
          <span class="state">{s.visibility === 'public' ? 'Public' : 'Private'} · {plural(s.members.length, 'member', 'members')} · near {nameOf(s.host)}</span>
          <span class="answer">
            <button class="btn btn-primary btn-sm" onclick={() => accept(s.id)}>Accept</button>
            <button class="btn btn-ghost btn-sm" onclick={() => declineInvite(s.id)}>Decline</button>
          </span>
        </div>
      {/each}
      {#if ours.length}<p class="group">Your stations</p>{/if}
      {#each ours as s (s.id)}
        <button class="item" onclick={() => selectBody(s.key)} in:arrive={{ glow: false }} out:leave>
          <span class="top"><i class="sdot" style="--c: hsl({s.look.hue} 75% 66%)"></i><strong>{s.name}</strong>{#if s.founder === me.id}<span class="mine-tag">founder</span>{/if}</span>
          <span class="state plain">{s.visibility === 'public' ? 'Public' : 'Private'} · {plural(s.members.length, 'member', 'members')} · near {nameOf(s.host)}</span>
        </button>
      {/each}
      {#if !invites.length && !ours.length}
        <p class="empty">You are not in any station yet. A station is a home for a group in the sky. Open any star, then About, to build one; or wait for an invite.</p>
      {/if}
    {:else if tab === 'mine'}
      {#each mine as n (n.id)}
        <button class="item" onclick={() => openNote(n.id)} in:arrive={{ glow: false }} out:leave>
          <span class="top"><span><strong>{nameOf(n.star)}</strong> · {timeAgo(n.at)}{n.parent ? ' · a reply' : ''}</span></span>
          {#if isSealed(n)}<span class="seal">Sealed until {formatDate(n.opensAt!)}</span>{/if}
          <span class="text">{n.text}</span>
        </button>
      {:else}
        <p class="empty">You have not left any notes yet. Pick a star, any star.</p>
      {/each}
    {:else}
      <div class="settings">
        <div class="set" style="--you: hsl({hue} 70% 72%)">
          <label for="sw-mine">
            <span class="sl"><i class="swatch"></i>Show my constellation</span>
            <small>Your notes joined in your colour, in the order you wrote them{places > 1 ? `: ${places} places so far` : ''}.</small>
          </label>
          <Switch.Root id="sw-mine" class="switch" checked={ui.layers.mine} onCheckedChange={(v) => (ui.layers.mine = v)}><Switch.Thumb class="thumb" /></Switch.Root>
        </div>
        <div class="set">
          <label for="sw-path">
            <span class="sl">Let others follow my path</span>
            <small>{store.sharePath ? 'Your page lists your notes, and anyone can fly through them in order.' : 'Your notes stay where you left them, but nobody can see them gathered.'}</small>
          </label>
          <Switch.Root id="sw-path" class="switch" checked={store.sharePath} onCheckedChange={setSharePath}><Switch.Thumb class="thumb" /></Switch.Root>
        </div>
        <button class="btn btn-ghost wide" onclick={() => openPerson(me.id)}>See your page as others do</button>
        <button class="btn btn-ghost wide out" onclick={() => { ui.profileOpen = false; signOut(); }}>Sign out</button>
      </div>
    {/if}
  </div>
</aside>

<style>
  .ppanel {
    position: fixed; top: 18px; right: 18px; bottom: 18px; width: 400px; z-index: 15; box-sizing: border-box;
    border-radius: 20px; display: flex; flex-direction: column; overflow: hidden;
    animation: slide 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  @keyframes slide { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
  .topbar { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px 0 24px; min-height: 52px; box-sizing: border-box; }
  .kind { font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-2); }
  .topbar .icon-btn { width: 38px; height: 38px; color: var(--text-2); }
  .acts { display: flex; gap: 4px; }
  .gear.on { color: var(--gold); background: rgba(243, 201, 122, 0.1); }

  .me { display: flex; align-items: center; gap: 16px; padding: 4px 24px 18px; }
  .id { min-width: 0; }
  h1 { margin: 0; font-family: var(--serif); font-size: 24px; font-weight: 700; letter-spacing: -0.04em; line-height: 1.15; color: #f7f4ec; overflow-wrap: anywhere; }
  .handle { margin: 6px 0 0; font-size: 12.5px; color: var(--text-3); }
  .sum { margin: 8px 0 0; font-size: 12px; color: var(--text-2); }

  /* Bits UI renders the tab list and triggers, so they are reached through the wrapper */
  :global(.ptabs [data-tabs-list]) { display: flex; gap: 0; padding: 0 12px; border-bottom: 1px solid var(--line); overflow-x: auto; scrollbar-width: none; }
  :global(.ptabs [data-tabs-trigger]) {
    display: inline-flex; align-items: center; gap: 5px; padding: 12px 8px; margin-bottom: -1px; font-size: 13px; flex: none;
    color: var(--text-3); border-bottom: 2px solid transparent; white-space: nowrap;
  }
  :global(.ptabs [data-tabs-trigger]:hover) { color: var(--text-2); }
  :global(.ptabs [data-tabs-trigger][data-state='active']) { color: var(--text); border-bottom-color: var(--gold); }
  .badge { background: var(--gold); color: #1a1408; border-radius: 999px; font-size: 10.5px; font-weight: 700; padding: 0 6px; line-height: 16px; }

  .list { flex: 1; overflow-y: auto; padding: 10px 12px 16px; overscroll-behavior: contain; scrollbar-width: thin; display: grid; align-content: start; gap: 2px; }
  .item { display: grid; gap: 6px; width: 100%; text-align: left; padding: 12px; border-radius: 14px; transition: background 0.15s; }
  .item:hover { background: rgba(255, 255, 255, 0.05); }
  .item.new { background: var(--gold-soft); }
  .top { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-3); min-width: 0; }
  .top strong { color: var(--text); font-weight: 600; }
  .text { font-size: 13px; color: var(--text); line-height: 1.55; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .quote { font-size: 11.5px; color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 6px 10px; border-radius: 8px; background: rgba(255, 255, 255, 0.035); }
  .seal { justify-self: start; font-size: 11px; color: var(--text-2); padding: 1px 8px; border-radius: 999px; border: 1px solid var(--line-strong); }
  .group { margin: 10px 12px 2px; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-3); }
  .state { font-size: 12.5px; color: var(--ice); }
  .state.plain { color: var(--text-3); }
  .inv { cursor: default; }
  .answer { display: flex; gap: 8px; margin-top: 2px; }
  .sdot { width: 9px; height: 9px; border-radius: 2px; rotate: 45deg; flex: none; background: var(--c); box-shadow: 0 0 8px var(--c); }
  .top strong + .mine-tag, .mine-tag { margin-left: auto; font-size: 10.5px; padding: 1px 8px; border-radius: 999px; color: var(--ice); background: rgba(143, 227, 255, 0.1); }
  .empty { color: var(--text-3); font-size: 13px; line-height: 1.6; padding: 18px 12px; margin: 0; }

  .settings { display: grid; gap: 10px; padding: 6px 4px; }
  .set { display: flex; align-items: center; gap: 14px; padding: 14px; border-radius: 14px; border: 1px solid var(--line); }
  .set label { flex: 1; display: grid; gap: 4px; cursor: pointer; }
  .sl { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text); font-weight: 550; }
  .swatch { width: 10px; height: 10px; border-radius: 50%; background: var(--you); box-shadow: 0 0 8px var(--you); }
  .set small { font-size: 11.5px; line-height: 1.5; color: var(--text-3); }
  .set :global(.switch) {
    position: relative; width: 36px; height: 20px; flex: none; border-radius: 999px; padding: 0;
    background: rgba(255, 255, 255, 0.12); border: 1px solid var(--line-strong); transition: background 0.18s, border-color 0.18s;
  }
  .set :global(.switch[data-state='checked']) { background: var(--gold); border-color: var(--gold); }
  .set :global(.switch:focus-visible) { outline: 2px solid var(--gold); outline-offset: 2px; }
  .set :global(.thumb) {
    position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #e9ecf5;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4); transition: transform 0.18s cubic-bezier(0.3, 0.7, 0.3, 1);
  }
  .set :global(.thumb[data-state='checked']) { transform: translateX(16px); background: #1a1408; }
  .wide { width: 100%; height: 40px; }
  .out { color: var(--text-3); margin-top: 6px; }
  .out:hover { color: var(--danger); }

  @media (max-width: 720px) {
    .ppanel { top: auto; left: 8px; right: 8px; bottom: 8px; width: auto; height: 78dvh; }
  }
</style>
