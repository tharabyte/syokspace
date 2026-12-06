# Testing

The layers and commands are in `docs/testing.md`.

## What gets a test first
| Work | Test |
|---|---|
| Logic (limits, formatting, places, parsing, data mapping) | Vitest `server` project, written before the code |
| Engine maths (coordinates, flight, picking) | Vitest `server` project; no WebGL needed |
| Components | Vitest `client` project (Chromium): renders, roles, keyboard |
| Screens and flows | Playwright (`*.e2e.ts`) against a built app with Appwrite stubbed |
| Permissions | `tests/permissions`, against a disposable Appwrite database, run on request |

Name the production change that would make a test fail; if you cannot, it asserts nothing.

## Rules
- Test the path the app takes: call the module the screen calls.
- Appwrite is stubbed at the `data/` boundary in component and e2e tests,
  never by mocking `appwrite` internals.
- No test reaches the real Appwrite project unless it is in `tests/permissions`.
- No sleeps: wait for a role, a text or an event.
- A screenshot changes only when looked at; every changed picture is opened and named in the report.
