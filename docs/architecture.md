# Architecture

```
browser
  SvelteKit routes ── screens ── components (sk- classes)
        │                │
        │            state (.svelte.ts runes)
        │             │            │
        │        engine (three.js)  data (appwrite web SDK) ──► Appwrite Cloud
        │                                                     Auth · TablesDB · Storage · Realtime · Functions
  server (adapter-node on Appwrite Sites)
        └── share pages (SSR, link previews) ── server/ (node-appwrite, API key)
```

## Reads and writes
- **Reads** go straight from the browser to Appwrite with the person's session;
  row permissions decide what comes back.
- **Writes with rules** (a note, a reply, a letter, a report, joining a
  station, your profile) go through Appwrite Functions in `appwrite/functions/`. A function
  checks the limits in `src/lib/limits.ts` (shared source), sets the row's
  permissions and writes with the server key. People have no direct create
  permission on those tables, so a modified client cannot skip a rule.
  The Free plan's 5 functions are shared by the whole organization, so the
  writes are grouped by area into two (D-043): `notes` (notes, replies, links,
  reports) and `people`, which picks its area by the execution's path:
  `/profiles` (row id from the caller, handle checked and unique),
  `/stations` (found, invite, accept, decline, leave) and `/letters` (send,
  change, take back, and open on demand once its day has come). Each area keeps
  its own handler and store in its own folder; any other path answers 404.
- **Station membership** is rows in `station_members`, not Appwrite Teams
  (the Free plan allows 100 teams in all). A private station's rows carry read
  for each member's user role; Fn `people` at `/stations` rewrites them when
  someone joins or leaves.
- **Personal writes** without rules (watching a place) go straight from the
  browser to rows only that person can read and change.
- **The server key** (`node-appwrite`) is used only where no browser reaches:
  `src/lib/server/` (share pages), `appwrite/functions/` (each run's own key),
  `tests/permissions/` and `scripts/seed-develop.ts`. The last two act on the
  develop project with the key from the gitignored `.env.develop`; the seed
  writes sample people and notes (D-021) and refuses any other endpoint or project.

## The sky
The engine owns a three.js renderer and the universe data from `static/data/`.
Real stars and galaxies come from the catalogues; beyond them a seeded
generator makes the same sky for everyone. The engine emits events (arrived,
selected, speed, where, detail) and takes commands (fly to, fly home, stop,
follow, select, detail). Screens read engine events into runes state; nothing
in the engine reads Svelte.

Up means up: ArrowUp, a drag up on the sky and the thumb stick pushed up all
lift the nose (`engine/input.ts`). `flyHome()` sets the autopilot for the Sun
(H and the brand); `flyTo(key)` with the open place's key flies there (F).

The screens also ask the sky about places, through `SkySession`
(`state/sky.svelte.ts`), which answers safely before the sky has loaded:
- `describe(key)` gives a place's name as labels show it, its kind (real or
  generated star or galaxy, or station), constellation and distance from the Sun.
- `distanceTo(key)` gives the light years from the ship to a place, as it is
  now (re-read it as `where` changes to follow the ship).
- `somewhere(candidates?)` flies to a place picked from the keys given (those
  the sky knows, not where you are or already going) or, with none, an
  interesting named star or galaxy; null before the sky has loaded.
- `findPlaces(query)` searches named real stars and galaxies, ignoring case and
  accents: names that start with the query first, then names that contain it,
  brighter (as seen from the Sun) first within each; then stations the same way.
- `showLinks(lines)` draws dotted lines between places in the `--link` colour.
  The engine works each line out on the CPU every frame, in double precision
  relative to the camera, cut where it passes behind you and at the screen
  edge, and lays dots evenly on screen counted from an end, so they stay put
  as you fly and hold at any distance. The GPU only draws the dots
  (`engine/links.ts`).

The session also keeps the selected place, the place you are beside and the
places passed this visit (newest first, at most 20).

