# Data model

Appwrite database `syokspace`. Schema as code in `appwrite/`. Every table uses
row security. "Fn" means the row is written by an Appwrite Function with the
server key; people have no create permission on that table.

Places are keys: `star:<hip>` (a star with no HIP number: `star:<designation>`, its Gliese/CNS name, else HD, else HYG id, e.g. `star:gl406`), `gal:<id>` (`gal:mw` the Milky Way), `gen:s<level>.<cx>.<cy>.<cz>.<i>` or `gen:g<cx>.<cy>.<cz>.<i>` (generated star or galaxy), `st:<stationId>`. One parser per kind: `src/lib/engine/places.ts` for the sky, `src/lib/station.ts` for station keys, `src/lib/data/places.ts` joins the two,
up to 64 characters (`PLACE_KEY_MAX` in `src/lib/limits.ts`). Every column ending in `Id`
holds an Appwrite id (36). Times are datetime columns.

## Tables

| Table | Columns | Written by | Read by |
|---|---|---|---|
| `profiles` (row id = user id) | handle (3 to 20, a-z 0-9 _, unique), name (40), hue (0 to 359), ship (32), showPath | Fn `people` (/profiles) | any |
| `notes` (row id made by the app, once per draft) | authorId, place (64), placeName (80), text (280), photoId?, editedAt?, removed (default false; a removed note, below) | Fn `notes` | any (sky place, public station); members (private station) |
| `replies` | noteId, authorId, text (280) | Fn `notes` | same as its note |
| `links` (row id fixed by what it joins, below) | fromNoteId, toNoteId? or toPlace? (64), authorId (index `by_author`, for `/account`) | Fn `notes` | same as the from note |
| `stations` (row id made by the app, once per draft) | name (40), place (64), model (32), hue (0 to 359), visibility (public, private), founderId | Fn `people` (/stations) | any (public); its members and invited people (private) |
| `station_members` (row id fixed by station and person) | stationId, userId, role (founder, member, invited), joinedAt? | Fn `people` (/stations) | members of that station, and an invited person their own row (public); members and invited people (private) |
| `letters` (envelope, row id made by the app, once per draft) | stationId, fromId, toId, opensAt, openedAt? | Fn `people` (/letters) | writer and recipient |
| `letter_bodies` (row id = its letter's id) | letterId, text (1000), photoId? | Fn `people` (/letters) | writer; the recipient once they open it |
| `watches` | place (64) | the person | the person |
| `reports` | targetType (note, reply), targetId, reporterId, reason (280) | Fn `notes` | admins (user label `admin`) |
| `posts` (row id = the note's or letter's id) | writerId, kind (note, letter) | Fn `notes` (notes), Fn `people` (/letters) | nobody: the functions' key, to count notes and letters a day (D-046) |

Station members are rows in `station_members` (members and invited people
together up to 30, checked by Fn `people`), not Appwrite Teams: the Free
plan allows 100 teams in all. Admins are a user label, so the schema holds no
teams at all. Who reads what at a station is in "Stations and letters" below.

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
| Your replies (`listMyReplies`, You > Your notes) | `equal('authorId', you from the session)`, newest first, 20 a page, then their notes by id (place, `removed`) | `by_author` on `replies` |
| Replies to them (`repliesToMany`) | `equal('noteId', [50 at most])`, newest first | `by_note` |
| Links to them (`linksToMany`) | `equal('toNoteId', [50 at most])`, newest first | `by_to_note` |
| New notes where you watch (`notesAtMany`) | `equal('place', [50 at most])`, newest first | `by_place` |

Your own replies, links and notes are left out in the read
(`notEqual('authorId', you)`), so they never crowd out others'. While you fly, new rows in
notes, replies and links arrive live and read Updates again after 1.5 s.
When you last looked is kept in the browser (`syokspace:updates-seen:<id>`);
anything newer lights the dot on You.

## Reading watched places

`listWatchedPlaces(nameOf)` (`src/lib/data/watches.ts`) reads your watches
(read only by you, oldest first, up to 100) and names each place: a station
from its row (`$id` equal, one read for all of them, so a station closed or no
longer yours to read has no name), any other place from `nameOf`, the sky's
names the app passes in. Stopping is `unwatch(rowId)`, which deletes that
watch row (one already gone counts as done).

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

The Free plan allows 1 database, 3 buckets and 5 functions, and the 5 are
shared by every project in the organization (see Status). So the rule-bound
writes are grouped by area into two functions (D-043): `notes` for what is
left on the sky, and `people` for who is flying, their stations, their
letters and their account. Fn `people` picks its area by the execution's path (`/profiles`,
`/stations`, `/letters`, `/account`; any other path answers 404 `not-found`); each area
keeps its own handler and store in its own folder.
Nothing a person writes for themselves carries their own id as a column the
client sets: a row's owner is its permissions, or the function sets the id
from the caller.

