# How it works page

> **Archived, completed 2026-09-08.** `marketing/pages.md` no longer carries per-page content sections. The rules that bind this page are in its `📏 Rules every page obeys` table, and the claim-by-claim traces are in Task 2 below.

**Goal:** ship `/how-it-works` on the apex, explaining the verification mechanism in full for a visitor who read the three homepage steps and wants to know how a claim is actually stood behind.

**Specs:**
- `syoksheet-docs/marketing/pages.md`, the "🔍 How it works" section and the banned-claims table
- `syoksheet-docs/features/verification.md`, both verification paths and the rules
- `syoksheet-docs/features/dns-verification.md`, the TXT record, retries, re-verification and grace
- `syoksheet-docs/features/brags.md` and `features/billing.md:26`, field locking and attachment permanence
- `syoksheet-docs/features/collaborators.md`, collaborators cannot verify the same brag

**Audit events:** none. The page reads nothing and writes nothing; it has no database access at all.

## Constraints

- Marketing copy stays inline, not in translation files. Apex marketing pages are the exception; the list in CLAUDE.md includes this page.
- No prices, no billing cadence, no tier limits. Those live on `/pricing` only.
- The banned-claims table is binding: no "cryptographically vouch", no "signature", nothing described as live before it is.
- Every claim on the page traces to a spec line. This page's whole purpose is being the accurate one.

## Two spec gaps, dropped from scope

Both were promised by the `pages.md` section table and neither is decided anywhere. Raising rather than improvising.

1. **Whether a confirmation can be withdrawn.** `features/verification.md` has no revocation path. `features/billing.md:26` leans against one, arguing that hollowing out a verification a third party gave in good faith is unacceptable. Meanwhile `home/Index.page.svelte:67` already tells visitors every verification is "traceable, **revocable**, and never capped by plan", which no spec supports. This is the same class of error as the "Verification never capped" claim just removed.
2. **What happens when the confirmer leaves the organization.** Nothing in the docs decides it. An org confirmation is stated to carry the organization rather than the individual, which implies it survives, but implication is not a decision.

Neither is on the page until decided. Item 1 also needs the homepage word "revocable" removed or backed by a decision.

## Tasks

### Task 1: route and controller
**Files:** create `app/Http/Controllers/Public/HowItWorksController.php`; modify `routes/public.php`.
**Behaviour:** `GET /how-it-works` on the apex returns the Inertia page `how-it-works/Index`. Invokable controller, no dependencies, matching `ForOrganizationsController` exactly.
**Who writes:** claude. Third repetition of a pattern the user has already established; nothing to learn.
- [ ] Failing test: `ApexResponseTest` case asserting `/how-it-works` returns 200 on the apex host. Expected failure: 404, no route.
- [ ] Implement
- [ ] Green: `ddev php artisan test --compact --filter=ApexResponse`

### Task 2: the page
**Files:** create `resources/ts/domains/public/pages/how-it-works/Index.page.svelte`.
**Who writes:** claude, continuing the marketing pages already built this session.
**Behaviour:** `SiteHeader`, five `Band` sections, `ClosingCta`, `SiteFooter`, reusing `SectionHead`, `ImageSlot` and `Assurances`. SEO and OG meta matching the other apex pages, with a canonical URL.

Sections, every claim traced:

| Band | Content | Source |
|---|---|---|
| 01 What a confirmation is | Two paths. A person you name gets a one-time link, no account, expiring after 30 days, and states their relationship, an optional comment, and whether to show their name. Or the request enters an organization's queue where a member with permission approves. An achievement can hold several confirmations from both paths, and the organization badge is more prominent than a personal one | `verification.md` paths 1 and 2 |
| 02 Verifying a domain | One TXT record, `syoksheet-verify={org_code}-{user_code}`. Checked in the background, retried every four hours for up to 72. On success the badge shows, the wall goes live and the queue unlocks. Re-checked every six months; a failed check opens a 14-day grace period with daily checks during which the organization stays verified, and if it expires the badge, wall and queue are withdrawn until the record returns | `dns-verification.md` |
| 03 Why you cannot fake it | You can never approve your own achievement. No override, not even the organization's owner. Without it anyone could buy a domain, create an organization, pass verification and mint verified achievements for themselves. Where one person is the only approver, their own achievements stay unverified until someone else holds the permission. Collaborators cannot verify the same achievement | `verification.md` Rules, `collaborators.md` |
| 04 What holds afterwards | Any confirmation locks the achievement's core fields, and unlocking removes every confirmation on it. Attachments on confirmed achievements stay visible permanently even after a downgrade, because a verifier vouched while that evidence was on display. A verifier who signs up later with the same email finds their past confirmations already attached | `verification.md` Rules, `billing.md:26` |
| 05 What this is not | No cryptographic signature, no blockchain, no scraped employment record. A company proves it owns its domain, and a person who was there confirms the claim | `pages.md` banned claims |

Band 05 is the reason the page earns its length, and it is the one section that cannot be cut.

### Task 3: docs sync
**Files:** modify `syoksheet-docs/marketing/pages.md`.
**Who writes:** claude, documentation is not in scope for learning mode.
**Behaviour:** the section table gains the "why you cannot fake it" row, loses the promise about the confirmer leaving, and the scope table moves `/how-it-works` from Deferred to First pass.

## Artifacts

- `docs/api/openapi.json` and `bruno/`: **not touched.** Both describe the sold API on `api.`; an apex marketing page is not part of it, matching how `/for-organizations` and `/pricing` were handled.
- `docs/scheduled-jobs.md`, audit events, privacy, consent, validation: none apply.

## Out of scope

- Revocation and confirmer-departure copy, per the gaps above.
- Real screenshots. `ImageSlot` placeholders as on every other apex page.
- Translation keys, per the marketing copy exception.
