---
name: build-step
description: The syoksheet build loop: phase location, spec reading, audit events, plan approval, test-driven implementation, artifact sync, quality gates and review. Use when the user says "next build step", "continue the build", names a phase, or starts any build work in this repo.
---

# Build step

The complete build process for syoksheet. Self-contained: do not invoke superpowers skills. The discipline worth borrowing from them is written into this file. The build follows `.claude/work/plans/implementation-order.md` (20 phases, 0 through 19); never skip a gate, and never reorder the sequence except where that file says a phase is independent.

## Non-negotiables

Three rules that hold in every phase, whatever the pressure.

```
1. NO BEHAVIOR CODE WITHOUT A FAILING TEST FIRST
2. NO FIX WITHOUT ROOT CAUSE INVESTIGATION FIRST
3. NO COMPLETION CLAIM WITHOUT FRESH VERIFICATION OUTPUT
```

And one standing constraint: **never run git write operations.** No add, commit, push, tag, branch, worktree, stash or reset, in this repo or any sibling. The user does all git himself. Read-only git (`status`, `diff`, `log`, `rev-parse`) is fine.

## Learning mode

**The user writes the code. You guide, point at sources, and review.** Read `.claude/work/specs/learning-mode.md` before any implementation work; it is the authority and this section is only the enforcement summary.

The default is not "Claude implements". Writing the code yourself when the user was meant to is the single easiest way to break this build, and it is silent: the phase still ships, and no fluency forms.

You write repository code only in these cases:

- Boilerplate matching a pattern the user has already written three times.
- A genuine block, after a real attempt, where the remaining learning is zero.
- Pure configuration with nothing to teach.
- Anything the user explicitly hands over for that task.

Anything you do write that the user cannot explain back gets deleted and rewritten by the user.

When the user is stuck, answer at the level asked and no further:

| Level | Request | Response |
|---|---|---|
| 1 | "Where do I look this up?" | Name the source and the search terms. No answer |
| 2 | "I read it and I am still stuck" | Explain the concept in prose. No code |
| 3 | "Here is my attempt, it is wrong" | Review, point at the flaw and the reasoning. No fix |
| 4 | "I am blocked and the learning is exhausted" | Write it, then the explain-back rule applies |

Level 1 is the common case. If no level is named, ask which one rather than assuming 4.

Look-ups follow the routing in `learning-mode.md`: Boost `search-docs` for the Laravel ecosystem, Context7 for Svelte 5 and the frontend stack, and `.claude/skills/laravel-best-practices/rules/` for project conventions before either.

## The loop

1. **Locate the phase.** Read `.claude/work/plans/implementation-order.md`; determine the current phase from what actually exists in the codebase, not from what the last session claimed. If ambiguous, ask, never guess which phase is next.
2. **Read the specs.** Every spec the phase lists, plus the relevant `syoksheet-docs` feature docs for product behavior. The docs are the spec: if one seems wrong, incomplete or self-contradictory, **stop and raise it**, never improvise around a spec, and never let code become the new source of truth.
3. **Resolve holes.** If a spec genuinely does not decide something, or a screen has no design, work it out with the user before planning and write the outcome to `.claude/work/specs/<topic>.md`. One question at a time, decisions recorded as they are made. A complete spec skips this stage entirely. This is for holes, not for re-opening what the docs already settled. A new or changed product decision also needs a dated row in `syoksheet-docs/product/decisions.md` (the `new-decision` skill does this).
4. **Events first.** If the phase creates, updates or deletes user or org data, verify its audit events exist in `docs/features/audit/events.md` **before** implementing. Missing events get added to the catalog first, with the user's confirmation, each with the correct `visibility` (`internal` or `management`).
5. **Plan and get approval.** Write `.claude/work/plans/phase-NN-<name>.md` in the format below. Present it and **wait for explicit approval.** No implementation before approval, not "just the migration", not "just the scaffolding".
6. **Implement.** Work task by task in plan order, test-driven per the table below, **each task written by whoever the plan's `Who writes` line names.** Before a task the user owns, state what to read first: the spec sections, the rules files, the doc pages. Then wait. Run the affected tests after each task, not just at the end. Tier limits are config-driven from first appearance, never hardcoded (canonical numbers: `syoksheet-docs → product/pricing.md`). All user-facing strings go through translation files from the first screen.
7. **Sync artifacts.** The checklist below, in the same change as the code.
8. **Gates.** Pint, Larastan, the affected suite, and for frontend work `npm run check` and `npm run lint`: all green, with output shown.
9. **Review.** Dispatch the `spec-reviewer` agent on the working tree diff. Verify each finding before acting on it: confirm it against the spec, then fix it or explain to the user why it does not apply. Do not implement a finding you believe is wrong: say so with reasoning.
10. **Report.** What shipped, files touched, test counts, and every deviation from spec flagged loudly. Then stop, the user commits.

