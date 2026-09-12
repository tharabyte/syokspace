# Scheduled Jobs

Canonical list of all scheduled Artisan commands. Feature specs link here for frequencies; the scheduler cron runs `php artisan schedule:run` every minute via Forge.

## 🕐 Schedule

| Command | Frequency | What |
|---------|-----------|------|
| `horizon:snapshot` | Every 5 min | Queue metrics for the Horizon dashboard. Without it the metrics page stays blank |
| `verification:expire-requests` | Daily | Expire pending verification requests older than 30 days, clearing `verifier_name` and `verifier_email` as they expire |
| `dns:check-pending` | Every 4 h | Retry pending DNS checks (max 18 attempts) |
| `dns:reverify` | Daily | 6-month re-verification + grace period checks |
| `dns:check-grace-expired` | Daily | Revoke verification when grace periods lapse |
| `org:finalize-departures` | Daily | Remove members after the 7-day departure notice |
| `org:expire-transfers` | Daily | Expire pending ownership transfers after 7 days |
| `gdpr:process-deletions` | Daily | Tier 1 hard deletes for accounts past cooling off |
| `gdpr:anonymize-accounts` | Daily | Tier 2 anonymization for `tier1_complete` accounts |
| `gdpr:expire-identifiers` | Daily | Null `ip_address` and `user_agent` older than 18 months on `audit_logs`, `consent_records` and `agreement_acceptances`. Chunked; runs on the audit connection as the erasure user |
| `brags:purge-trash` | Daily | Erase brags whose `deleted_at` is older than 30 days, skipping users under a legal hold |
| `users:dormant-check-in` | Daily | Email accounts with no sign-in for 12 months, confirming the account is still wanted. Dormant accounts are never deleted |
| `moderation:release-stale-claims` | Hourly | Release moderation case claims older than 4 hours so an abandoned case returns to the queue |
| `enforcement:expire` | Daily | Lift enforcement actions past `ends_at`, clear `users.suspended_until`, notify the user |
| `moderation:flag-aging` | Daily | Mark moderation cases past their internal response target, by priority |
| `incidents:check-deadlines` | Hourly | 48 h / 24 h reminders on unresolved High/Critical incidents (72-hour GDPR deadline) |
| `taxonomy:sync` | Monthly | Re-sync ESCO + O*NET, crosswalk dedup, queue AI-assisted review |
| `analytics:cleanup` | Daily | Roll completed months into `analytics_monthly_aggregates`. Dropping expired `view_events` partitions is pg_partman's job, and this must run first so a month is aggregated before it is dropped |
| `db:run-partition-maintenance` | Daily | Call `partman.run_maintenance_proc()` on both connections. pg_partman creates partitions ahead and drops those past each table's retention, so no command owns drop logic of its own |
| `matching:refresh-frequencies` | Daily | Recompute `skill_frequencies`: how common each skill is among postings and among users. Retrieval weights by rarity, so stale shares make it less selective, never wrong |
| `audit:archive` | Monthly | Dump the audit DB to `syoksheet-audit-archive-{env}`, excluding `ip_address` and `user_agent`: forever retention |
| `billing:process-dunning` | Daily | Send day-7/12 dunning reminders; downgrade subscriptions past the 14-day grace |

## 💓 Heartbeats

Six commands ping a monitoring URL on success, so their **silence** raises an alert. Nothing else notices a dead cron: every page keeps serving while erasure, dunning and archival quietly stop.

| Command | Why it is watched |
|---------|-------------------|
| The scheduler itself | Fires every run, so a dead cron alerts within minutes rather than at the next job's window |
| `gdpr:process-deletions` | Erasure carries a legal deadline |
| `gdpr:anonymize-accounts` | Same |
| `billing:process-dunning` | Money |
| `db:run-partition-maintenance` | A missing partition quietly fills the default one |
| `audit:archive` | Monthly, so silence is easiest to miss here |

Wire them with `->pingOnSuccess()`, reading the URL from `config('monitoring.heartbeats.*')`. **A null URL skips the ping**, which is what keeps local and staging silent and makes adding or moving a heartbeat an environment change rather than a code change. Never ping on failure: a missing ping is the signal.

The other seventeen commands are deliberately unwatched. Twenty-two heartbeats would be twenty-two alert sources, most of which can slip a day without consequence.

Provider and monitor allocation live in syoksheet-docs → infrastructure/operations.md.

## 🔗 Job → Spec Map

| Command | Spec |
|---------|------|
| `verification:expire-requests` | [features/brags/verification.md](features/brags/verification.md) |
| `dns:*` | [features/organizations/dns-verification.md](features/organizations/dns-verification.md) |
| `org:*` | [features/organizations/endpoints.md](features/organizations/endpoints.md) |
| `gdpr:process-deletions`, `gdpr:anonymize-accounts` | [features/privacy/account-deletion.md](features/privacy/account-deletion.md) |
| `gdpr:expire-identifiers` | [database/audit.md](database/audit.md) |
| `brags:purge-trash` | [features/brags/endpoints.md](features/brags/endpoints.md) |
| `users:dormant-check-in` | [features/users/profile.md](features/users/profile.md) |
| `moderation:*`, `enforcement:expire` | [features/trust-safety/endpoints.md](features/trust-safety/endpoints.md) |
| `incidents:check-deadlines` | [features/privacy/incidents.md](features/privacy/incidents.md) |
| `taxonomy:sync` | [features/taxonomy/import.md](features/taxonomy/import.md) |
| `analytics:cleanup` | [database/analytics.md](database/analytics.md) |
| `db:run-partition-maintenance` | [database/README.md](database/README.md) |
| `matching:refresh-frequencies` | [features/jobs/matching.md](features/jobs/matching.md) |
| `audit:archive` | [features/audit/implementation.md](features/audit/implementation.md) |
| `billing:process-dunning` | [features/billing/lifecycle.md](features/billing/lifecycle.md) |
