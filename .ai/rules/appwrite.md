# Appwrite

Look the SDK up (the Appwrite docs tool, Context7); never recall it. Web SDK
29: `TablesDB`, `Storage`, `Account`, `Realtime` with object arguments.

## Access
- Only `src/lib/data/` imports `appwrite`. One client (`data/client.ts`), built
  from `PUBLIC_APPWRITE_ENDPOINT` and `PUBLIC_APPWRITE_PROJECT_ID`.
- Server code (`src/lib/server/`, share pages) uses `node-appwrite` with the API
  key from the private env; it never reaches a browser bundle
  (`$env/static/private` is imported only under `src/lib/server/`).
- Every function in `data/` returns typed rows (`data/types.ts`) and maps
  Appwrite errors to `DataError` with a code the UI can word; raw error text is
  never shown to people.

## Schema as code
- `appwrite/` holds the schema (tables, columns, indexes, buckets,
  permissions) as the Appwrite CLI config. A schema change goes there and into
  `docs/data-model.md` in the same change. Nothing is created by clicking in the console.
- Pushing the schema to the project is a step the user approves.

## Permissions
- Row security on every table. Public notes: read `any`, write only the author.
  Letters: read only writer and recipient. Station rows: read members (a
  team per station). Reports: create by users, read by the admin team.
- A UI check never stands in for a permission. A test in `tests/permissions`
  asserts each rule from the table in `docs/data-model.md`.

## Limits
`src/lib/limits.ts` names every limit (note length 280, notes a day 5, one photo
per note or letter, photo 10 MB, station members 30). The same numbers are set
in Appwrite (column size, bucket `maximumFileSize`, allowed extensions jpg,
jpeg, png, webp, heic) and a test holds them equal.