### Stations in the sky
`showStations(list)` gives the sky the stations a person may see (`StationMark`:
id, name, `beside` key, model, hue), replacing the last set; `[]` clears, and a
list given while the sky loads is placed once it has. The session keeps the
last list, like ships. A station whose `beside` the sky does not know (or that
is itself a station) is skipped. Its key `st:<id>` then works in every command
that takes a place key: `flyTo` (the autopilot stops beside it and sends
`arrive`), `select`, `placeName`, `describe` (kind `station`, no
constellation), `distanceTo`, `showLinks`, `somewhere`, and `findPlaces`, which
lists matching stations after the stars and galaxies. The engine knows `st:`
keys only by the list it was given; `data/places.ts` checks their form.
- **Where it sits** (`engine/stations.ts`): beside its place, at an offset that
  depends only on the id (FNV-1a of the id seeds the generator): a direction
  spread evenly over the sphere and a distance of 2 to 3 times the distance the
  autopilot stops from that place. So it is the same for everyone, never inside
  the star or where you stop at it, and stations at one star sit apart.
  Arriving at the star from any side leaves you nearer the star than the
  station.
- **Reach**: `NEAR_PC` (0.25 pc, about 0.8 ly) is shared with stars. Within it a
  station is labelled (`sk-starlabel sk-starlabel--station`, the dot and the
  name; it takes taps and Enter, star labels let taps through) and `where`
  names it instead of the star when it is also nearer than any star. The
  autopilot stops `STATION_ARRIVE_PC` (0.0004 pc) from it.
- **Models** (`engine/stationView.ts`, `engine/stationModel.ts`): each model is
  loaded from `/models/stations/<model>.glb` the first time a station using it
  comes within `STATION_DRAW_PC` (0.08 pc), then shared by every station that
  uses it (one cached promise per URL; each station clones the materials to
  lean them lightly towards its hue). Stations are drawn in a scene of their
  own between the universe and your ship, in units of a station's size
  (`STATION_SIZE_PC`, 0.00012 pc) with the camera at the eye, so depth is
  precise anywhere; the pass is off when none is near. A station turns slowly
  and is lit from its star. Tapping the model selects it as a place.

### Stations and letters on screen
`state/stations.svelte.ts` (`Stations`) reads every station a person may see
and their own member rows, pushes the stations to the sky with `showStations`
on each read (after found, accept, decline, leave, and a second after a
station or member row changes), and holds the invitations (with a few faces of
the people already in) and the stations you are in. `state/station.svelte.ts`
(`StationView`) is one open station: its people, the founder's invite search
(profile search, without the people already in) and Leave. A station's key
`st:<id>` opens like any place: `NotesPanel` shows the page's `StationPanel`
for it in place of a place's notes, so its board is the notes at `st:<id>`
through the same notes flow (Write, replies, links), and Write in this station
shows only when `canWriteAt(role)`. Found a station needs the place you are
nearest to be a star and not a station; it opens the new station's panel.
`state/letters.svelte.ts` (`Letters`) reads the letters for you and from you,
words them sealed (before their day), ready (on or after it, opened only at
their station) or opened, opens one there, and sends, changes or takes one
back; a draft keeps its letter id and photo across tries, like a note. Both
add their updates (an invitation, a letter whose day came or that waits) to
You's Updates through `Updates`' `more`, so they light the You dot.
Only the newest read applies (a read sequence: a guest read answering after
the signed-in one, or a live reread started before an answer, changes nothing),
and nothing that answers after sign-out is kept (an era). `Letters` keeps a
clock that reads the time each minute while signed in, so a letter turns ready
on screen on its day, and a draft's first day moves with it. A letter opens
only beside its station (`where.nearKey` is the station); one whose station
you can no longer reach opens in Letters. Below desktop the autopilot line is
left out while a panel is open (`state/banner.ts`), so it never covers a
panel's head or fields. On sign-out a private station's board closes.

Handing a station over (6.5 to 6.9, D-045): its keeper sees Hand over this
station at the foot of People once another member (not someone invited) is in
it (`StationView.canHandOver`). `StationView.handing` (`HandOver`) holds the
member search (`candidates`: members only, never you, by name or @handle, in
`HandOverPanel`), the one picked (asked first in a `ConfirmDialog`, primary)
and a refusal (`over-limit`: they keep the most stations already; Pick someone
else goes back to the picker). Done, the station's people and your stations are
read again and the toast says who keeps it. `Stations` notices a station you
were a member of at the last read and keep now (`handedYou`): the page shows the
station toast with Open, and You's Updates lists it (kind `station`) for this
visit only; after a reload nobody is left to name as the one who handed it.

