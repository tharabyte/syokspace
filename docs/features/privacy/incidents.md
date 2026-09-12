# Incidents: Implementation

The GDPR register for personal data incidents, and the public notice pages that accompany them. Product behavior in syoksheet-docs → features/privacy.md.

**Not outages.** Those live in Better Stack. A database cannot record its own host being down, and an outage has no affected data subjects, no 72-hour clock and nobody to notify. The two share only the word.

## 🔌 Endpoints

All require `incidents.manage` (Compliance / Super Admin).

| Route | Behavior |
|-------|-----------|
| `GET /api/admin/v1/incidents` | List, ordered by time remaining on the clock. Usually empty, which is the point |
| `POST /api/admin/v1/incidents` | Record one: title, incident_type, severity, `discovered_at`, `report`. Four fields fillable in ninety seconds |
| `GET /api/admin/v1/incidents/{incident}` | Detail: the facts, the clock, the four narrative fields, attachments |
| `PATCH /api/admin/v1/incidents/{incident}` | Status, `findings`, `assessment`, `resolution`, `affected_count`, `notified_at`, `external_ref` |
| `POST /api/admin/v1/incidents/{incident}/attachments` | Upload evidence to `syoksheet-private-{env}` |
| `DELETE /api/admin/v1/incidents/{incident}/attachments/{attachment}` | Remove one |

**There is no notify endpoint.** Notification is sent outside the platform, and `notified_at` records that it happened. See below.

## 🖥️ Screens

Four, and deliberately no more. Under pressure a person wants a form and a clock, not a dashboard.

| Screen | Purpose |
|--------|---------|
| List | Open incidents with time remaining |
| Record new | The four fields you fill while still rattled |
| Detail | Facts, clock, the four narrative fields, attachments |
| Public notice | Not admin. See below |

## ✍️ The four narrative fields

They fill at different points, which is why they are separate rather than one box.

| Field | Written | Holds |
|-------|---------|-------|
| `report` | Minute one | What happened, when and how you found out. Incomplete by design |
| `findings` | During investigation | Root cause, real scope, which data was involved |
| `assessment` | Before deciding | Notifiable or not, to whom, **and why**. Most incidents end here, and this is what a regulator reads |
| `resolution` | At close | What was fixed, and what stops it recurring |

Markdown, rendered with `league/commonmark`, the same machinery as the legal pages. No editor library reaches the frontend.

## 🔎 Scoping is manual, always

No query can find the affected accounts generically, because every incident has a different shape. A bug needs application and access logs correlated; a public bucket needs object access logs; a misdirected email needs the send log; a supplier breach needs whatever they tell you.

The platform's job is to hold the answer, not produce it: `affected_count` as a number, and the exported list as an attachment.

> [!NOTE]
> **What you logged before the incident decides whether you can scope it.** With no access logs you cannot tell who read what, and the only honest option becomes notifying everyone who might have been affected, which is far larger and more damaging than the truth. That is what access log retention buys, and why 30 days is a floor rather than a target.

## 📧 Notification

**Email, sent outside the platform.** Export the affected list, send through Resend or a mail merge, then record `notified_at` and attach the receipt.

**A public notice page** at `/security/notices/{date}` carries the detail, rendered from Markdown by the same pipeline as `/legal`. It exists so the email can be short.

**The email carries no links.** It says what happened and tells people to log in normally or visit the site themselves. A breach notification is the most imitated phishing email there is, and a message with nothing to click cannot be impersonated usefully.

There is no in-app notification. Email plus the public page is the channel set.

> [!WARNING]
> **Resend's send records expire on their retention, not yours.** Export the receipt when you send and attach it to the incident, or "prove you notified them" has no answer in three years.

## ⏱️ 72-Hour Reminder Job

`incidents:check-deadlines` (hourly), for `high`/`critical` incidents not yet resolved:

- 48 h remaining from `discovered_at` → internal email reminder
- 24 h remaining → second reminder

The clock runs from **discovery**, not from when the fault shipped. See [scheduled-jobs.md](../../scheduled-jobs.md).

One number, because both obligations that apply are 72 hours: the EU supervisory authority and the Malaysian Commissioner. Per-jurisdiction deadline tracking becomes a real problem only at the US state-law thresholds recorded in syoksheet-docs → legal/obligations.md.

## 📏 Rules

- The register holds **confirmed and suspected** incidents alike. Article 33 requires documenting the ones you decide not to report, and the assessment field is that decision.
- All incident data is `internal`, never visible to organizations beyond the notification itself.
- Attachments go to the private bucket and contain personal data. Erasure rewrites database rows, not files, so they are retained under Article 17(3)(e) like backups.

## 📋 Audit Events

`incident.created/updated/resolved/notified`. See [../audit/events.md](../audit/events.md).

Every change fires one, which is where immutability lives now that the record itself is editable.

## 🗄️ Tables

See [database/trust-safety.md](../../database/trust-safety.md).