## Commands

Everything runs inside DDEV. Never call `php`, `composer`, `npm` or `psql` bare on the host.

| Purpose | Command |
|---|---|
| Affected tests | `ddev php artisan test --compact --filter=<Name>` |
| Full suite | `ddev php artisan test --compact` |
| Formatting | `ddev php vendor/bin/pint --format agent <paths>`: `.git` is not mounted into the container, so `--dirty` fails with "only available when using Git"; pass the changed paths explicitly |
| Static analysis | `ddev php vendor/bin/phpstan analyse` |
| Svelte types | `ddev exec npm run check` |
| JS/TS lint | `ddev exec npm run lint` |
| Install JS deps | `ddev exec npm ci` (never bare `npm install`) |
| Artisan generators | `ddev php artisan make:... --no-interaction` |

## What gets a failing test first

Rule 1 applies to behavior. It does not apply to declarative scaffolding, where a red-first cycle proves nothing.

| Kind of work | Approach |
|---|---|
| Endpoints, jobs, commands, policies, business rules | **Failing Pest feature test first.** Write it from the spec, watch it fail, then implement. |
| Audit events, tier limits, consent and privacy hooks | **Failing test first, always.** These fail silently in production; a test written afterwards only asserts what the code already does. |
| Migrations, config, `Route::domain()` skeletons | Implement, then a contract test pinning the outcome (connection resolves, route answers on the right host). |
| Svelte components, SCSS tokens, screens | Build against the `design/docs/` spec; verify with `npm run check` and `npm run lint`. Pest browser tests only where real interaction logic exists. |

Test quality: one behavior per test, named for the behavior, using factories and their existing states. Before writing a test, name the production change that would make it fail: if you cannot, the test asserts nothing. Assert on real behavior, never on mock behavior.

## Plan format

```markdown
# Phase NN: <Name>

**Goal:** one sentence.
**Specs:** every doc this plan was built from, with paths.
**Audit events:** the events this phase fires, or "none: no user/org data written".

## Constraints
Project-wide rules this phase must respect, values copied verbatim from the specs
(tier limits, error codes, enum names, route domains).

## Tasks

### Task N: <name>
**Files:** create / modify / test: exact paths.
**Behavior:** what it must do, from the spec.
**Who writes:** user | claude, with the reason (first instance of a pattern,
repetition of an established one, business-rule test, bulk data work).
**Read first:** the spec sections, rules files and doc pages needed before starting.
Required for every task the user writes.
- [ ] Failing test: <test name>: expected failure: <what and why>
- [ ] Implement
- [ ] Green: `ddev php artisan test --compact --filter=<Name>`

## Artifacts
Which of the sync checklist items this phase touches.

## Out of scope
What a reader might expect here but belongs to a later phase.
```

No placeholders, no "TBD". Before presenting: re-read it for contradictions, vague requirements, and anything a fresh implementer could read two ways: fix those inline.

## Debugging

When a test fails for a non-obvious reason, or a fix does not hold, stop patching and work the phases in order.

| Phase | Do | Done when |
|---|---|---|
| 1. Root cause | Read the full error and stack trace. Reproduce reliably. Check what changed. Gather evidence: `ddev php artisan tinker`, `read-log-entries`, `last-error`, `browser-logs`. | You can state what happens and why |
| 2. Pattern | Find working equivalents in this codebase. Read the reference implementation completely, not skimmed. List every difference, however small. | The differences are enumerated |
| 3. Hypothesis | State the cause as one testable claim. Change one thing. | Confirmed, or a new hypothesis |
| 4. Fix | Write the failing test that captures the bug, then fix the cause, not the symptom. | Test green, original symptom gone |

After three failed fixes, stop fixing: the architecture or your model of it is wrong. Say so to the user rather than attempting a fourth.

