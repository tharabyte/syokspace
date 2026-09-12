# Trust & Safety: Database Schema

Tables for reporting, moderation cases, enforcement actions and appeals. All on the primary database. Product behavior in syoksheet-docs → features/trust-safety.md.

Decisions are stored as structured fields rather than prose, because Article 24 requires statements of reasons in that shape and Article 15 transparency reports are a query over the same columns.

## 📣 reports

One submission by one person about one thing. Never edited after insert.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| moderation_case_id | bigint FK → moderation_cases | The case this joined. Set at insert; a report always has a case |
| reporter_user_id | uuid FK → users | Nullable: null when the reporter was not signed in. SET NULL on erasure |
| reporter_email | varchar(255) | Nullable: only when an anonymous reporter chose to give one. Cleared once the outcome is sent |
| reporter_ip | varchar(45) | Abuse control on the public form. Nulled at 18 months by `gdpr:expire-identifiers` |
| category | varchar(50) | `impersonation`, `false_claim`, `offensive_content`, `spam`, `scam`, `discriminatory_posting`, `harassment`, `other` |
| detail | text | What the reporter wrote |
| outcome_sent_at | timestamptz | Nullable: when the reporter was told the result |
| created_at | timestamptz | No `updated_at`, rows are never modified |

**Indexes:** `moderation_case_id`, `reporter_user_id`, `(reporter_ip, created_at)` for brigading detection

## 🗂️ moderation_cases

One decision about one subject. A new report about a subject with an open case joins it; a report arriving after a case closed opens a new one, so episodes stay countable.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| subject_type | varchar(255) | `Brag`, `User`, `Organization`, `JobPosting`, `Verification`, `VerificationRequest` |
| subject_id | varchar(36) | uuid or bigint as string |
| status | varchar(20) | `open`, `in_review`, `actioned`, `dismissed` |
| priority | varchar(10) | `low`, `normal`, `high`, `urgent`. Derived from the categories reported, never entered by hand |
| assigned_to | uuid FK → admins | Nullable: the reviewer who claimed it |
| claimed_at | timestamptz | Nullable: released by `moderation:release-stale-claims` |
| decision | varchar(30) | Nullable until closed: `dismiss`, `warn`, `remove_content`, `restrict`, `suspend`, `terminate` |
| decision_ground | varchar(20) | Nullable: `illegal_content` or `terms_violation`. Required by Article 24 |
| decision_rule | varchar(100) | Nullable: the acceptable use clause relied on |
| decision_facts | text | Nullable: the facts relied on, sent to the affected user. Never names the reporter |
| automated_detection | boolean | Default false. Article 24 requires the field; nothing here is automated |
| territorial_scope | varchar(20) | `global` or `eu`. Article 24 field |
| restriction_days | integer | Nullable: 7 or 30 for a timed suspension, null for indefinite |
| suggested_decision | varchar(30) | Nullable: the rung the queue proposed, kept so deviation is measurable |
| deviation_note | text | Nullable: required when `decision` differs from `suggested_decision` |
| decided_by | uuid FK → admins | Nullable until closed |
| decided_at | timestamptz | Nullable until closed |
| second_approver_id | uuid FK → admins | Nullable: required for `terminate` and for revoking an organization's domain verification. Must differ from `decided_by` |
| second_approved_at | timestamptz | Nullable |
| created_at, updated_at | timestamptz | Managed by Eloquent |

**Indexes:** `(subject_type, subject_id)`, `(status, priority)`, `assigned_to`, `decided_at`

**One open case per subject** is enforced by a partial unique index on `(subject_type, subject_id)` where `status` is `open` or `in_review`.

## ⛔ enforcement_actions

What was actually applied, and whether it is still in force. Separate from the case because an account can carry more than one live restriction from different cases, and because lifting one must not disturb the record of the decision.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| moderation_case_id | bigint FK → moderation_cases | The decision that produced it |
| user_id | uuid FK → users | Nullable: null when the action was against an organization |
| organization_id | uuid FK → organizations | Nullable: set for organization-level actions |
| type | varchar(30) | `warn`, `remove_content`, `restrict`, `suspend`, `terminate`, `revoke_verification`, `revoke_domain_verification` |
| capability | varchar(40) | Nullable: for `restrict`, one of `verification_requests`, `job_posting`, `public_visibility` |
| starts_at | timestamptz | Required |
| ends_at | timestamptz | Nullable: null means indefinite |
| lifted_at | timestamptz | Nullable: set when expired by schedule or reversed on appeal |
| lifted_by | uuid FK → admins | Nullable: null when lifted by the scheduler |
| created_at | timestamptz | Set on insert |

**Indexes:** `(user_id, lifted_at)`, `(organization_id, lifted_at)`, `ends_at`