| Function | Does | Was |
|---|---|---|
| `notes` | leave a note, reply, link two notes or a note and a place, delete your note (a removed note when others replied, D-045) or your reply, report a note or a reply | post-note, post-reply, post-link, report |
| `people` | `/profiles`: create and change your profile (row id is the caller's id, handle checked, 3 to 20, a-z 0-9 _, and unique; the same call changes name, handle and colour later, and a handle you leave is free for others at once). `/stations`: found a station, invite someone, accept or decline an invitation, leave; keeps each station's reads current. `/letters`: send a letter, change it or take it back before it opens, open it once its day has come (on demand, no schedule). `/account`: delete your account and what goes with it (D-044, "Deleting an account" below) | profiles, stations, letters (each a function of its own until 2026-12-07) |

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
right left and a second attach is refused. Fn `people` (/letters) attaches a photo the
same way, but gives it `read("user:<writer>")` only, renamed
`letter-<letterId>-by-<userId>.jpg`; opening the letter adds
`read("user:<recipient>")`, and taking the letter back deletes the file.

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
| Letters a day | 5 |
| Letter opens at most | 3650 days ahead |
| Station members | 30 |
| Stations one person founds | 3 |
| Station name | 40 characters |
| Places one person watches | 100 (checked in the app only: Appwrite cannot count a person's rows; all are read at once) |

## Stations and letters

A station sits at a sky place (a star or a galaxy, generated ones too, never
another station) and is founded by one person. Its notes are at the place
`st:<stationId>`. Membership is by invitation only: the founder invites someone
who has a profile, who then accepts or declines. Nobody joins on their own.

### Who reads what

| Row | Public station | Private station |
|---|---|---|
| station | any | each member, the founder and each invited person |
| member rows | each member and the founder; an invited row also its invitee | each member, the founder and each invited person |
| notes at `st:<id>`, their replies and links | any | each member and the founder |
| letters, letter bodies | writer and recipient (a body: the recipient once opened) | the same |

Every right is `read("user:<id>")` on the row, written by Fn `people`
(/stations) and Fn `notes`; nothing grants update or delete to people. Writing on a station's
board (a note, a reply, a link to or from it) needs a member or the founder:
an invited person reads the station but writes nothing there until they
accept. A note at a private station is never linked from or to elsewhere, and
nothing links to a private station's place, so its words never show outside.

When someone accepts, declines or leaves a private station, Fn `people`
(/stations) rewrites the reads of the station row, every member row, and every note at its
place with their replies, links and photos, a page of 50 at a time; a row
already right is left alone. An invitation rewrites the station row and the
member rows. At a public station only the member rows change. The order makes a run cut short safe to send again: on
accept the role is set first and the reads after, so a cut leaves a member
missing some reads; on leave or decline the reads go first and the row is
deleted after, so a cut leaves the person still in the station. Either way the
same request sent again finishes the job; a leave or decline sent again after
the row is gone puts the reads right and answers 404, which the app takes as
done.

Parallel runs (two people leaving at once, an invite during a leave) each
work from the list of people they read, so their writes can cross. Every run
therefore ends by settling: it reads who is in now, rewrites to that, and
reads again, until the list held still for a whole pass (at most 5). The last
run to finish leaves every read matching who is in at its end. Fn `notes` does
the same for the row it writes at a private station: after writing, it reads
the people again and corrects the row's reads, and its photo's, if someone
came or went meanwhile.

Letters stay readable by their writer and recipient if either leaves the
station: Fn `people` (/stations) never touches them.

### Station actions (Fn people at `/stations`, POST JSON with `action`)

| Action | Body | Who | Writes |
|---|---|---|---|
| `found` | stationId, name, place, model, visibility | anyone signed in with a profile, under 3 founded | the founder's member row (role founder), then the station row, its hue the founder's |
| `invite` | stationId, userId | the founder | the invitee's row (role invited, no joinedAt); refused when they have no profile, are in already (409), or members and invited would pass 30 (429) |
| `accept` | stationId | the invited person | role member and joinedAt, then the reads |
| `decline` | stationId | the invited person | the reads, then the row is deleted |
| `leave` | stationId | a member (the founder cannot leave, 403 `founder-stays`: they hand it over first) | the reads, then the row is deleted |
| `handOver` | stationId, userId | the founder, to a member of the station (D-045) | `founderId`, then the new founder's row (role founder), then the old founder's (role member), then the reads settled; refused when the caller is not the founder (403), the person is not a member (invited people are not; 400, problems.userId `not-member`), or they already founded 3 (409 `over-limit`) |

The app makes the station id (`newStationId()`) once per draft. A member row's
id is fixed by its station and person: `m` and the first 35 hex characters of
the SHA-256 of `<stationId>|<userId>`, so a second invite collides in Appwrite
itself (the `station_user_unique` index holds the same). Every action sent again
finishes the job or hands back what is there. After writing, Fn `people`
(/stations) counts again: a station past 3 founded, or a row past 30 in a station (oldest
first), made by parallel runs, is taken back and refused (429).

A hand-over writes `founderId` first. Invite and leave go by `founderId`, so
from then on the new founder invites and cannot leave, and the old one does
neither until the hand-over is finished. It counts the new founder's stations
again right after: past 3 (parallel hand-overs or founds), `founderId` goes
back and it is refused (409 `over-limit`). Then the new founder's row says
`founder` and the old one's `member`; the reads (the same people read the
same rows, founder or member) are settled as after any change. Sent again,
a hand-over whose `founderId` already names the person finishes the rows and
answers 200, so a run cut anywhere is finished by sending it again. If the
person left meanwhile (their row is gone), `founderId` and the old founder's
row go back and it is refused (`not-member`).

Station models are the five bundled in `static/models/stations/`, listed in
`src/lib/station.ts` (`STATION_MODELS`), which both the app and Fn `people` read.

### Letter actions (Fn people at `/letters`, POST JSON with `action`)

| Action | Body | Who | Writes |
|---|---|---|---|
| `send` | letterId, stationId, toId, text, opensAt, photoId? | a member or the founder, to another member or the founder of the same station (else 400, problems.toId `not-member`) | the body (read: writer), the photo (read: writer), then the envelope (read: writer and recipient) |
| `change` | letterId, text | the writer, until it is opened | the body's text |
| `takeBack` | letterId | the writer, until it is opened | deletes the photo, the body, then the envelope; it still counts toward letters a day (D-046) |
| `open` | letterId | the recipient, once its day has come | adds `read("user:<recipient>")` to the body and photo, then sets openedAt |

`opensAt` is after now and at most 3650 days on: the start of the day the
writer picked, in the writer's time zone (D-041). Letters a day is 5 per
writer in a rolling 24 hours (429 with `nextAt`). Opening before the day is
refused (403 `not-yet`, with `nextAt` the opening time); a change or take back
after opening is refused (409 `opened`). Opening twice hands back the open
letter. There is no schedule: a letter opens when its recipient asks.

### Deleting an account (Fn people at `/account`, D-044)

POST JSON `{ "action": "delete" }`; the person is only the caller
(`x-appwrite-user-id`), never the body. The app calls it with
`deleteAccount()` (`src/lib/data/account.ts`). Answers 200 `{ deleted: true }`
when everything is gone; 200 `{ more: true }` when a run stopped at its time
budget with work left; 400 `invalid` (problems.action) for any other body; 401
for a guest or a run without the caller's session; 409 `hand-over-first` with
`stationIds` when you built a station that has another member (invited people
do not count), before anything is deleted: hand each over first (`handOver`);
500 `unknown` when a step fails (send it again).

| Goes | Stays |
|---|---|
| your notes nobody else replied to, with your replies on them, every link to and from them and their photos | others' notes and replies |
| from a note of yours someone else replied to: its text, its photo and the links from it (a removed note, below) | that note as a removed note (text empty, no photo, writer `_gone`, `removed` true), the replies under it and others' links to it |
| your replies (a removed note left with no reply goes too, with the links to it), your links (a link from a note never written too), the reports you made, your records of notes and letters posted (`posts`) | reports others made, others' records |
| your watches (only rows carrying your own delete right) and your presence | watches anyone else made, even ones you can read |
| letters to you, and letters you sent that are not yet opened: envelope, body, photo | letters you sent that were already opened: they stay with their recipient, readable by them alone; your reads on the envelope, body and photo are taken off and the envelope's `fromId` becomes `_gone` (`NO_LONGER_HERE`) |
| your member rows and invitations, as a leave or decline takes them (reads first, row after, then settled) | the stations others built |
| a station you built that nobody else is in (invited people do not count): its reads first, then its board (notes at `st:<id>` with their replies, links and photos), links to its place (`by_to_place`), everyone's watches on it, its member rows, and the station row last | a station you built that others are in: nothing is deleted while you have one (`hand-over-first`); you hand it over first (D-045) |
| your profile, then your Appwrite account (Users API) | |

Order, so a run cut short is finished by sending it again: the presence (best
effort: it expires on its own, so a failure is logged and the run goes on),
watches, notes, replies, links, reports, records (`posts`), letters, stations, the profile, and
last the account. Each step finds its rows again by whose they are (author,
reporter, writer, recipient, member, founder), and a row goes only after what
hangs on it: a note after its replies, links and photo (a removed note's row
changes last, in one write, so until then it is found again by its writer), a letter after its
photo and body (a kept letter's envelope changes last, in one write), a
station after its board and member rows. A closing station's reads go before
anything else of it, so a cut never leaves it readable by people whose rows
are gone. Each run first checks the stations you built for another member and
refuses (`hand-over-first`) before its first write; one that gains a member
while the run works (an invitation accepted meanwhile) stops it there with the
same answer.

A run that is waited for (`async: false`) gets 30 s from Appwrite, whatever
the function's own 60 s timeout. So `/account` stops before its next call
once 20 s (`BUDGET_MS`) have gone and answers `{ more: true }`; stopping there
is a cut of its own choosing, safe for the reasons above. `deleteAccount()`
sends it again at once, up to 5 runs (`DELETE_ROUNDS`), and only then throws
`unknown` (pressing Delete again finishes it).

Watches and the presence carry no user id column, so the run finds them as
the caller: with the run's user JWT (`x-appwrite-user-jwt`) it pages through
the watches the caller can read (by `$id`, `cursorAfter`), keeps those whose
permissions hold `delete("user:<caller>")`, as `watchPlace` writes them, and
deletes those as the caller, so a public row someone planted is never touched.
The presence is deleted as the caller too. Everything else uses the run's key.
Fn people's key gains `users.write` for the account itself (Users API
`delete({ userId })`).

After the account has gone, its old session is refused: Appwrite answers 401
`user_unauthorized` (checked by `tests/permissions/account.test.ts`). A run
refused with 401 or 403 is read by `deleteAccount()` from your profile
(readable by anyone): gone means the delete finished; still there means your
session ended first, and it throws `signed-out` (sign in again to finish).

Not reached: a photo uploaded but never attached to a note or letter (Appwrite
cannot list a person's files without reading every file). A kept letter's
writer `_gone` is not a user id, so `getProfiles` never asks for it and the app
names it "Someone no longer here", as it does any writer whose profile has gone.

### Reading

| Read | Query | Index |
|---|---|---|
| Stations you may read (`listVisibleStations`) | all, newest first, up to 500 | Appwrite's own |
| One station's people (`listMembers`) | `equal('stationId', id)` | `station_user_unique` |
| Your rows, invitations too (`myMemberships`) | `equal('userId', you)` | `by_user` |
| Letters to you (`lettersFor`) | `equal('toId', you)`, newest first | `by_to` |
| Letters from you (`lettersFrom`) | `equal('fromId', you)`, newest first | `by_from` |
| A letter's words (`letterBody`) | the body row, its id the letter's | none: by id |

Live: station and member rows, and letter envelopes and bodies you may read,
arrive while you fly (`watchStations`, `watchLetters`). A row whose read was
just taken from you sends no event; read the list again after you leave.

## Status
Schema written in `appwrite/appwrite.config.json` and held to this page and
`src/lib/limits.ts` by `src/lib/data/schema.test.ts`. Tables and the bucket
were pushed to the Appwrite project on 2026-12-06 and match the config; the
`name_search` index on `profiles` (Find) was pushed to develop the same day.

Fn `people` is written (`appwrite/functions/people/`, runtime `node-24`,
TypeScript run as it is with its types stripped, no build step), listed in the
config and deployed to develop (`appwrite/README.md`). It runs only for
signed-in people (`execute: users`), takes the caller from
`x-appwrite-user-id`, never the body, and its key may read and write rows and
files and write users (`users.write`, for `/account` alone, D-044). `src/main.ts` sends `/profiles`, `/stations`, `/letters` and `/account` to their own
folders (`src/profiles/`, `src/stations/`, `src/letters/`, `src/account/`, each a handler and a
store); the copies of the app's rules sit once in `src/shared/`. Its timeout is
60 s, the time `/stations` needs to rewrite a large board. A new profile row
gets no row permissions: the table's `read("any")` lets anyone read it, and
nobody can update or delete it except through the function.

Fn `notes` is written (`appwrite/functions/notes/`, the same runtime as
`people`, one area so no paths) and deployed to develop. It runs only for
signed-in people, takes the author from `x-appwrite-user-id`, and its key may
read and write rows and files. It leaves notes, replies and links on sky
places and, for members, at stations (`st:<id>`). It deletes a writer's own note or reply,
leaving a removed note when others replied (D-045, "Deleting a note"). Every row it writes on a sky
place or a public station carries `read("any")` and nothing else, so nobody
can change or delete it directly; at a private station it carries
`read("user:<id>")` for each member and the founder instead.
Notes a day is a rolling 24 hours; past it the function answers 429 with
`nextAt`, when the oldest of those notes turns 24 hours old. A link is refused
when it is already there, or the other note already links back (409), and past
3 from one note (429); a link with a private station's note at either end, or
to a private station's place, is refused as invalid (`link-private`). Reports
come later.

Until 2026-12-07 profiles, stations and letters were three functions. On
2026-12-06 develop refused a third function ("maximum number of functions
allowed for the selected plan") while it held only `profiles` and `notes`:
the Free plan's 5 functions are counted across the whole organization, so
other projects held the rest. They were grouped into Fn `people` (D-043),
which took the `profiles` slot.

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

### Deleting a note (Fn notes, action `delete`, D-045)

POST JSON `{ "action": "delete", "noteId" }`, by its writer only (403 for
anyone else's note; a note at a station may be deleted after its writer left
the station). Answers 200 `{ noteId, removed }`: `removed` false when the note
was deleted, true when it became a removed note. A note that is not there
answers 404 (the app takes it as done); a removed note answers 200 `removed`
true, writing nothing.

- **Nobody else replied** (the writer's own replies do not count): its
  replies, the links to and from it (others' too), its photo, then the note.
  After that it reads the note's replies again and deletes any that came in
  meanwhile.
- **Someone else replied**: a removed note. Its photo is deleted, then the
  links from it and the writer's own links to it, and last the row changes in
  one write: `text` empty, `photoId` null, `authorId` `_gone`
  (`NO_LONGER_HERE`), `removed` true. Until that write the note is as it was
  and still its writer's, so a run cut short shows nobody anything new and
  sent again finishes; after it, nothing names the writer.

A removed note keeps its place, its place name, its reads and every reply
under it, which stay readable as before; others' links to it stay. When the
last reply under it is deleted, the removed note goes too, with every link
to it (below). A reply or
a new link to a removed note is refused (409 `removed`). A reply checks its
note again after it is written: if the note was deleted meanwhile, the reply
is deleted and refused (404). Delete my account takes its notes the same way
(D-044). A deleted or removed note still counts toward its writer's notes a
day until 24 hours after it was posted (D-046, counting a day, below).

### Deleting a reply (Fn notes, action `deleteReply`, D-045)

POST JSON `{ "action": "deleteReply", "replyId" }`, by its writer only (403
for anyone else's). Answers 200 `{ replyId, noteGone }`; 404 for a reply that
is not there (the app takes it as done). When its note is a removed note and
this is the last reply under it, the links to the note and the note go
first, the reply last: cut short, the reply is still there to find, and sent
again it goes (its note already gone). Otherwise the reply goes, and then the
note is read again: a removed note left with no reply (two last replies
deleted at once) goes with its links. Delete my account does the same for
each removed note its replies were under.

### Counting a day (D-046)

Notes a day and letters a day survive deletion. Before writing a note (Fn
`notes`) or a letter (Fn `people` /letters) the function writes a `posts` row
under the same id, `{ writerId, kind }`, with no permissions: no client reads
or writes it. The count for the last 24 hours is the posts rows of that
writer and kind together with the notes or letters still there (`by_author`,
`by_from`), each id once, so a note deleted, removed, or gone with a closed
station, and a letter taken back or deleted with its recipient, still count
until 24 hours after they were posted. A retry of the same draft finds its own
posts row (the id collides) and never counts twice; the count leaves out the
draft's own row. A posts row under that id written by someone else is refused
(403). On a refusal before the note or letter is written, the row is taken
back; on one past the limit after parallel runs, it is deleted with the note
or letter. After a note or letter is written, the writer's rows of that kind
older than 24 hours are deleted (a page at a time, best effort). Delete my
account deletes the person's rows.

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
