# Data model

Appwrite database `syokspace`. Schema as code in `appwrite/`. Every table uses
row security. "Fn" means the row is written by an Appwrite Function with the
server key; people have no create permission on that table.

Places are keys: `star:<hip>` (a star with no HIP number: `star:<designation>`, its Gliese/CNS name, else HD, else HYG id, e.g. `star:gl406`), `gal:<id>` (`gal:mw` the Milky Way), `gen:s<level>.<cx>.<cy>.<cz>.<i>` or `gen:g<cx>.<cy>.<cz>.<i>` (generated star or galaxy), `st:<stationId>`. One parser: `src/lib/engine/places.ts` for the sky, `src/lib/data/places.ts` adds stations,
up to 64 characters (`PLACE_KEY_MAX` in `src/lib/limits.ts`). Every column ending in `Id`
holds an Appwrite id (36). Times are datetime columns.

## Tables

| Table | Columns | Written by | Read by |
|---|---|---|---|
| `profiles` (row id = user id) | handle (3 to 20, a-z 0-9 _, unique), name (40), hue (0 to 359), ship (32), showPath | Fn `profiles` | any |
| `notes` (row id made by the app, once per draft) | authorId, place (64), placeName (80), text (280), photoId?, editedAt? | Fn `notes` | any (public place); station members (private station) |
| `replies` | noteId, authorId, text (280) | Fn `notes` | same as its note |
| `links` (row id fixed by what it joins, below) | fromNoteId, toNoteId? or toPlace? (64), authorId | Fn `notes` | same as the from note |
| `stations` | name (40), place (64), model (32), hue, visibility (public, private), founderId | Fn `stations` | any (public); members (private) |
| `station_members` | stationId, userId, role (founder, member), joinedAt | Fn `stations` | members of that station |
| `letters` (envelope) | stationId, fromId, toId, opensAt, openedAt? | Fn `letters` | writer and recipient |
| `letter_bodies` | letterId, text (1000), photoId? | Fn `letters` | writer; recipient once opened (Fn `letters` on its schedule adds the read) |
| `watches` | place (64) | the person | the person |
| `reports` | targetType (note, reply), targetId, reporterId, reason (280) | Fn `notes` | admins (user label `admin`) |

Station members are rows in `station_members` (up to 30, checked by Fn
`stations`), not Appwrite Teams: the Free plan allows 100 teams in all. A
private station's rows (its station row, its member rows and its notes) carry
`read` for `Role.user(<id>)` of each member; when someone joins or leaves, Fn
`stations` rewrites those permissions. Letters stay readable by their writer
and recipient only. Admins are a user label, so
the schema holds no teams at all.

## Reading for Find

Find reads with what is already allowed (read `any` on profiles and public
notes); it adds one index.

| Read | Query | Index |
|---|---|---|
| People by handle (`searchProfiles`) | `startsWith('handle', q)`, q lowercased, `@` dropped | `handle_unique` |
| People by name (`searchProfiles`) | `search('name', q)`, from 3 characters | `name_search` (fulltext on `name`) |
| Recent notes (`listRecentNotes`) | all notes, `orderDesc('$createdAt')`, a page at a time | Appwrite's own on `$createdAt` |
| Notes at many places (`countNotesAt`) | `equal('place', [50 at most])`, `select(['place'])` | `by_place` |

Handle matches come first, then name matches, each person once. The name
search matches whole words and the start of a word, in any case ("tan",
"Rey", "mar" find Mei Lin Tan, Daniel Reyes, Leo Marsh); it does not match
inside a word. A count of notes at a place counts only notes you may read.

## Reading for Updates

You, Updates (5.2) reads with what is already allowed; it adds no index.
Each read takes the newest 30 (`UPDATES_READ`), the ids 50 at a time.

| Read | Query | Index |
|---|---|---|
| Your notes (`listNotesBy`) | `equal('authorId', you)`, newest first, 100 | `by_author` |
| Replies to them (`repliesToMany`) | `equal('noteId', [50 at most])`, newest first | `by_note` |
| Links to them (`linksToMany`) | `equal('toNoteId', [50 at most])`, newest first | `by_to_note` |
| New notes where you watch (`notesAtMany`) | `equal('place', [50 at most])`, newest first | `by_place` |