Removed notes (3.10 to 3.13, D-045): a note whose writer deleted it after
others replied reads `removed` (`isRemoved` in `lib/note.ts`). `NotesSession`
keeps it where it sits (place, thread) as a removed card with its reply count;
its thread is titled Note on <place> and its foot says Replies are closed
(`ThreadView.closed`); Link does nothing on it, and a reply or link refused as
`removed` says so and closes the thread. `watchNotes`' `onRemoved` turns one
removed live. Updates leave out a removed note in a watched place. Your own
note has More (the dots), which asks to delete it (`askDelete`): it first reads
whether anyone else replied (`repliesToMany(ids, you)`), then the dialog says
it goes for good, or that its words (and photo) go and its replies stay,
showing how it will read. Deleted, it leaves its place and closes its thread;
removed, it stays as a removed card; the feed and Your notes follow
(`deleted`). There is no Report or other entry in More yet, and no way to
delete a single reply on screen (held for the More menu boards). You's Your
notes (`state/mine.svelte.ts`, `MyNotes`) lists your notes and your replies
together, newest first (`listNotesBy` and `listMyReplies`, each paged; nothing
shows older than what is still unread of either, and More reads on the list
holding the rest back): Your note on <place>, Your reply to <name> on <place>,
Your reply to a removed note on <place>. A reply whose note is gone, or under
a note of your own, is left out; a reply opens its note.

## Live updates
Realtime subscriptions on notes, replies and letters for the places and
stations on screen. A subscription is opened by `data/` and closed when its
screen goes.

Updates (`state/updates.svelte.ts`) listens to new notes, replies and links
while you are signed in. Other travellers (`state/travellers.svelte.ts`)
listen to presences while you fly signed in, and tell yours: positions go
straight to the sky (`engine/ships.ts` carries them on, `engine/shipTags.ts`
tags the closest 12); only the ids of those flying enter runes state, for the
Follow ship button. Following is the autopilot chasing the ship, then riding
along a little behind it; steering, the throttle, Stop, flying to a place or
opening one lets go.

