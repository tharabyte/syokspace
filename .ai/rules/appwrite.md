# Appwrite

Look the SDK up (the Appwrite docs tool, Context7); never recall it. Web SDK
29: `TablesDB`, `Storage`, `Account`, `Realtime` with object arguments.

## Access
- Only `src/lib/data/` imports `appwrite`. One client (`data/client.ts`), built
  from `PUBLIC_APPWRITE_ENDPOINT` and `PUBLIC_APPWRITE_PROJECT_ID` (`$app/env/public`).
- Server code (`src/lib/server/`, share pages) uses `node-appwrite` with the API
  key from `$app/env/private`, imported only under `src/lib/server/`. The
  other places that may import `node-appwrite` never reach the browser:
  `appwrite/functions/**` (with the per-run key Appwrite hands each function),
  `tests/permissions/**` (with a key from the environment) and
  `scripts/seed-develop.ts` (sample data, D-021: develop only, it refuses any
  other endpoint or project, with the server key from `.env.develop`). Env vars are
  declared in `src/env.ts` (`defineEnvVars`); the key is never `public`.
- Every function in `data/` returns typed rows (`data/types.ts`) and maps
  Appwrite errors to `DataError` with a code the UI can word; raw error text is
  never shown to people.

## Schema as code
- `appwrite/` holds the schema (tables, columns, indexes, buckets,
  permissions) as the Appwrite CLI config. A schema change goes there and into
  `docs/data-model.md` in the same change. Nothing is created by clicking in the console.
- Pushing the schema to the project is a step the user approves.
- A function deploys only its own folder: app files it needs are byte-identical
  copies in its `src/shared/`, written by `npm run functions:sync` and held equal by a test.

## Permissions
- Row security on every table. Public notes: read `any`, write only through Fn
  `notes`. Letters: read only writer and recipient. Private stations: read for
  `Role.user(<id>)` of each member, kept current by Fn `people` (`/stations`). Reports:
  read by the `admin` user label.
- No Appwrite Teams: the Free plan allows 100 in all. Membership is the
  `station_members` table. At most 5 functions, and the Free plan's 5 are
  shared across the whole organization, so functions are grouped by area to
  fit (D-043): `notes` (notes, replies, links) and `people` (one folder per
  area under `src/`, picked by the execution's path `/profiles`, `/stations`,
  `/letters`; any other path answers 404). A new area joins a group; a new
  function needs a reason in `docs/decisions.md`. Never touch another project
  to make room.
- The app calls Fn people with `functionId: FUNCTIONS.people` and
  `xpath: PEOPLE_PATHS.<area>` (web SDK 29 names the path `xpath`; it is
  sent as `path`), always `async: false`.
- A table people write directly (only `watches`) has no column holding the
  writer's id: ownership is the row's permissions.
- A UI check never stands in for a permission. A test in `tests/permissions`
  asserts each rule from the table in `docs/data-model.md`.

## Limits
`src/lib/limits.ts` names every limit (note length 280, notes a day 5, one photo
per note or letter, photo 10 MB, station members 30). The same numbers are set
in Appwrite (column size, bucket `maximumFileSize`, allowed extensions jpg,
jpeg, png, webp, heic) and a test holds them equal.
