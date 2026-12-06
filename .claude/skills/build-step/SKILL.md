---
name: build-step
description: The complete build process for syokspace. Activate for any implementation work in this repo, large or small.
---

# Build step

syokspace's build process, self-contained: invoke no other build-discipline
skill. The order of work and each milestone's plan live in the planning doc
(the "Build plan" tab, link in `docs/design.md`), never as files in the repo.
Never skip a gate.

**Rules:** no behaviour code without a failing test first; no fix without the
root cause; no completion claim without fresh verification output; git writes
only when the user asks, never by an agent.

## The loop

1. **Locate the work** from what the user asked and the Build plan. If ambiguous, ask.
2. **Read the agreed behaviour**: the planning doc's Features and Decisions, the
   Mockup screen, and the relevant `docs/`. Behaviour that seems wrong: stop and raise it.
3. **Resolve holes** with the user, one question at a time; answers go into the planning doc's Decisions.
4. **Data:** a change to what syokspace stores goes into `docs/data-model.md`
   and `appwrite/` before the code, with its permission rows.
5. **UI:** check `.ai/rules/design-system.md` for an existing component and
   token. New or changed UI is drawn first in the syokspace Design System and
   Mockup (`docs/design.md`); the user sees it before the plan.
6. **Plan** in the Build plan tab; the user approves it before code (or has
   said to proceed without them: then record each call you made in the report).
7. **Implement** task by task, test first per `.ai/rules/testing.md`, running
   affected tests after each.
8. **Sync artifacts** (checklist below) in the same change.
9. **Gates (end of M2):** `npm run check` 0 errors; `npm run lint` clean; Vitest
776 tests in 57 files (node and Chromium); `npm run build` ok; Playwright 8 tests.
`npm run test:permissions` runs on request with a key (`docs/testing.md`).

**Open problems:**
- HEIC photos may not decode in Chromium when shrinking (M3).
- The engine does not yet lower detail on slow frames (deferred to M5, `docs/decisions.md`).
- Google's consent `prompt` is stuck on `consent` (the console refuses `select_account`); set it through the API once sign-in works.
