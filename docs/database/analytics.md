# Analytics: Database Schema

Tables backing the in-product analytics dashboards (user walls, org walls, brag views). Views are recorded server-side on public endpoints; raw events are dropped at 90 days by partition while org monthly aggregates are kept forever.

## 👁️ view_events

One accepted view. Same-IP dedup within 24 h happens in Redis before insert: rejected views never reach this table.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint | Internal key, never exposed. Part of the composite primary key `(id, created_at)`, which a partitioned table requires |
| viewable_type | varchar(255) | `App\Models\User` (user wall), `App\Models\Organization` (org wall), `App\Models\Brag` |
| viewable_id | uuid | Required |
| ip_hash | varchar(64) | SHA-256 of IP + daily salt: dedup evidence without storing raw IPs |
| referrer | varchar(500) | Nullable, for top-referrer stats |
| created_at | timestamptz | Set on insert |

**Primary key:** `(id, created_at)`. **Index:** `(viewable_type, viewable_id, created_at)`

### Partitioning

Declaratively partitioned by `RANGE (created_at)`, one partition per month. This is the table partitioning exists for: written constantly, read with a date filter, and thrown away wholesale.

- Pruning is `DROP TABLE view_events_2026_09`, which is instant and frees the space immediately. A daily `DELETE` of ninety-day-old rows would leave dead rows behind, push constant vacuum work onto a busy table, and grow the index even though the row count is flat.
- Dashboard queries carry a date range, so Postgres reads one or two partitions instead of everything.
- pg_partman creates partitions ahead and drops expired ones. `analytics:cleanup` still runs first, so a month is aggregated before it is dropped. See [database/README.md](README.md) and [scheduled-jobs.md](../scheduled-jobs.md).

**Retention is uniform at 90 days**, for every viewable type. An earlier draft kept organization events for 12 months, which cannot work here: a partition is one month of rows and they are dropped together, so one table can have only one lifetime. The 12 months served a drill-down into individual raw rows from months ago that nothing in the product offers, while the monthly aggregates that actually feed org trend charts are kept forever regardless.

## 📈 analytics_monthly_aggregates

Org-level monthly totals, retained indefinitely for trend reporting.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| organization_id | uuid | No FK cascade: aggregates survive as raw IDs |
| month | date | First day of the month |
| metric | varchar(50) | `wall_views`, `brag_views` |
| value | bigint | Standard |
| created_at | timestamptz | Set on insert |

**Unique:** `(organization_id, month, metric)`

## 🎯 Derived Metrics (no tables)

Member activity and the verification funnel are computed at query time from `brags`, `verification_requests`, and `verifications`, no tracking tables.
