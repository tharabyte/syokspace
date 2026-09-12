# Audit: Database Schema

Tables on the **audit database** (`audit` connection). Append-only, forever retention, no FK constraints, no soft deletes, no `updated_at`.

> [!NOTE]
> This is a **separate database** from the primary, not a schema within it. Postgres cannot join or foreign-key across databases, which is what structurally enforces "references are stored as raw IDs". A schema would permit an accidental FK to `users` that quietly makes the eventual split to its own cluster impossible. Migrations run against the `audit` connection with their own path and history.

The audit database sits on the same managed cluster as the primary, as a separate database rather than a schema. That is what the raw-ID rule needs: Postgres cannot foreign-key across databases within a cluster any more than across clusters. A separate cluster would additionally give it its own failure domain, which the daily dump and the monthly `audit:archive` already largely cover; moving it there later is a `pg_dump syoksheet_audit` and a restore, with no application change.

## 🔐 Database Users

Append-only is enforced by Postgres permissions, not by application convention, so a bug, or a compromised app server, still cannot rewrite history.

| User | Grants | Used by |
|------|--------|---------|
| Application | `INSERT`, `SELECT` | `AuditLogJob` and every read path. **No `UPDATE`, no `DELETE`, ever** |
| Erasure | `UPDATE` on the anonymizable columns only | `gdpr:anonymize-accounts` and `gdpr:expire-identifiers`, and nothing else |

> [!WARNING]
> The second user exists because append-only and GDPR erasure genuinely conflict: erasure must modify existing rows (null the `causer_id`, strip personal fields from `properties` and `display`), which the application user cannot do. Granting `UPDATE` to the application user instead would dissolve the guarantee entirely. Splitting the identity keeps "the app cannot rewrite history" true while permitting the one modification the law requires, and makes the erasure path auditable in its own right, since it acts as a distinct database identity.

## 📋 audit_logs

Every significant platform event, written via `spatie/laravel-activitylog` configured for the `audit` connection. See [features/audit/implementation.md](../features/audit/implementation.md) for the write path and [features/audit/events.md](../features/audit/events.md) for the full catalog.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint | Internal key, never exposed. Part of the composite primary key `(id, created_at)`, which a partitioned table requires |
| log_name | varchar(100) | Domain: `auth`, `brags`, `organizations`, `teams`, `billing`, `gdpr`, `trust_safety`, `security`, `admin` |
| event | varchar(100) | Dot notation: `brag.verification_approved`, `team.permissions_changed` |
| causer_type | varchar(255) | Nullable: `App\Models\User`, `App\Models\Admin`, `System` |
| causer_id | uuid | Nullable: null for System events; set null on account erasure |
| subject_type | varchar(255) | Nullable: model class of the entity acted on |
| subject_id | varchar(36) | Nullable: uuid or bigint as string |
| organization_id | uuid | Nullable: org context, enables org-scoped audit views |
| visibility | varchar(20) | `internal` (admin only) or `management` (org Management team) |
| properties | jsonb | Event data: changed fields, before/after state, metadata |
| display | jsonb | Structured rendering context: `{ actor, subject, context }` |
| trace_id | char(32) | Nullable: the W3C trace-id of the request that caused the event. Links the row to its trace in Better Stack and to the application log lines from the same request |
| ip_address | varchar(45) | Nullable: null for System events, and nulled at 18 months by `gdpr:expire-identifiers` |
| user_agent | text | Nullable: null for System events, and nulled at 18 months by `gdpr:expire-identifiers` |
| created_at | timestamptz | Set on insert |

**Indexes:** `(log_name, event)`, `(causer_type, causer_id)`, `(subject_type, subject_id)`, organization_id, created_at, trace_id

**On `trace_id`:** only the 32-hex trace-id from `traceparent` is stored. The parent-id names a single span and changes constantly, so it means nothing in a compliance record, and the sampled flag is the observability vendor's concern rather than ours. It is null for System events fired outside any transaction. A value arriving on an inbound request (the Jobs Push API continues the caller's trace) is a correlation hint, never a key.