Your own replies, links and notes are left out in the read
(`notEqual('authorId', you)`), so they never crowd out others'. While you fly, new rows in
notes, replies and links arrive live and read Updates again after 1.5 s.
When you last looked is kept in the browser (`syokspace:updates-seen:<id>`);
anything newer lights the dot on You.

## Presence (other travellers)

Not a table: Appwrite Presences. Someone signed in and flying keeps one
presence, its id their user id, status `flying`, metadata `{ p, v }` (where
their ship is, parsecs from the Sun, and its velocity, parsecs a second),
read `Role.users()`. It is sent over the live connection
(`realtime.upsertPresence`), so it goes when the tab closes; signing out
deletes it first. It is told every 2 s while the ship moves and every 15 s
while it holds still; others carry each ship on from its last report and drop
it after 45 s unheard.

Appwrite gives guests no presence read or write, so guests neither see nor
show ships. Names and colours come from `profiles`, never from the presence.
Checked on develop by `tests/permissions/presences.test.ts`.

## Functions

The Free plan allows 1 database, 3 buckets and 5 functions. The rule-bound
writes are grouped into four functions, one per area, leaving one spare.
Nothing a person writes for themselves carries their own id as a column the
client sets: a row's owner is its permissions, or the function sets the id
from the caller.

| Function | Does | Was |
|---|---|---|
| `notes` | leave a note, reply, link two notes or a note and a place, report a note or a reply | post-note, post-reply, post-link, report |
| `stations` | found a station, join, leave, rewrite member permissions | station |
| `letters` | send a letter; on a schedule, open letters whose time has come | post-letter, open-letters |
| `profiles` | create and change your profile: row id is the caller's id, handle checked (3 to 20, a-z 0-9 _) and unique | (new) |

## Bucket

| Bucket | Max size | Extensions | Read |
|---|---|---|---|
| `photos` | 10 MB | jpg, jpeg, png, webp, heic | matches its note or letter |

Encryption and antivirus on. A photo is written by the person (create
permission for users) and attached by the function, which refuses a file the
writer does not own or one already attached. An upload made with a session and
no permissions gets read, update and delete for its uploader alone; Fn `notes`
reads `delete("user:<caller>")` on the file as "yours". Attaching replaces the
file's permissions with `read("any")` only, so an attached photo has no delete
right left and a second attach is refused.

## Limits (src/lib/limits.ts)

