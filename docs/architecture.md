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
  The Free plan allows 5 functions, so there is one per area: `notes` (notes,
  replies, links, reports), `stations` (found, join, leave), `letters` (send,
  and on a schedule open the letters whose time has come) and `profiles` (row
  id from the caller, handle checked and unique).
- **Station membership** is rows in `station_members`, not Appwrite Teams
  (the Free plan allows 100 teams in all). A private station's rows carry read
  for each member's user role; `stations` rewrites them when someone joins or
  leaves.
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
  generated star or galaxy), constellation and distance from the Sun.
- `distanceTo(key)` gives the light years from the ship to a place, as it is
  now (re-read it as `where` changes to follow the ship).
- `somewhere(candidates?)` flies to a place picked from the keys given (those
  the sky knows, not where you are or already going) or, with none, an
  interesting named star or galaxy; null before the sky has loaded.
- `findPlaces(query)` searches named real stars and galaxies, ignoring case and
  accents: names that start with the query first, then names that contain it,
  brighter (as seen from the Sun) first within each.
- `showLinks(lines)` draws dotted lines between places in the `--link` colour.
  The engine works each line out on the CPU every frame, in double precision
  relative to the camera, cut where it passes behind you and at the screen
  edge, and lays dots evenly on screen counted from an end, so they stay put
  as you fly and hold at any distance. The GPU only draws the dots
  (`engine/links.ts`).

The session also keeps the selected place, the place you are beside and the
places passed this visit (newest first, at most 20).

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
