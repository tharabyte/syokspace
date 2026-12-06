# appwrite/

The syokspace schema as code, in the Appwrite CLI config format.

| File | Holds |
|---|---|
| `appwrite.config.json` | project `6b14b7ea001781a2325a` (Singapore), database `syokspace`, its tables (columns, indexes, row security, table permissions) and the `photos` bucket |

`docs/data-model.md` says what each table is for, who writes it and who reads
it. `src/lib/data/schema.test.ts` holds this config to that page and to
`src/lib/limits.ts` (text sizes, photo size and types, row security, no create
permission on tables written by functions, no teams, Free plan counts). Change
the three together.

## Permissions in short

- Every table has row security on. Table-level permissions grant only what
  holds for every row: `create("users")` on `profiles` and `watches` (people
  write their own), `read("any")` on `profiles`. Nothing grants update or
  delete at table level.
- Tables written by functions (`notes`, `replies`, `links`, `stations`,
  `station_members`, `letters`, `letter_bodies`, `reports`) have no table
  permissions at all; the function sets each row's read, update and delete.
- The `photos` bucket lets signed-in people upload (`create("users")`); file
  security is on, so each file's read is set by the function that attaches it.

## Pushing

Nothing here has been pushed. Pushing changes the live project, so it is a
step the user approves first:

```sh
cd appwrite
appwrite push tables
appwrite push buckets
```

Pushing a config with a column removed can delete that column and its data.
Run `appwrite pull tables` into a scratch folder first and compare.
