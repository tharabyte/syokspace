# Trust & Safety: Endpoints & Implementation

The reporting intake, the moderation queue, enforcement and appeals. Product behavior in syoksheet-docs → features/trust-safety.md.

## 🔌 Reporting

| Route | Auth | Behavior |
|-------|------|----------|
| `POST /api/v1/reports` | Session | Report from inside the product: `{ subject_type, subject_id, category, detail }`. Rate limited per user |
| `POST /api/reports` | None | The public form on the apex: `{ url, category, detail, email? }`. Turnstile required, rate limited per IP with `report_rate_limited`. The URL is resolved to a subject; an unresolvable URL is still accepted and queued for manual identification |

Both paths find or create the open case for the subject and attach the report to it. A subject with no open case gets one, at a priority derived from the category.

Confirmation of receipt is sent when an address is available: the account's address for a signed-in reporter, the supplied address otherwise.

## 🔌 Queue and decisions

All under `/api/admin/v1`, all requiring a Trust & Safety or Super Admin team permission.

| Route | Permission | Behavior |
|-------|-----------|----------|
| `GET /moderation/cases` | `moderation.view` | Queue, filterable by status, priority, subject type and assignment. Ordered by priority then age. Reporter identity is omitted unless the caller holds `moderation.reporter_identity` |
| `GET /moderation/cases/{case}` | `moderation.view` | Case detail: every report attached, the subject rendered with images blurred, prior cases against the account with their outcomes, and the suggested rung. Fires `moderation.case_viewed` |
| `POST /moderation/cases/{case}/claim` | `moderation.decide` | Assign to the caller. 409 when already claimed by someone else |
| `POST /moderation/cases/{case}/release` | `moderation.decide` | Drop the claim |
| `POST /moderation/cases/{case}/decide` | `moderation.decide` | `{ decision, decision_ground, decision_rule, decision_facts, restriction_days?, capability?, deviation_note? }`. 422 when the decision differs from `suggested_decision` and no note is given. 422 for `terminate` without a second approval |
| `POST /moderation/cases/{case}/approve` | `moderation.approve_severe` | Second approval for `terminate` or a domain-verification revocation. 422 when the approver is the deciding admin |

**Recusal** is checked on claim: an admin who belongs to the organization involved, or who is connected to the subject account, is refused with `code: recusal_required`.

## ⚙️ Applying a decision

Closing a case writes an `enforcement_actions` row and applies the effect in one transaction:

| Decision | Effect |
|----------|--------|
| `dismiss` | No action row. Reporters are told the outcome |
| `warn` | Action row only. The user is notified |
| `remove_content` | The subject is removed by its own domain rule: a brag is trashed, a posting closed, a verification comment cleared, a profile field nulled |
| `restrict` | `capability` is switched off for the account until `ends_at` |
| `suspend` | `users.suspended_until` and `users.suspension_reason = moderation` are set; sessions and tokens are revoked |
| `terminate` | The account is suspended indefinitely and enters the erasure pipeline. Requires a second approver |
| `revoke_verification` | The verification is removed and the verifier is told why |
| `revoke_domain_verification` | The organization loses DNS verification and every verification it issued. Requires a second approver |

A user under an active legal hold cannot be terminated: erasure is paused, so closing the account would strand it. The endpoint returns 422 with `code: legal_hold_active`.

## 📨 Notifications

Enforcement notices bypass `notification_preferences` entirely. Every other category is opt-out; a statement of reasons is not.

| Recipient | Trigger | Contents |
|-----------|---------|----------|
| Affected user | Any enforcement | The statement of reasons rendered from the structured fields, plus the signed appeal link |
| Reporter | Case closed | Whether action was taken. Never which sanction, never the subject's details |
| Reporter | Report received | Confirmation, when an address is available |

## 🔌 Appeals

| Route | Auth | Behavior |
|-------|------|----------|
| `GET /appeals/{case}` | Signed URL | The appeal form, reachable while suspended. Valid six months from the decision |
| `POST /appeals/{case}` | Signed URL | `{ statement }`. 409 when an appeal already exists for the case |
| `GET /api/admin/v1/moderation/appeals` | `moderation.appeal_review` | Open appeals |
| `POST /api/admin/v1/moderation/appeals/{appeal}/decide` | `moderation.appeal_review` | `{ status: upheld\|overturned, outcome_reason }`. 422 when the reviewer is the admin who decided the case |

Overturning lifts every `enforcement_actions` row from that case immediately, restores the account, and excludes the case from the history shown on future cases against that account.

The outcome message carries notice of out-of-court dispute settlement and judicial remedy, which Article 20 requires.

## ⏱️ Scheduled work

| Command | Frequency | What |
|---------|-----------|------|
| `moderation:release-stale-claims` | Hourly | Release claims older than 4 hours so an abandoned case returns to the queue |
| `enforcement:expire` | Daily | Lift enforcement actions past `ends_at`, clear `users.suspended_until`, notify the user |
| `moderation:flag-aging` | Daily | Mark cases past their internal response target, by priority |

See [scheduled-jobs.md](../../scheduled-jobs.md).

## 📏 Rules

- One open case per subject, enforced by a partial unique index.
- Priority is derived, never entered.
- Reporter identity is never visible to the affected user, in any view, including the audit records they can see.
- Every case view is audited, not only decisions.
- `automated_detection` is always false. Nothing here decides by automated means, which Article 20 requires.

## 📋 Audit Events

`report.submitted`, `moderation.case_viewed`, `moderation.case_assigned`, `moderation.decided`, `moderation.second_approval_granted`, `enforcement.applied`, `enforcement.lifted`, `appeal.submitted`, `appeal.decided`, `reporter.suspended`. See [../audit/events.md](../audit/events.md).

## 🗄️ Tables

See [database/trust-safety.md](../../database/trust-safety.md).