## Frame time
`engine/detail.ts` smooths each frame's length. Slower than about 45 frames a
second for 2 s lowers the pixel ratio a step (1, 0.8, 0.65, 0.5 of the
device's, itself at most 2); quicker than about 58 for 6 s raises it a step.
A step down that leaves frames no quicker (a device capped at 30 frames a
second) is undone and not tried again; a step up that is slow again within
10 s is not tried again either, so detail settles rather than see-saws.

**The detail setting** (`setDetail(mode)` on the engine and `SkySession`):
Auto is the governor above; Low pins the lowest step (0.5); High pins full
detail (the device's pixel ratio, at most 2) whatever the frame time. Changing
back to Auto starts the governor afresh from the step it is at. The session
remembers the setting on the device (`syokspace:detail`) and gives it to the
engine before it starts.

**A software renderer** (no GPU: GitHub's CI runners, some devices). Before
making its renderer the engine reads the WebGL renderer's name from a
throwaway context (`UNMASKED_RENDERER_WEBGL` through
`WEBGL_debug_renderer_info`, else `RENDERER`). SwiftShader, llvmpipe, softpipe,
"Software" or Microsoft Basic Render means the CPU draws every pixel, on the
cores the page needs for taps and layout. Then the renderer is made without
multisampling, Auto starts at the lowest step, and in Auto and Low frames are
capped at `SOFTWARE_FPS` (20 a second: two display frames in three are left to
the page; each frame steps up to 0.1 s so flight keeps its pace). High lifts
the cap: it is a choice to spend the CPU. `softwareRenderer()` (and
`SkySession.software`) says whether one was found.

The engine sends a `detail` event once its renderer is made and on every
change of scale or setting: `{ scale, frameMs, mode, software }`.

## Sound
Music and effects are off until the person turns them on, each remembered on
the device (`syokspace:music`, `syokspace:sound`, through `state/device.ts`),
and neither makes a sound or an audio context before a tap or key.
- **Music** (`state/music.svelte.ts`): four calm tracks from `static/audio/`,
  one after another; `title` and `author` name the current one (credits in
  `docs/credits/music.md`), `next()` skips to the next.
- **Effects** (`state/sound.svelte.ts`, synthesised in `audio/synth.ts` with
  Web Audio, no files): a soft engine hum from filtered noise that follows how
  hard the engines push and the boost, silent at rest; a chime when the
  autopilot arrives; a sparkle when a note is posted (`posted()`). The engine
  only reports: its `flight` event carries `thrust` (0..1, the autopilot's push
  included) and `boost`, and `arrive` says it arrived. `SkySession` passes them
  to `sky.effects` (the page sets it to the `Sound`). A hidden tab suspends the
  effects' audio context.
- **Mute** (M; `Mute` in `state/music.svelte.ts`): silences music and effects
  together without turning either off, and is remembered
  (`syokspace:muted`). Music and Sound each take the page's one `Mute`;
  unmuting is a key press, so both may sound again at once.

## Settings and keys
Settings (9.1) is a side panel, like You, opened from the gear in the top bar
beside You, for guests too. Its steps (Controls, Credits, Watched places) are
the same side panel with Back (`Side` `{ kind: 'settings', step }` in
`state/panels.svelte.ts`); Your profile (9.3) and Delete my account (9.5) are
dialogs over it.
- **Sound**: Music with the track and Next (`NowPlaying`, only while Music is
  on), Sound effects, and on desktop a line that M mutes all. While all sound
  is muted (remembered), a Muted line with Unmute comes first, and the top
  bar's sound button shows muted and unmutes on a tap; otherwise it turns Music
  on and off. Phones have no top bar sound button, so Settings is their way back.
- **You** (signed in only): your profile with Edit (`ProfileDialog` with
  `edit`, saving through `Session.saveProfile`; a taken handle is said on the
  handle field), your ship (by name, opens nothing until the hangar), Watched
  places, Sign out and Delete my account. A guest gets a Sign in row instead.
- **Watched places** (`state/watched.svelte.ts`): read afresh each time the
  step opens (`listWatchedPlaces`, names from the sky's `describe`), searched
  on the device, each with Stop watching (`unwatch`); a stop also clears the
  place panel's bell (`Watching.forget`).
- **Delete my account** (`state/deleting.svelte.ts`): what goes and what
  stays, then your handle typed. A station you keep that another member is in
  is handed over first (D-045): on open the page reads who is in your stations
  (`Stations.loadFellows`, `Stations.kept`), and step 1 lists those under Hand
  over first (each row opens that station at People with its hand over) and
  those only you are in under Closes; Continue waits (`DeleteAccount.blocked`,
  a `Button` `reason`) until none is left. The server's `hand-over-first`
  refusal is the backstop: `Session.handOverFirst` keeps its station ids, the
  list adds them and the flow goes back to step 1. Your ship leaves the sky first; `Session.deleteAccount` signs
  out locally on success. A run cut short says it may have gone and Delete
  tries again; a retry refused as signed out counts as done (`data/account.ts`).
  Before it runs, `Session` marks the delete on the device
  (`syokspace:deleting:<user id>`) and clears the mark once done. Signed in
  again with the mark and no profile (a run cut after the profile went),
  `Session.unfinishedDelete` is set and a Finish deleting your account dialog
  (one step, no handle; or Sign out) shows in place of Who is flying?.
- **Display**: Detail (`sky.setDetail`, Auto/Low/High; a line says when Auto
  stays low on a software renderer), and two switches remembered on the device
  for when you arrive (`DisplayPrefs` in `state/settings.svelte.ts`:
  `syokspace:links-on-arrive`, default on; `syokspace:mine-on-arrive`, default
  off, signed in only). Nothing reads them yet.
- **Help**: Controls (opens on the tab for the input used last, else a coarse
  pointer opens Touch) and Credits, typed in `src/lib/credits.ts` from
  `docs/credits/` (a test fails if a row in those docs is missing). Each
  licence links to its text (`licenceHref`); the models and the HYG star files
  say they were converted for the web, as CC BY and CC BY-SA ask.
- **Keys** (`src/lib/keys.ts`): F flies to the open place (none when you are
  beside it), H home to the Sun, M mutes all (with a toast), / and Cmd/Ctrl+K
  go to search. None fires while typing in a field, on a held key, with Shift
  (bar /) or Alt, while a modal dialog is open (`modalOpen`) or before the sky
  is flying; the search field's own / and Cmd/Ctrl+K take the same guards. The brand stays a link
  home for no-JS and flies home on a plain click. Fly here in the place and
  station panel feet does what F does.

## Photos
Picked on the device, checked (one per note or letter, up to 10 MB, jpg, png,
webp, heic), shrunk to 1600px on the long side, then uploaded to the `photos`
bucket. The bucket enforces 10 MB and the extensions; the function that writes
the note checks the file belongs to the writer and sets its read permission to
match the note. Replies have no photo column.
