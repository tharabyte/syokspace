# Testing

| Layer | Runs | Where | Command |
|---|---|---|---|
| Logic and engine maths | Node | `src/**/*.test.ts` (Vitest project `server`) | `npm run test:unit -- --run` |
| Components | Chromium | `src/**/*.svelte.test.ts` (Vitest project `client`) | same |
| Screens and flows | Chromium, built app | `tests/e2e/*.e2e.ts`, `src/**/*.e2e.ts` | `npm run test:e2e` |
| Permissions | Appwrite (disposable database) | `tests/permissions/` | on request; not built yet |

Appwrite is replaced at the `src/lib/data/` boundary in component and
end-to-end tests: a test passes stub data modules, so no test talks to the real
project. The rules for writing tests are in `.ai/rules/testing.md`.
