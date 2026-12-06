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
selected, speed, where) and takes commands (fly to, stop, follow, select).
Screens read engine events into runes state; nothing in the engine reads Svelte.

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
10 s is not tried again either, so detail settles rather than see-saws. The
engine reports each change as a `detail` event.

## Photos
Picked on the device, checked (one per note or letter, up to 10 MB, jpg, png,
webp, heic), shrunk to 1600px on the long side, then uploaded to the `photos`
bucket. The bucket enforces 10 MB and the extensions; the function that writes
the note checks the file belongs to the writer and sets its read permission to
match the note. Replies have no photo column.
