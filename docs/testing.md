# Testing

| Layer | Runs | Where | Command |
|---|---|---|---|
| Logic and engine maths | Node | `src/**/*.test.ts`, `appwrite/functions/**/*.test.ts` (Vitest project `server`) | `npm run test:unit -- --run` |
| Components | Chromium | `src/**/*.svelte.test.ts` (Vitest project `client`) | same |
| Screens and flows | Chromium, built app | `tests/e2e/*.e2e.ts`, `src/**/*.e2e.ts` | `npm run test:e2e` |
| Permissions | Appwrite, develop project | `tests/permissions/` (Vitest project `permissions`) | `npm run test:permissions`, on request |

Appwrite is replaced at the `src/lib/data/` boundary in component and
end-to-end tests: a test passes stub data modules, so no test talks to the real
project. The rules for writing tests are in `.ai/rules/testing.md`.

## Permissions

`tests/permissions/` holds the `permissions` project, set up in
`vitest.permissions.config.ts`, not in `vite.config.ts`: a plain `vitest run`
never reaches Appwrite. Only `npm run test:permissions` runs it.

- It acts on the develop project (`PUBLIC_APPWRITE_ENDPOINT` and
  `PUBLIC_APPWRITE_PROJECT_ID`, defaults from `src/env.ts`). The Free plan
  allows one database, so there is no separate test database; the tests make
  their own throwaway users and rows and remove them afterwards.
- It needs `APPWRITE_API_KEY` in the environment: a develop-project key with
  `users.read`, `users.write`, `rows.read` and `rows.write`. Without it the
  suite is skipped and says how to run it. The key is never printed.
- Each test person is made with the server key (`Users`), gets a session of
  their own and acts through a client holding only that session, as the app does.
- Fn `profiles` must be deployed first; a test calls it as each person.

