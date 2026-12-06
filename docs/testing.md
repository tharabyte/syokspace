# Testing

| Layer | Runs | Where | Command |
|---|---|---|---|
| Logic and engine maths | Node | `src/**/*.test.ts`, `appwrite/functions/**/*.test.ts`, `scripts/*.test.ts` (Vitest project `server`) | `npm run test:unit -- --run` |
| Components | Chromium | `src/**/*.svelte.test.ts` (Vitest project `client`) | same |
| Screens and flows | Chromium, built app | `tests/e2e/*.e2e.ts`, `src/**/*.e2e.ts` | `npm run test:e2e` |
| Permissions | Appwrite, develop project | `tests/permissions/` (Vitest project `permissions`) | `npm run test:permissions`, on request |

Appwrite is replaced at the `src/lib/data/` boundary in component and
end-to-end tests: a test passes stub data modules, so no test talks to the real
project. The data modules' own tests (`src/lib/data/*.test.ts`) replace the
one client, `src/lib/data/client.ts`, with recording fakes (`vi.mock`), so they
check the calls each module makes without reaching Appwrite or mocking the SDK.
The rules for writing tests are in `.ai/rules/testing.md`.

## Permissions

`tests/permissions/` holds the `permissions` project, set up in
`vitest.permissions.config.ts`, not in `vite.config.ts`: a plain `vitest run`
never reaches Appwrite. Only `npm run test:permissions` runs it.

- It acts on the develop project (`PUBLIC_APPWRITE_ENDPOINT` and
  `PUBLIC_APPWRITE_PROJECT_ID`, defaults from `src/env.ts`). The Free plan
  allows one database, so there is no separate test database; the tests make
  their own throwaway users and rows and remove them afterwards.
- It needs `APPWRITE_API_KEY`, read from the gitignored `.env.develop` in the
  project root (chmod 600; a value set in the shell wins): a develop-project key with
  `users.read`, `users.write`, `rows.read`, `rows.write`, `files.read` and
  `files.write` (the notes tests upload photos and remove them afterwards). Without it the
  suite is skipped and says how to run it. The key is never printed.
- Each test person is made with the server key (`Users`), gets a session of
  their own and acts through a client holding only that session, as the app does.
- The notes tests also send one draft twice under the same note id, try
  another person's note id, and ask for the same link twice at once: they
  check the deployed Fn `notes`, so redeploy it after changing it.
- Fn `profiles` and Fn `notes` must be deployed first; a test calls them as
  each person.
- The station and letter tests (`stations.test.ts`, `letters.test.ts`, setup
  in `m6.ts`) call Fn `stations` and Fn `letters` as each person when they are
  deployed. When the project has no such function they run the same handler
  and store in-process with the develop key and the person's user id, and say
  so in the output: the rows and permissions are real and every read is made
  by the person's own session, but the function's runtime is not exercised.
  A letter set to open 15 s ahead is opened by asking again every 2 s until
  the function lets it.
- The profiles tests also search as a guest, by the start of a handle and by a
  word of a name, the reads Find makes: they fail if the `name_search` index is
  not on the project.

## Sample data

`npm run seed:develop` puts sample travellers, notes, replies and links on the
develop project (docs/data-model.md, "Sample data"); `-- --remove` takes them
out. It needs the same `APPWRITE_API_KEY` as the permissions suite (users and
rows read and write), never prints it, and refuses any endpoint or project but
develop's, and any user or row with a sample id that it did not make.
Its content and steps are tested without Appwrite in `scripts/seed-develop.test.ts`
(against the real `static/data` catalogue and an in-memory stand-in for Appwrite).

