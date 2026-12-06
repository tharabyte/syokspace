# Data model

Appwrite database `syokspace`. Schema as code in `appwrite/`. Every table uses
row security. "Fn" means the row is written by an Appwrite Function with the
server key; people have no create permission on that table.

Places are keys: `star:<hip>`, `gal:<id>`, `gen:<seed>`, `st:<stationId>`.

## Tables

| Table | Columns | Written by | Read by |
|---|---|---|---|
| `profiles` (row id = user id) | handle (3 to 20, a-z 0-9 _, unique), name (40), hue (0 to 359), ship, showPath | the person | any |
| `notes` | authorId, place (64), placeName (80), text (280), photoId?, editedAt? | Fn `post-note` | any (public place); station team (private station) |
| `replies` | noteId, authorId, text (280) | Fn `post-reply` | same as its note |
| `links` | fromNoteId, toNoteId? or toPlace?, authorId | Fn `post-link` | same as the from note |
| `stations` | name (40), place, model, hue, visibility (public, private), founderId, teamId | Fn `station` | any (public); team (private) |
| `letters` (envelope) | stationId, fromId, toId, opensAt, openedAt? | Fn `post-letter` | writer and recipient |
| `letter_bodies` | letterId, text (1000), photoId? | Fn `post-letter` | writer; recipient once opened (Fn `open-letters` on schedule adds the read) |
| `watches` | userId, place | the person | the person |
| `reports` | targetType (note, reply), targetId, reporterId, reason | Fn `report` | admin team |

Station members are an Appwrite Team per station (up to 30, checked by Fn `station`).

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
Not yet pushed to the Appwrite project. `appwrite/` arrives with milestone M2.
