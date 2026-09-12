# Known Gaps

Things that are wrong, missing or deliberately accepted in the codebase right now, and that no build phase owns. A gap listed here is one somebody has looked at and decided not to fix yet, with the reasoning recorded so the next person does not rediscover it.

This is not a backlog. Work with a phase belongs in `.claude/work/plans/implementation-order.md`; product questions with no answer belong in `syoksheet-docs → product/open-questions.md`; things that must be true on launch day belong on the launch checklist in `syoksheet-docs → infrastructure/operations.md`.

## ⚠️ Open gaps

| Gap | Impact | Why it is still open |
|-----|--------|----------------------|
| `before_send` does not scrub personal data | Personal data can reach exception context, request payloads and breadcrumbs, which makes Better Stack a processor holding more than it should | Required before launch and tracked on the launch checklist in `syoksheet-docs → infrastructure/operations.md`. `send_default_pii` is `false` in the meantime, which limits but does not eliminate the exposure. **It must be unit tested.** Staging exercises it and catches mechanical failures, a callback that throws or scrubbing never wired up, but not data-shaped ones: staging holds synthetic data, and the field a rule misses is one that only exists in production |
| No `traces_sampler`; every route shares one global sample rate | Health checks and asset routes are traced at the same rate as checkout and the Jobs Push API, so the span quota is spent on requests nobody will look at | `config/sentry.php` takes a single global rate today. Costs money rather than correctness, so it waits until there is real traffic to size it against |
| The Inertia SSR gateway sets no HTTP timeout | A hung renderer can hold a PHP-FPM worker for Laravel's default 30 seconds | Accepted deliberately. Capping it would mean carrying a copy of vendor code, which is not what the ecosystem does. `stale-if-error` limits the exposure to cold pages, and a listener on `SsrRenderFailed` reports failures that would otherwise be silent |
| `design/` has no owner and no deletion plan | Its pages carry behavior and accessibility rules that Figma does not usually hold: validate-on-blur, focus return, truncation order, the whole App Shell contract. Deleting it loses them | Those rules need a home first: `.ai/rules` for what constrains code, this `docs/` tree for the rest. `CLAUDE.md`'s Frontend section and the DesignSync instruction both describe `design/` as it stands and would need rewriting with it. Raised in Phase 2 |

## 📋 Adding to this file

A gap earns a row when all three are true: it is real and reproducible, nothing in the current plan fixes it, and someone has decided that is acceptable for now. Record the impact honestly, including the case where it bites, and say what would change the decision.

Remove the row when the gap is closed. This file holds current truth only, matching the pruning policy in `syoksheet-docs → product/decisions.md`.
