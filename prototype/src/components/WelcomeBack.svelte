<script lang="ts">
  // Shown once per visit: what is waiting for you since last time (replies, notes that
  // opened, new notes where you watch, a memory from this day) and tonight's note.
  import { fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { ui, goToNote, nameOf, world, selectBody, flyTo, toast } from '../lib/ui.svelte';
  import { store, previousVisit, unreadReplies, openedSinceLastVisit, watchedPlaces, onThisDay, tonightsNote, timeAgo, span, unreadTags, isSealed, formatDate, lettersForMe, hasOpened, readableText, type Note } from '../lib/notes.svelte';
  import Avatar from './Avatar.svelte';
  import { journey } from '../lib/journey.svelte';
  import { stations, pendingInvites, acceptInvite, declineInvite, myStations, gatheringNow, nextGathering, type Station } from '../lib/stations.svelte';
  import { personById } from '../lib/notes.svelte';

  let open = $state(false);
  let snap = $state<{
    replies: Note[]; tags: Note[]; letters: Note[]; opened: Note[]; watched: { key: string; fresh: Note[] }[];
    memories: { note: Note; label: string }[]; tonight?: Note; invites: Station[]; gatherings: { s: Station; now: boolean; at: number }[];
  } | null>(null);

  // wait for the sky (and the first-visit intro) before saying hello
  $effect(() => {
    if (open || snap || !store.ready || ui.intro) return;
    const t = setTimeout(() => {
      snap = {
        replies: unreadReplies().slice(0, 3),
        tags: unreadTags().slice(0, 3),
        letters: lettersForMe().filter((n) => !hasOpened(n)).slice(0, 3),
        opened: openedSinceLastVisit(),
        watched: watchedPlaces().filter((w) => w.fresh.length).slice(0, 4),
        memories: onThisDay().slice(0, 2),
        tonight: tonightsNote(),
        invites: pendingInvites(),
        gatherings: myStations().flatMap((s): { s: Station; now: boolean; at: number }[] => {
          const g = gatheringNow(s);
          if (g) return [{ s, now: true, at: g.at }];
          const n = nextGathering(s);
          return n && n.at - Date.now() < 86400_000 ? [{ s, now: false, at: n.at }] : [];
        }),
      };
      open = true;
    }, 1600);
    return () => clearTimeout(t);
  });

  const back = previousVisit > 0;
  // a journey uses the same space at the top; the welcome has done its job by then
  $effect(() => { if (journey.now) open = false; });
  const replyCount = $derived(snap ? unreadReplies().length : 0);
  const tagCount = $derived(snap ? unreadTags().length : 0);
  // answered here or elsewhere: an invite leaves the list
  const invitesNow = $derived(snap ? (void stations.list, snap.invites.filter((s) => pendingInvites().some((x) => x.id === s.id))) : []);
  function accept(s: Station) { acceptInvite(s.id); toast(`You joined ${s.name}.`); open = false; selectBody(s.key); }
  const anything = $derived(!!snap && (snap.invites.length || snap.gatherings.length || snap.replies.length || snap.tags.length || snap.letters.length || snap.opened.length || snap.watched.length || snap.memories.length));

  function toNote(n: Note) { open = false; goToNote(n.id, n.star); }
  function toPlace(key: string) {
    open = false;
    if (world.engine?.isAt(key)) { selectBody(key); return; }
    selectBody(null);
    flyTo(key);
  }
</script>

{#if open && snap}
  <aside class="welcome glass" transition:fly={{ y: -10, duration: 320, easing: cubicOut }} aria-label="While you were away">
    <header>
      <div>
        <h2>{back && anything ? 'While you were away' : back ? 'Welcome back' : 'Tonight in the sky'}</h2>
        {#if back}<p class="sub">Last here {timeAgo(previousVisit) === 'just now' ? 'a moment ago' : `${timeAgo(previousVisit)} ago`}</p>{/if}
      </div>
      <button class="icon-btn x" onclick={() => (open = false)} aria-label="Close">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>

    <div class="body">
      {#each invitesNow as s (s.id)}
        {@const by = personById(s.invites.find((i) => i.to === store.me?.id)?.by ?? '')}
        <section>
          <h3><i class="dot invite"></i>@{by?.handle ?? 'someone'} invited you to {s.name}</h3>
          <div class="ask">
            <span>A {s.visibility} station of {s.members.length}, near {nameOf(s.host)}.</span>
            <button class="btn btn-primary btn-sm" onclick={() => accept(s)}>Accept</button>
            <button class="btn btn-ghost btn-sm" onclick={() => declineInvite(s.id)}>Decline</button>
          </div>
        </section>
      {/each}
      {#each snap.gatherings as g (g.s.id)}
        <section>
          <h3><i class="dot invite"></i>{g.now ? `Gathering now at ${g.s.name}` : `Gathering at ${g.s.name}`}</h3>
          <button class="row" onclick={() => toPlace(g.s.key)}>
            <span>{g.now ? 'Members are there now. Fly over to see them.' : `Starts ${new Date(g.at).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}.`}</span>
          </button>
        </section>
      {/each}
      {#if snap.replies.length}
        <section>
          <h3><i class="dot reply"></i>{replyCount} new {replyCount === 1 ? 'reply' : 'replies'} to your notes</h3>
          {#each snap.replies as r (r.id)}
            <button class="row" onclick={() => toNote(r)}>
              <Avatar name={r.author.name} size={20} />
              <span><strong>@{r.author.handle}</strong> on {nameOf(r.star)}: “{r.text}”</span>
            </button>
          {/each}
        </section>
      {/if}

      {#if snap.letters.length}
        <section>
          <h3><i class="dot letter"></i>{snap.letters.length === 1 ? 'A letter is waiting for you' : `${snap.letters.length} letters are waiting for you`}</h3>
          {#each snap.letters as l (l.id)}
            <button class="row" onclick={() => toPlace(l.star)}>
              <Avatar name={l.author.name} size={20} />
              <span><strong>@{l.author.handle}</strong> left it on {nameOf(l.star)}{isSealed(l) ? ` · opens ${formatDate(l.opensAt!)}` : ' · fly there to open it'}</span>
            </button>
          {/each}
        </section>
      {/if}

      {#if snap.tags.length}
        <section>
          <h3><i class="dot tag"></i>{tagCount === 1 ? 'Someone tagged you' : `${tagCount} people tagged you`}</h3>
          {#each snap.tags as t (t.id)}
            <button class="row" onclick={() => { open = false; ui.openNote = t.id; }}>
              <Avatar name={t.author.name} size={20} />
              <span><strong>@{t.author.handle}</strong> on {nameOf(t.star)}: “{t.text}”</span>
            </button>
          {/each}
        </section>
      {/if}

      {#each snap.opened as n (n.id)}
        <section>
          <h3><i class="dot sealed"></i>A note of yours opened</h3>
          <button class="row" onclick={() => toNote(n)}>
            <span>On <strong>{nameOf(n.star)}</strong>, sealed {span(n.opensAt! - n.at)} ago: “{n.text}”</span>
          </button>
        </section>
      {/each}

      {#if snap.watched.length}
        <section>
          <h3><i class="dot watch"></i>Places you watch</h3>
          {#each snap.watched as w (w.key)}
            <button class="row" onclick={() => toPlace(w.key)}>
              <span><strong>{w.fresh.length} new</strong> on {nameOf(w.key)} · latest “{readableText(w.fresh[0]) ?? 'a letter'}”</span>
            </button>
          {/each}
        </section>
      {/if}

      {#each snap.memories as m (m.note.id)}
        <section>
          <h3><i class="dot memory"></i>{m.label}</h3>
          <button class="row" onclick={() => toNote(m.note)}>
            <span>You wrote on <strong>{nameOf(m.note.star)}</strong>: “{m.note.text}”</span>
          </button>
        </section>
      {/each}

      {#if snap.tonight}
        {@const t = snap.tonight}
        <section class="tonight">
          <h3>
            <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" fill="var(--gold)"/></svg>
            Tonight's note
          </h3>
          <blockquote>“{t.text}”</blockquote>
          <div class="by">
            <Avatar name={t.author.name} size={20} />
            <span>@{t.author.handle} · {nameOf(t.star)}</span>
            <button class="btn btn-primary btn-sm" onclick={() => toNote(t)}>Take me there</button>
          </div>
          <p class="fine">One note a day, chosen from anywhere in the universe. Everyone sees the same one.</p>
        </section>
      {/if}
    </div>
  </aside>
{/if}

<style>
  .welcome {
    position: fixed; top: 76px; left: 18px; z-index: 14; width: 340px; max-width: calc(100vw - 36px); box-sizing: border-box;
    max-height: calc(100vh - 380px); min-height: 0; display: flex; flex-direction: column; border-radius: 18px; overflow: hidden;
  }
  header { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 14px 10px 10px 16px; border-bottom: 1px solid var(--line); }
  h2 { margin: 0; font-size: 14px; font-weight: 700; letter-spacing: -0.01em; }
  .sub { margin: 2px 0 0; font-size: 11.5px; color: var(--text-3); }
  .x { width: 30px; height: 30px; color: var(--text-3); flex: none; }
  .body { overflow-y: auto; padding: 4px 8px 10px; scrollbar-width: thin; }
  section { padding: 10px 8px 4px; }
  section + section { border-top: 1px solid var(--line); }
  h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-2); font-weight: 600; }
  .dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
  .dot.reply { background: var(--reply); box-shadow: 0 0 8px var(--reply); }
  .dot.letter { background: #d9c8ff; box-shadow: 0 0 8px #d9c8ff; }
  .dot.invite { background: var(--ice); box-shadow: 0 0 8px var(--ice); border-radius: 2px; rotate: 45deg; }
  .ask { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 2px 8px 4px; font-size: 12.5px; color: var(--text-3); }
  .ask span { flex: 1 1 100%; }
  .dot.tag { background: var(--ice); box-shadow: 0 0 8px var(--ice); }
  .dot.watch { background: #fff; box-shadow: 0 0 8px rgba(255, 255, 255, 0.7); }
  .dot.sealed { background: #c4c9dc; }
  .dot.memory { background: var(--gold); box-shadow: 0 0 8px var(--gold); }
  .row {
    display: flex; align-items: flex-start; gap: 8px; width: 100%; text-align: left; padding: 7px 8px; margin: 0 -8px; border-radius: 10px;
    font-size: 12.5px; line-height: 1.45; color: var(--text-2); box-sizing: content-box;
  }
  .row:hover { background: rgba(255, 255, 255, 0.05); }
  .row span { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-width: 0; }
  .row strong { color: var(--text); font-weight: 600; }
  .tonight blockquote { margin: 2px 0 10px; font-size: 13.5px; line-height: 1.55; color: var(--text); }
  .by { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-3); }
  .by span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .by .btn { flex: none; }
  .fine { margin: 10px 0 2px; font-size: 11px; color: var(--text-3); }
  @media (max-width: 720px) {
    .welcome { top: 70px; left: 10px; right: 10px; width: auto; max-width: none; max-height: 46vh; }
  }
</style>