| Limit | Value |
|---|---|
| Note and reply length | 280 characters |
| Notes a day | 5 |
| Links from one note | 3 |
| Place name on a note | 80 characters |
| Place key | 64 characters |
| Photos per note or letter | 1 |
| Photo size | 10 MB |
| Photo long side after shrinking | 1600 px |
| Letter length | 1000 characters |
| Station members | 30 |
| Places one person watches | 100 (checked in the app only: Appwrite cannot count a person's rows; all are read at once) |

## Status
Schema written in `appwrite/appwrite.config.json` and held to this page and
`src/lib/limits.ts` by `src/lib/data/schema.test.ts`. Tables and the bucket
were pushed to the Appwrite project on 2026-12-06 and match the config; the
`name_search` index on `profiles` (Find) was pushed to develop the same day.

Fn `profiles` is written (`appwrite/functions/profiles/`, runtime `node-24`,
TypeScript run as it is with its types stripped, no build step) and listed in
the config, but not yet deployed: deploying needs the user's approval
(`appwrite/README.md`). It runs only for signed-in people (`execute: users`),
takes the caller from `x-appwrite-user-id`, never the body, and its key may
only read and write rows. A new profile row gets no row permissions: the
table's `read("any")` lets anyone read it, and nobody can update or delete it
except through the function.

Fn `notes` is written (`appwrite/functions/notes/`, the same layout and runtime
as `profiles`) and listed in the config, but not yet deployed. It runs only for
signed-in people, takes the author from `x-appwrite-user-id`, and its key may
read and write rows and files. In M3 it leaves notes, replies and links on sky
places only (a `st:` key is refused). Every row it writes carries
`read("any")` and nothing else, so nobody can change or delete it directly.
Notes a day is a rolling 24 hours; past it the function answers 429 with
`nextAt`, when the oldest of those notes turns 24 hours old. A link is refused
when it is already there, or the other note already links back (409), and past
3 from one note (429). Reports come later. The other two functions come with
their milestones.

### Writing a note

The app makes the note's id (`newNoteId()`, an Appwrite id) once per draft and
sends it with every try of that draft. Fn `notes` writes in this order:

1. Check the request, the note id included.
2. A note with that id already there: the caller's is handed back with its
   link as a success, writing nothing; someone else's is refused (403).
3. Notes a day, then the photo (yours, or one made public for this same draft
   by an earlier try), then the linked note.
4. Write the link row, if any.
5. Make the photo public: `read("any")` only, renamed
   `note-<noteId>-by-<userId>.jpg` so a later try of the same draft knows it.
6. Write the note row under the note id: the note is always written last.
7. Count the caller's notes in the last 24 hours again. If parallel runs took
   this note past 5 (oldest first), it is deleted, the rest is taken back and
   the answer is 429 with `nextAt`.

On any failure before the note is there, the run takes back what it wrote,
newest first: the link row is deleted and the photo gets its name and rights
back. A run killed at the timeout leaves no note, at most a link row from a
note that does not exist and a photo made public; sending the same draft again
reuses both and writes the note. Readers never break on such a link: "Linked
here" leaves out a link whose note is not there.

### Link row ids

A link row's id is fixed by what it joins, so a duplicate, or a link back the
other way, collides in Appwrite itself (409 on create) instead of in a check
two runs can pass at once:

- note to note: `n` and the first 35 hex characters of the SHA-256 of the two
  note ids, sorted and joined with `|` (the same id whichever way round);
- note to place: `p` and the first 35 hex characters of the SHA-256 of
  `<fromNoteId>|<place>`.

A collision is refused as `linked` (409), except when a try of the same draft
finds the link row its earlier try wrote (same from note, same author, no note
yet): that row is reused. After writing a link, Fn `notes` counts the links
from that note again; one that parallel runs took past 3 (oldest first) is
deleted and refused (429).

## Sample data (develop only)

Decision D-021: the develop project holds sample travellers so Find, recent
notes and places have something to show. `npm run seed:develop` writes them
(`scripts/seed-develop.ts`, content in `scripts/sample-travellers.ts`) with
the server key from `.env.develop`, and refuses any project but develop
(`6b14b7ea001781a2325a`) and any endpoint but
`https://sgp.cloud.appwrite.io/v1`.

- 8 users with ids `sample-<handle>`, the user label `sample`, a name and no
  email, phone or password, so nobody can sign in as them.
- Their `profiles` rows (row id = user id, no row permissions, as Fn
  `profiles` writes them), `$createdAt` 16 to 48 days back ("flying since").
- 40 notes (`sample-n01` to `sample-n40`) on named stars and galaxies, keys
  and names from `static/data`, 13 replies (`sample-r01`...) and 10 links
  (ids fixed by what they join, as Fn `notes` makes them), all `read("any")`
  only, `$createdAt` spread over the last two weeks (a server key may set it).

Before writing anything it checks that all it would touch is its own, and
stops, naming what it found, if not: a user with a sample id who lacks the
`sample` label (a client can pick its own user id), a sample handle someone
else holds, or a row under a sample id that no sample user wrote (Fn `notes`
takes any valid note id from the app). Every id is fixed, so running it again
changes the same rows in place and moves their times to the new run.

`npm run seed:develop -- --remove` takes only users labelled `sample` whose
id starts with `sample-` and is one the seed makes; it deletes the links,
replies and notes they wrote and their profiles, then the users. Replies or links other people made to a
sample note stay (a link to a missing note is skipped by readers).
`scripts/seed-develop.test.ts` holds the sample to the app's rules (profile
and note checks, places the sky knows, notes a day, links per note).