`users.suspended_until` and `users.suspension_reason` are the denormalized fast path the login check reads. This table is the record.

## 🔁 moderation_appeals

One appeal per case, from either side, within six months.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| moderation_case_id | bigint FK → moderation_cases | Unique: one appeal per case |
| appellant_type | varchar(20) | `subject` or `reporter` |
| appellant_user_id | uuid FK → users | Nullable: null for an anonymous reporter |
| appellant_email | varchar(255) | Nullable: how an anonymous appellant is reached |
| statement | text | What the appellant wrote |
| status | varchar(20) | `open`, `upheld`, `overturned` |
| outcome_reason | text | Nullable: the reasoned decision sent back |
| reviewed_by | uuid FK → admins | Nullable until decided. **Must differ from the case's `decided_by`** |
| reviewed_at | timestamptz | Nullable |
| created_at, updated_at | timestamptz | Managed by Eloquent |

Access is by signed URL from the statement of reasons, valid six months, because a suspended user cannot sign in. No token column is needed.

## 🚫 reporter_suspensions

Article 23: after a warning, notices from someone who repeatedly submits manifestly unfounded reports stop being processed.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| reporter_user_id | uuid FK → users | Nullable: null when identified by address hash alone |
| email_hash | varchar(64) | Nullable: for anonymous reporters, matching the pattern used by `email_suppressions` |
| warned_at | timestamptz | Required. A suspension without a prior warning is not permitted |
| suspended_until | timestamptz | Required |
| reason | text | Which reports were unfounded |
| created_at | timestamptz | Set on insert |

## 🚨 incidents

The GDPR register: every personal data incident, **confirmed or suspected, notifiable or not**. Article 33 requires documenting all of them, and the ones assessed as not notifiable are the majority.

**Not outages.** Those live in Better Stack, because a database cannot record its own host being down. The two share only the word.

On the primary database, not the audit database, because an incident record is edited over days as an investigation proceeds and the audit connection is append-only by grant. Immutability is not lost, it moves: every change fires an audit event.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| title | varchar(255) | Required |
| incident_type | varchar(100) | e.g. `data_breach`, `unauthorized_access`, `supplier_breach` |
| severity | varchar(20) | `low`, `medium`, `high`, `critical` |
| status | varchar(20) | `open`, `investigating`, `resolved` |
| discovered_at | timestamptz | Starts the 72-hour clock, which runs from discovery and not from when the fault shipped |
| affected_count | integer | Nullable. Article 33 requires stating approximate numbers, so it is a column rather than a sentence inside prose |
| report | text | Markdown. What happened, when and how you found out. Written in the first minutes and deliberately incomplete |
| findings | text | Nullable, Markdown. Root cause, actual scope, which data was really involved |
| assessment | text | Nullable, Markdown. **Whether it is notifiable, to whom, and why or why not.** The field a regulator reads, and the reason most incidents end here |
| resolution | text | Nullable, Markdown. What was fixed and what prevents recurrence |
| notified_at | timestamptz | Nullable. When affected people were emailed. Recorded by hand, because sending happens outside the platform |
| external_ref | varchar(500) | Nullable. Wherever the fuller record lives: a note today, a compliance platform's case later |
| created_at, updated_at | timestamptz | Managed by Eloquent |

**Index:** `(status, discovered_at)`

Four narrative fields rather than one, because they fill at different points and the labels prompt the questions that matter while somebody is rattled. Markdown, rendered with `league/commonmark`, the same machinery as the legal pages, so no editor library enters the frontend.

## 📎 incident_attachments

Evidence: the exported list of affected accounts, the send receipt, screenshots, a supplier's disclosure. Stored in `syoksheet-private-{env}`, never the public bucket.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| incident_id | bigint FK → incidents | CASCADE |
| file_name | varchar(255) | Standard |
| file_path | varchar(500) | `syoksheet-private-{env}` key |
| file_size | bigint | Standard |
| mime_type | varchar(100) | Standard |
| uploaded_by | uuid FK → admins | Accountability |
| created_at | timestamptz | Set on insert |

> [!WARNING]
> **These files contain personal data and erasure cannot reach inside them.** The affected-account export is a list of your users; the send receipt is a list of their addresses. Anonymization rewrites database rows, not files in object storage. Incident records are permanent, so these are retained under the legal-claims exemption in Article 17(3)(e), which is the same position already accepted for database backups. Stated here because "everything is anonymized on erasure" would otherwise be untrue.

## 🗄️ Related tables

| Table | Where |
|-------|-------|
| `users.suspended_until`, `users.suspension_reason` | [users.md](users.md) |
| `email_suppressions` | [privacy.md](privacy.md) |
| `legal_holds`, which pauses erasure of an account under investigation | [privacy.md](privacy.md) |