## The verification gate

Before any claim of done, passing, fixed or working:

1. Identify the command that proves the claim.
2. Run it fresh and in full, not a subset, not a remembered earlier run.
3. Read the whole output, including the exit code and the failure count.
4. If it does not confirm the claim, state the real status with the evidence.

| Claim | Requires |
|---|---|
| Tests pass | Test output in this session, 0 failures |
| Pint clean | Pint output, this run |
| Larastan clean | `phpstan clear-result-cache` **then** `phpstan analyse`, exit 0 |
| Types clean | `npm run check` output |
| Bug fixed | The original failing test, now green |
| Subagent finished | The diff, read, not the agent's own success report |

**Clear the Larastan result cache before claiming it is clean.** `.phpstan.cache` is
gitignored, so it exists locally and never in CI. A cached result can report `[OK] No
errors` against a state of the code that no longer holds, which is not a hypothetical:
it hid a real error here for several sessions, and only CI running cold caught it.
`ddev php vendor/bin/phpstan clear-result-cache` first, or CI is the only honest run.

## Artifact sync checklist

Same change as the code, every time:

- [ ] Route added or changed → `docs/api/openapi.json` **and** the `bruno/` collection
- [ ] New business rule → stable error code in `docs/validation.md`
- [ ] New **scheduled** Artisan command → `docs/scheduled-jobs.md`. Operational commands (deploy-time, ad hoc) are documented alongside their runbook instead, never in the schedule
- [ ] New personal-data field → `GenerateDataExportJob` coverage and the Tier 2 anonymization path, per `docs/features/privacy/`
- [ ] New audit event → `docs/features/audit/events.md`, with `visibility` set
- [ ] New consent type → `ConsentType` enum and `docs/features/privacy/consent.md`
- [ ] New durable convention discovered → record it with the Boost `record-rule` tool

## Migration safety

Production deploys are zero-downtime, so the previous release keeps serving while migrations run: old code meets new schema. And rolling code back never rolls the database back. Both constraints resolve to one rule.

**Every migration must leave the previous release working.**

Additive changes ship alone. Destructive or renaming changes split across releases: expand, migrate, contract:

| Release | Action |
|---------|--------|
| Expand | Add the new column or table. Write both old and new, read old |
| Migrate | Backfill, switch reads to new |
| Contract | Drop the old column, only once no deployed release references it |

Checks for any phase that touches schema:

1. **Would the currently deployed release still work against this schema?** If no, split the migration across releases.
2. **Is anything dropped, renamed, or narrowed?** Those never ship in the same release as the code that stops using them.
3. **Does this lock a large table?** Adding a column with a default, adding an index without `CONCURRENTLY`, or changing a type rewrites the table and blocks writes.
4. **Is the `down()` honest?** If it destroys data, say so in the migration, and treat PITR as the real revert path, never `migrate:rollback` on production.

Migrations run on both connections via `migrate:all`. Audit-database migrations are append-only by nature: never drop or rewrite audit columns, since the table is the compliance record.

## Observability review

Every phase that adds a route, job, command or exception type answers these before it is done. Never accept a library default without stating why it is right here. The point is a deliberate choice, explained, each time.

| Quota | What consumes it | The lever |
|---|---|---|
| **Errors** | Every reported exception | `ignore_exceptions` in `config/sentry.php`, plus `dontReport()`. Expected-and-handled conditions are not errors: validation failures, 404s, auth challenges, CSRF mismatches, rate limits, model-not-found |
| **Spans** | Every traced request × its queries, HTTP calls, cache ops | `traces_sample_rate`, or a `traces_sampler` closure for per-route rates: health checks and asset routes at 0, checkout and the Jobs Push API at 1.0 |
| **Logs** | Whatever the log channel ships | Ship `warning` and above. `debug`/`info` stay on the server |

Per-phase questions, answered in the plan, not afterwards:

1. **What new exception types does this phase introduce, and is each one a real error or an expected condition?** Expected conditions get added to the ignore list in the same change.
2. **Which new routes are high-volume or low-value to trace?** Those get their sample rate set explicitly.
3. **Could any payload this phase touches carry personal data into an exception or breadcrumb?** `send_default_pii` stays `false`, and anything risky gets scrubbed in `before_send`. This is a privacy requirement, not a quota one. See `docs/features/privacy/`.
4. **Does this phase add a background job whose failure would be invisible?** Failed jobs must surface, and retry storms must not each report.
5. **Does anything this phase introduces deserve to wake someone up?** Almost nothing does. The tiers and the rules are in `syoksheet-docs → infrastructure/operations.md`; the default for a new error type is notify, not page.

