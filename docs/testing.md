# Testing

| Layer | Runs | Where | Command |
|---|---|---|---|
| Logic and engine maths | Node | `src/**/*.test.ts`, `appwrite/functions/**/*.test.ts`, `scripts/*.test.ts` (Vitest project `server`) | `npm run test:unit -- --run` |
| Components | Chromium | `src/**/*.svelte.test.ts` (Vitest project `client`) | same |
| Screens and flows | Chromium, built app | `tests/e2e/*.e2e.ts`, `src/**/*.e2e.ts` | `npm run test:e2e` |
| Permissions | Appwrite, develop project | `tests/permissions/` (Vitest project `permissions`) | `npm run test:permissions`, on request; in CI by hand or on a develop push |

Appwrite is replaced at the `src/lib/data/` boundary in component and
end-to-end tests: a test passes stub data modules, so no test talks to the real
project. The data modules' own tests (`src/lib/data/*.test.ts`) replace the
one client, `src/lib/data/client.ts`, with recording fakes (`vi.mock`), so they
check the calls each module makes without reaching Appwrite or mocking the SDK.
The rules for writing tests are in `.ai/rules/testing.md`.

## CI

GitHub Actions, one workflow per check in `.github/workflows/`, sharing two
small setup actions in `.github/actions/` (Node with dependencies; Chromium for
Playwright):

| Workflow | Runs |
|---|---|
| Type Check | `npm run check` |
| Lint | `npm run lint` |
| Generated Files | tokens and the functions' shared copies are current |
| Unit Tests | `npx vitest run` (node and Chromium) |
| Build | `npm run build` |
| End-to-End Tests | `npx playwright test` |
| Permission Tests | `npm run test:permissions` against develop |

The first six run on every push and pull request to `main` or `develop`, with
no secret and no Appwrite. Permission Tests runs on a push to `develop` that
changes `appwrite/`, `tests/permissions/`, `src/lib/data/` or its own workflow,
with `APPWRITE_API_KEY` from the `develop` environment's secrets (a develop key
with users, rows and files read and write, nothing more); it fails at once when
the key is not set, and runs one at a time. GitHub runs a workflow by hand only
when it is on the default branch, and `main` is kept empty, so none is run by
hand.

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
- Fn `people` and Fn `notes` must be deployed first; a test calls them as
  each person, Fn `people` at the area's path (`/profiles`, `/stations`,
  `/letters`), and checks that an unknown path answers 404.
- The station and letter tests (`stations.test.ts`, `letters.test.ts`, setup
  in `m6.ts`) run the deployed Fn `people` at `/stations` and `/letters` as
  each person, so the function's runtime, key and scopes are exercised, and
  every read is made by the person's own session. Redeploy Fn `people` after
  changing it. A letter set to open 15 s ahead is opened by asking again every 2 s until
  the function lets it.
- The removed-note tests (`removed.test.ts`, D-045) delete a note someone
  replied to and read it back as a guest: no words, no photo, writer `_gone`,
  the reply still readable, the writer's links gone and others' kept, a new
  reply or link refused; then the last reply goes and takes the note with it.
  A removed note names no writer, so the tests delete it by id afterwards.
- The records tests (`posts.test.ts`, D-046) check that no client reads or
  writes a `posts` row, that a draft sent again counts once, and that a note
  deleted or a letter taken back still counts toward its day. The removed-note
  tests also read a person's own replies the way `listMyReplies` does.
- The hand-over tests (`handover.test.ts`, D-045) check who may hand a
  station on and to whom (a member, under the founded limit), and that the
  same people read it after. The account tests check that the delete is
  refused (`hand-over-first`) while the person built a station others are in,
  and goes through once they handed it over.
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

