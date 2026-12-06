# Data model

Appwrite database `syokspace`. Schema as code in `appwrite/`. Every table uses
row security. "Fn" means the row is written by an Appwrite Function with the
server key; people have no create permission on that table.

Places are keys: `star:<hip>` (a star with no HIP number: `star:<designation>`, its Gliese/CNS name, else HD, else HYG id, e.g. `star:gl406`), `gal:<id>` (`gal:mw` the Milky Way), `gen:s<level>.<cx>.<cy>.<cz>.<i>` or `gen:g<cx>.<cy>.<cz>.<i>` (generated star or galaxy), `st:<stationId>`. One parser: `src/lib/engine/places.ts` for the sky, `src/lib/data/places.ts` adds stations,
up to 64 characters (`src/lib/data/places.ts`). Every column ending in `Id`
holds an Appwrite id (36). Times are datetime columns.

## Tables

| Table | Columns | Written by | Read by |
|---|---|---|---|
| `profiles` (row id = user id) | handle (3 to 20, a-z 0-9 _, unique), name (40), hue (0 to 359), ship (32), showPath | Fn `profiles` | any |
| `notes` | authorId, place (64), placeName (80), text (280), photoId?, editedAt? | Fn `notes` | any (public place); station members (private station) |
| `replies` | noteId, authorId, text (280) | Fn `notes` | same as its note |
| `links` | fromNoteId, toNoteId? or toPlace? (64), authorId | Fn `notes` | same as the from note |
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
writer does not own or one already attached.

## Limits (src/lib/limits.ts)

| Limit | Value |
|---|---|
| Note and reply length | 280 characters |
| Notes a day | 5 |
| Photos per note or letter | 1 |
| Photo size | 10 MB |
| Photo long side after shrinking | 1600 px |
| Letter length | 1000 characters |
| Station members | 30 |

## Status
Schema written in `appwrite/appwrite.config.json` and held to this page and
`src/lib/limits.ts` by `src/lib/data/schema.test.ts`. Tables and the bucket
were pushed to the Appwrite project on 2026-12-06 and match the config.

Fn `profiles` is written (`appwrite/functions/profiles/`, runtime `node-24`,
TypeScript run as it is with its types stripped, no build step) and listed in
the config, but not yet deployed: deploying needs the user's approval
(`appwrite/README.md`). It runs only for signed-in people (`execute: users`),
takes the caller from `x-appwrite-user-id`, never the body, and its key may
only read and write rows. A new profile row gets no row permissions: the
table's `read("any")` lets anyone read it, and nobody can update or delete it
except through the function. The other three functions come with their
milestones.