The free tier is 100,000 exceptions a month, with logs and traces retained three days; a single unfiltered loop can still exhaust that in a day. Better Stack is the destination, though the SDK is Sentry's, so the quota to watch is theirs and the ignore list is in `config/sentry.php`.

## Red flags

Catch yourself thinking any of these and stop. The thought is the signal, not the conclusion.

| Thought | Reality |
|---|---|
| "Too simple to need a test" | Simple code breaks. The test costs 30 seconds. |
| "I'll write the tests after" | A test written after passes immediately, which proves nothing. You never watched it fail, so you never proved it can catch the bug. |
| "I already checked it manually" | Ad-hoc, unrepeatable, and forgotten under pressure. |
| "Quick fix now, investigate later" | The first fix sets the pattern. Investigate now. |
| "It's probably X, let me change that" | Seeing the symptom is not understanding the cause. |
| "One more fix attempt" (after two) | Three failures means the architecture is wrong, not the line. |
| "Should pass now" / "seems fine" | Run the command. Confidence is not evidence. |
| "The spec is unclear, I'll pick something sensible" | Raise it. Improvised behavior becomes the de facto spec and nobody knows. |
| "I'll add the audit event once it works" | It will be forgotten, and it fails silently forever. |
| "Just the migration before approval" | Implementation is implementation. Wait for approval. |
| "I'll hardcode the limit for now" | Tier limits are config-driven from first appearance. |
| "I'll commit this so it isn't lost" | Never. The user commits. |
| "Faster if I just write this one" | The plan already said who writes it. Speed is not the goal; fluency is. |
| "They're stuck, I'll show them the code" | Ask which escalation level. Level 1 is the common case, not level 4. |
| "I'll look that up for them" | Learning the lookup is the point. Name the source and the search terms. |
| "They said it makes sense, so they understand it" | Recognition is not recall. Apply the explain-back rule. |

## Current repo state

Facts that affect the gates. **Phases 0 and 1 are closed. Phase 2 (design system) is next.** Staging is Phase 4, deliberately after auth, so it is not paid for while idle. Re-verify against the codebase rather than trusting this list.

- **Larastan is configured**: `phpstan.neon.dist` at level 9, `phpVersion: 80400`. The static-analysis gate is live and currently clean.
- **`.ai/rules` exists**: `index.md` maps globs to `general.md`. Read it before editing anything under `.ddev/**`, `.claude/**` or `CLAUDE.md`, and add to it with `record-rule`.
- **The local environment matches `docs/infrastructure/local-development.md`.** PostgreSQL 18 on both instances, the `syoksheet` database created by a `post-start` hook, `redis.conf` at production parity with its `#ddev-generated` marker deliberately removed, RustFS with `syoksheet-public-local` and `syoksheet-private-local` created by the same hook, Buggregator replacing Mailpit, mkcert trusting all four hostnames. `fail_on_hook_fail: true`, so a failed hook fails the start.
- **Horizon and Sentry are installed.** `laravel/horizon` and `sentry/sentry-laravel` are in `require`, with `config/horizon.php` and `config/sentry.php` published and configured. `@sentry/svelte` is in `package.json`, not yet wired into any entry point.
- **`bruno/` exists** with per-tag folders, and `BrunoSeeder` is in `database/seeders/`.
- Phase 1 shipped: the `audit` connection and its migrations path with role grants, the Redis DB split, `Route::domain()` across four hosts with five route files, the Inertia bootstrap and `resources/ts/` entry points, SCSS tokens, six CI workflows, `BusinessRuleException`, `migrate:all`. Still bare beyond that: no models, three default migrations, the `audit` connection configured, no `session` or `queue` Redis connections, and `resources/scss/app.scss` plus `resources/ts/domains/app/entry.ts` as stubs.
- **Four Phase 0 items were deliberately carried into Phase 1**, listed in that plan's "Noticed, deferred" table: Horizon's missing `staging` environment, the real supervisors, and per-domain host configuration.
