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
9. **Gates:** `npm run check`, `npm run lint`, `npm run test:unit`, `npm run build`;
   `npm run test:e2e` when a screen or flow changed.
10. **Review:** dispatch `spec-reviewer` on the diff (and `visual-reviewer` when
    anything drawn changed); verify each finding, push back on wrong ones.
11. **Report** what shipped, files, test counts, every deviation from the agreed
    behaviour, every call made without the user, and a one-line commit message
    prefixed by area (`sky:`, `notes:`, `data:`, `ui:`, `ci:`, `docs:`). Then stop.

## Splitting work across agents

Independent tasks of one milestone may run as parallel agents when their files
do not overlap (for example `src/lib/engine/` and `src/lib/components/`).
Each agent gets: the task, its files, the rules to read, the tests to write
first, and the gate commands. An agent never runs git writes and never edits
`package.json` (dependencies are added by the lead before the split). The lead
reads every agent's diff, runs the gates once on the whole tree, then dispatches
`spec-reviewer`.

## Commands

| Purpose | Command |
|---|---|
| Types | `npm run check` |
| Lint and format | `npm run lint` / `npm run format` |
| Unit and component tests | `npm run test:unit -- --run` (one: `npx vitest run <path>`) |
| End-to-end | `npm run test:e2e` |
| Build | `npm run build` |
| Tokens from the design system | `npm run tokens` |
| Dev server | `npm run dev` |

## Artifact checklist

- Stored data changed: `docs/data-model.md`, `appwrite/`, permission test rows
- New limit: `src/lib/limits.ts`, Appwrite setting, the test that holds them equal
- New component: inventory in `.ai/rules/design-system.md`
- New string people read: `src/lib/i18n/messages.ts`
- Durable convention: a rule in `.ai/rules/`, registered in `index.md`
- Closed open question: a row in the planning doc's Decisions
- Code-shaping choice: a row in `docs/decisions.md`
- Gate change: the repo state below

## Red flags

| Thought | Reality |
|---|---|
| "I'll write the tests after" | A test written after proves nothing |
| "Hide it in the UI for now" | Permissions live in Appwrite |
| "A hardcoded colour just here" | Tokens only |
| "One component per star" | The engine owns the sky |
| "Should pass now" | Run the command |
| "The behaviour is unclear, I'll pick" | Raise it, or record the call in the report |

## Current repo state

**Milestone:** M0 foundation (tooling, rules, tokens, CI). See the Build plan.

**Toolchain:** Node 24 (`.nvmrc`); SvelteKit 3 with adapter-node; Vite 8;
Vitest 5 (projects `server` in node, `client` in Chromium); Playwright 1.65;
three 0.187; appwrite web SDK 29. npm installs nothing published in the last
7 days (`.npmrc`).

**Gates:** to be filled with counts at the end of M0.

**Open problems:** none yet.
