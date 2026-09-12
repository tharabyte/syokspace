# Database

Two PostgreSQL 18 instances. The primary database holds all application data; the audit database is a separate, append-only instance for compliance records.

## ⚙️ Conventions

| Convention | Rule |
|------------|------|
| Case | `snake_case` for all table and column names |
| Public IDs | `uuid` **v7**, always through Eloquent's `HasUuids`, which returns `Str::uuid7()` in Laravel 13: users, brags, organizations, verifications, notifications. Never `Str::uuid()` (v4) and never `Str::orderedUuid()`, in models, factories or seeders. Time-ordered keys keep inserts local in the B-tree; random ones fragment the index on exactly the tables that grow |
| Internal IDs | `bigint`: junction tables, lookup tables, taxonomy, audit log |
| Timestamps | `timestamptz` on all `created_at`, `updated_at`, `deleted_at` columns |
| Soft deletes | users, brags, organizations, verifications |
| Enums | Stored as `varchar`, validated by PHP enums in the app, never DB enum types |
| Audit DB | Separate connection (`audit`). No FK constraints, no `updated_at`, no soft deletes. Append-only forever. |

## 📂 Files

| File | Domain | Tables |
|------|--------|--------|
| [users.md](users.md) | Users & auth | users, user_emails, social_accounts, password_reset_tokens, passkeys, notifications |
| [organizations.md](organizations.md) | Orgs & teams | organizations, org_members, org_teams, org_team_members, org_domains, org_invitations, org_join_requests, org_departures, ownership_transfers, dns_verifications, sso_configs, org_wall_pins, org_webhooks, org_webhook_deliveries |
| [brags.md](brags.md) | Brags & verification | brags, brag_tags, brag_attachments, brag_links, brag_collaborators, brag_skills, verification_requests, verifications, verification_rejections |
| [taxonomy.md](taxonomy.md) | Taxonomy | data_providers, occupation_categories, occupations, occupation_aliases, occupation_provider_mappings, skill_categories, skills, skill_aliases, skill_provider_mappings, occupation_skills, industries, industry_provider_mappings, skill_frequencies, skill_neighbors |
| [jobs.md](jobs.md) | Jobs | job_postings, job_posting_skills, match_alerts_sent, job_interests |
| [location.md](location.md) | Location reference | countries, states, cities |
| [billing.md](billing.md) | Billing | subscriptions, webhook_events |
| [analytics.md](analytics.md) | In-product analytics | view_events, analytics_monthly_aggregates |
| [privacy.md](privacy.md) | Data privacy | consent_records, agreement_acceptances, user_data_export_requests, account_deletion_requests, legal_holds, email_suppressions |
| [trust-safety.md](trust-safety.md) | Trust & safety | reports, moderation_cases, enforcement_actions, moderation_appeals, reporter_suspensions, incidents, incident_attachments |
| [admin.md](admin.md) | Admin | admins, roles, permissions, model_has_roles, model_has_permissions, role_has_permissions |
| [audit.md](audit.md) | Audit DB *(separate instance)* | audit_logs |

## 🧩 Partitioning

Three tables are partitioned by `RANGE (created_at)`, one partition per month, each with a `DEFAULT` partition as a catch-all.

| Table | Retention |
|-------|-----------|
| `view_events` | 90 days |
| `notifications` | 90 days |
| `org_webhook_deliveries` | 30 days |
| `audit_logs` (audit connection) | Forever. Partitioned for vacuum and index locality, never dropped. See [audit.md](audit.md) |

**pg_partman does the maintenance.** It creates partitions ahead and drops those past retention, so no application command owns drop logic. `db:run-partition-maintenance` calls `partman.run_maintenance_proc()` daily on both connections; pg_cron was not used because managed providers usually restrict it to a single database and there are two here.

Three consequences worth knowing before touching these tables:

- **The primary key must include `created_at`**, so it becomes composite. On all three the id is internal and referenced by nothing, so this costs nothing.
- **Migrations for these tables are raw SQL.** Laravel's schema builder cannot express `PARTITION BY`, so the table definition and every later alteration drop to `DB::statement()`.
- **A test creating a backdated row needs somewhere for it to land.** The `DEFAULT` partition absorbs it. A non-empty default in production means maintenance stopped running, and pg_partman can report it.

**Why not on the fly.** Creating a partition when a row needs one requires DDL rights on the write path, takes an exclusive lock on the parent at an unpredictable moment, and races between concurrent inserts. pg_partman runs inside the database instead, which also means the application role never holds the rights to create or drop a partition. On the audit database that property is the whole point.

On the audit connection the same rules apply, and the `DEFAULT` partition matters most there: a failed audit write stops audit logging silently, because `AuditLogJob` retries forever. See [audit.md](audit.md).

## 🗂️ Table Summary

**Primary database: 74 tables**, plus Laravel's own `failed_jobs` and `job_batches`, which the framework's queue migration creates and no domain owns.

| Domain | Count | Tables |
|--------|------:|--------|
| Users & auth | 5 | `users`, `user_emails`, `social_accounts`, `password_reset_tokens`, `passkeys` |
| Notifications | 1 | `notifications` |
| Orgs & teams | 14 | `organizations`, `org_members`, `org_teams`, `org_team_members`, `org_domains`, `org_invitations`, `org_join_requests`, `org_departures`, `ownership_transfers`, `dns_verifications`, `sso_configs`, `org_wall_pins`, `org_webhooks`, `org_webhook_deliveries` |
| Brags | 9 | `brags`, `brag_tags`, `brag_attachments`, `brag_links`, `brag_collaborators`, `brag_skills`, `verification_requests`, `verifications`, `verification_rejections` |
| Taxonomy | 15 | `data_providers`, `occupation_categories`, `occupations`, `occupation_aliases`, `occupation_provider_mappings`, `skill_categories`, `skills`, `skill_aliases`, `skill_provider_mappings`, `occupation_skills`, `industries`, `industry_provider_mappings`, `taxonomy_translations`, `skill_frequencies`, `skill_neighbors` |
| Jobs | 4 | `job_postings`, `job_posting_skills`, `match_alerts_sent`, `job_interests` |
| Location | 3 | `countries`, `states`, `cities` |
| Billing | 2 | `subscriptions`, `webhook_events` |
| Analytics | 2 | `view_events`, `analytics_monthly_aggregates` |
| Privacy | 6 | `consent_records`, `agreement_acceptances`, `user_data_export_requests`, `account_deletion_requests`, `legal_holds`, `email_suppressions` |
| Trust & safety | 7 | `reports`, `moderation_cases`, `enforcement_actions`, `moderation_appeals`, `reporter_suspensions`, `incidents`, `incident_attachments` |
| Admin | 6 | `admins`, `roles`, `permissions`, `model_has_roles`, `model_has_permissions`, `role_has_permissions` |

**Audit database: 1 table**

| Domain | Count | Tables |
|--------|------:|--------|
| Audit | 1 | `audit_logs` |
