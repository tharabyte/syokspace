# appwrite/

The syokspace schema as code, in the Appwrite CLI config format.

| File | Holds |
|---|---|
| `appwrite.config.json` | project `6b14b7ea001781a2325a` (Singapore), database `syokspace`, its tables (columns, indexes, row security, table permissions), the `photos` bucket and the functions |
| `functions/notes/` | Fn `notes` (notes, replies, links): `src/main.ts` (the runtime entry), `src/handler.ts` (the rules, tested without Appwrite), `src/store.ts` (TablesDB and Storage), `src/shared/` (copies of `src/lib/limits.ts`, `src/lib/note.ts`, `src/lib/station.ts` and `src/lib/engine/places.ts`) |
| `functions/people/` | Fn `people` (profiles, stations, letters and account): `src/main.ts` sends the execution's path `/profiles`, `/stations`, `/letters` or `/account` to its area and answers 404 to any other; each area is a folder (`src/profiles/`, `src/stations/`, `src/letters/`, `src/account/`) with its `handler.ts` and `store.ts`; `src/shared/` holds one set of copies of `src/lib/limits.ts`, `src/lib/profile.ts`, `src/lib/note.ts`, `src/lib/station.ts`, `src/lib/engine/places.ts` and `src/lib/letter.ts` |

The Free plan's 5 functions are counted across the whole organization, so the
functions are grouped by area to fit (D-043 in `docs/decisions.md`).

`docs/data-model.md` says what each table is for, who writes it and who reads
it. `src/lib/data/schema.test.ts` holds this config to that page and to
`src/lib/limits.ts` (text sizes, photo size and types, row security, no create
permission on tables written by functions, no teams, Free plan counts, every
function executable only by `users`). Change the three together.

## Permissions in short

- Every table has row security on. Table-level permissions grant only what
  holds for every row: `create("users")` on `watches` (people write their
  own) and `read("any")` on `profiles`. Nothing grants update or delete at
  table level.
- Tables written by functions (`profiles`, `notes`, `replies`, `links`,
  `stations`, `station_members`, `letters`, `letter_bodies`, `reports`) grant
  no create; the function sets each row's read, update and delete.
- The `photos` bucket lets signed-in people upload (`create("users")`); file
  security is on, so each file's read is set by the function that attaches it.
  An upload made with a session and no permissions gets read, update and
  delete for its uploader; Fn `notes` takes that delete right as ownership and
  replaces it with `read("any")` when it attaches the photo.

## Functions

Functions run TypeScript as it is on `node-24` (Node strips the types; no
build step), so they use only syntax Node can strip, `import type` for types
and `.ts` extensions in imports. A function deploys only its own folder, so
app files it needs are copies in its `src/shared/`.

| Function | Runs for | Key scopes | Status |
|---|---|---|---|
| `notes` | `users` | `rows.read`, `rows.write`, `files.read`, `files.write` (deleting a note deletes its photo) | deployed to develop (M6, stations included; note and reply delete, D-045) |
| `people` | `users` | `rows.read`, `rows.write`, `files.read`, `files.write`, `users.write` (`/account` deletes the caller's account, D-044); 60 s | deployed to develop (`/profiles`, `/stations`, `/letters`, `/account`) |

Until 2026-12-07 `profiles`, `stations` and `letters` were functions of their
own. On 2026-12-06 `push functions --function-id stations` (and `letters`) was
refused: "The maximum number of functions allowed for the selected plan has
reached", with only `profiles` and `notes` on develop. The Free plan's counts
are shared across the organization's projects, so the three were grouped into
`people` (D-043).

## Pushing

The tables and the bucket were pushed on 2026-12-06 and match this config,
the `name_search` fulltext index on `profiles` (Find) included. The `by_author`
index on `links` (for Fn people `/account`) was pushed to develop on
2026-12-07 with `push tables --all --force`, after a pull into a scratch
folder showed it as the only difference.
Pushing changes the live project, so every push is a step the user approves
first:

```sh
cd appwrite
npx appwrite-cli@latest login
npx appwrite-cli@latest push tables --all
# without a terminal to answer prompts: push tables --all --force
npx appwrite-cli@latest push buckets --all
```

Pushing a config with a column removed can delete that column and its data.
Run `appwrite pull tables` into a scratch folder first and compare.

### Deploying Fn notes and Fn people

Copy the shared files first (the tests fail while a copy is stale), then push
each function. Appwrite installs its production dependencies
(`npm install --omit=dev`) and runs `src/main.ts`.

```sh
npm run functions:sync
npx vitest run --project server
cd appwrite
npx appwrite-cli@latest push functions --function-id notes --force
npx appwrite-cli@latest push functions --function-id people --force
```

The `station_members` change of M6 (role `invited`, `joinedAt` optional) was
pushed to develop on 2026-12-06 with `push tables --all --force`. The CLI
needs `"default": null` on a column it changes, or Appwrite refuses the update.

Fn notes needs no table or index change: its queries (notes by place or by
author, newest first, and links by note or place) use the indexes already
pushed. It writes a note under the id the app sends and each link under an id
fixed by what it joins, so retries and duplicates collide in Appwrite itself;
the write order is in `docs/data-model.md`. Redeploy it after any change to
its folder, `src/lib/limits.ts`, `src/lib/note.ts`, `src/lib/station.ts` or
`src/lib/engine/places.ts`; Fn people after any change to its folder or to any
file in its `src/shared/` list above.

Fn `people` replaced `profiles`, `stations` and `letters` on develop on
2026-12-07: `profiles` was deleted to free its slot and `people` pushed in its
place (deployment `6b1595c7bf48bc86cf97`). `/account` and the `users.write`
scope went to develop on 2026-12-07 (deployment `6b15a5a21cfde88a0a1a`); the
CLI's `push functions` sets the scopes with the code, so no separate push. The review
fixes to `/account` (time budget, `_gone` writer, watches as the caller,
closing order) went to develop the same day (deployment `6b15f3a7505c0e3f5f7e`).

The `removed` column on `notes` (D-045) was pushed to develop on 2026-12-10
with `push tables --all --force`, after a pull into a scratch folder showed it
as the only difference. Fn notes with `delete` and `deleteReply` (removed
notes) and Fn people with `/stations` `handOver` and `/account` refusing
`hand-over-first` (no automatic hand-over any more) went to develop the same
day (deployments `6b19c3440e0b588d9913` for notes, `6b19c35b6863468c1119` for
people).

The `posts` table (D-046: notes a day and letters a day survive deletion) was
pushed to develop on 2026-12-10 with `push tables --all --force`, after a pull
into a scratch folder showed it as the only difference. Fn notes and Fn people
counting by it went to develop the same day (deployments
`6b19c8fa11cf99471c68` for notes, `6b19c90faca6f1d727de` for people).

## Permission tests

`tests/permissions/` checks the rules in `docs/data-model.md` against the
develop project as throwaway users (the Free plan allows one database, so
there is no separate test one). Deploy Fn `notes` and Fn `people` first,
then, with a develop-project key (`users.read`, `users.write`, `rows.read`,
`rows.write`, `files.read`, `files.write`) in `APPWRITE_API_KEY`:

```sh
npm run test:permissions
```

Without the key the suite is skipped. Details in `docs/testing.md`.

## Sample data on develop

`npm run seed:develop` (from the project root) writes sample users labelled
`sample`, their profiles, notes, replies and links into develop with the key
from `.env.develop`; `npm run seed:develop -- --remove` deletes them. It
refuses any other endpoint or project, and stops before writing if a sample id
or handle is held by someone else. What it writes is in `docs/data-model.md`.
