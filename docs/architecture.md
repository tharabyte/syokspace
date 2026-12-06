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

## The sky
The engine owns a three.js renderer and the universe data from `static/data/`.
Real stars and galaxies come from the catalogues; beyond them a seeded
generator makes the same sky for everyone. The engine emits events (arrived,
selected, speed, where) and takes commands (fly to, stop, follow, select).
Screens read engine events into runes state; nothing in the engine reads Svelte.

## Live updates
Realtime subscriptions on notes, replies and letters for the places and
stations on screen. A subscription is opened by `data/` and closed when its
screen goes.

## Photos
Picked on the device, checked (one per note or letter, up to 10 MB, jpg, png,
webp, heic), shrunk to 1600px on the long side, then uploaded to the `photos`
bucket. The bucket enforces 10 MB and the extensions; the function that writes
the note checks the file belongs to the writer and sets its read permission to
match the note. Replies have no photo column.