**On account erasure:** `causer_id` set null, personal fields in `properties` and `display` anonymized: performed by the **erasure user**, never the application user. Records are never deleted.

**Identifier expiry:** `gdpr:expire-identifiers` (daily, chunked) nulls `ip_address` and `user_agent` on rows older than 18 months. Forever retention of an event is defensible as a compliance record; forever retention of the IP address attached to it is not. It runs on the same erasure connection, reusing the grant Tier 2 already needs, so the application user still cannot modify a row.

### Partitioning

Partitioned by `RANGE (created_at)`, one partition per month, with a `DEFAULT` partition. Maintained by pg_partman. See [README.md](README.md).

**Nothing is ever dropped**, so the usual benefit of partitioning does not apply here. Three others do:

- **Vacuum stays bounded.** The table is written once and then touched by two update paths, `gdpr:expire-identifiers` past 18 months and Tier 2 erasure. Postgres updates by writing a new row version and leaving the old one dead, so on one forever-growing table vacuum sweeps everything repeatedly. Partitioned, the expiry job prunes to the partitions past 18 months and vacuum's work is bounded per partition.
- **Insert cost stays flat.** Six indexes on a table that grows forever means every insert descends six ever-deepening trees. Per-partition indexes stay small.
- **Detaching becomes possible later.** `audit:archive` already writes monthly to R2 forever, so old partitions could eventually be detached and served from cold storage on request, keeping the live table a working window. Without partitions that is a rewrite of the largest table we own. **The detach policy is deliberately not decided**: everything stays live until the table is big enough to know what the real query patterns are.

**Accepted cost:** queries with no date filter, notably "everything this person did" and "the history of this record", cannot prune and probe every partition, and planning time grows with partition count. The admin and org audit views therefore default to a recent window with an option to reach further back; compliance exports take the slow path, where nobody is watching.

**Granularity is monthly for consistency with the other partitioned tables.** Yearly would give ten partitions in a decade rather than 120, and the 18-month expiry boundary needs no month-level precision. Partition count is something to watch, not something to predict.

**The `DEFAULT` partition matters more here than anywhere else.** Without it, an audit write with no matching partition fails, and because `AuditLogJob` retries forever, audit logging stops silently while the platform keeps running. That is discovered during an investigation, looking for history that was never written. With it, rows land somewhere and the only cost is moving them later. It must stay near-empty: attaching a partition whose range overlaps rows already in the default forces Postgres to scan and lock it, so a full default makes maintenance slow. An alert on a non-empty default is part of the design, and pg_partman can both detect it and relocate the rows.

**Archival:** `audit:archive` dumps without `ip_address` and `user_agent`. Monthly dumps are kept forever and cannot be edited, so archiving those columns would preserve identifiers permanently and defeat the expiry on the live rows.

## 🚨 security_incidents

GDPR breach register: minimal compliance record only; operational incident management lives in external tooling, linked via `incident_url`.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| title | varchar(255) | Required |
| description | text | Required |
| severity | varchar(20) | `low`, `medium`, `high`, `critical` |
| status | varchar(20) | `open`, `investigating`, `resolved` |
| incident_type | varchar(100) | e.g. `data_breach`, `unauthorized_access` |
| discovered_at | timestamptz | Starts the 72-hour GDPR notification clock |
| resolved_at | timestamptz | Nullable |
| notification_sent_at | timestamptz | Nullable: when affected users/orgs were notified |
| incident_url | varchar(500) | Nullable: link to the operational incident |
| affected_data | text | Nullable: narrative of what data was involved |
| created_at | timestamptz | No `updated_at` |

## 🔗 security_incident_affected_records

Links incidents to affected users and organizations; drives notification targeting. Affected counts are always derived at query time, never stored.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| security_incident_id | bigint FK → security_incidents | Same database, FK allowed |
| affected_type | varchar(50) | `User` or `Organization` |
| affected_id | uuid | Raw ID, no cross-database FK |
| created_at | timestamptz | Set on insert |
