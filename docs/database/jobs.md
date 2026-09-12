# Jobs: Database Schema

Tables for job postings, their skill requirements, and candidate interest. Jobs arrive by manual posting or the Jobs Push API, never by pulling from external systems.

## 💼 job_postings

| Column | Type | Notes |
|--------|------|-------|
| id | uuid PK | Public identifier |
| organization_id | uuid FK → organizations | CASCADE |
| title | varchar(255) | As provided by the org |
| description | text | Required |
| occupation_id | bigint FK → occupations | Required at publish, SET NULL. See [taxonomy.md](taxonomy.md) |
| industry_id | bigint FK → industries | Nullable: defaults to the org's industry |
| employment_type | varchar(20) | `full_time`, `part_time`, `contract`, `internship` |
| is_remote | boolean | Default false |
| country_id | bigint FK → countries | Nullable. See [location.md](location.md) |
| state_id | bigint FK → states | Nullable |
| city_id | bigint FK → cities | Nullable |
| apply_url | varchar(500) | Nullable, the org's own application page |
| status | varchar(20) | `draft`, `published`, `closed`: manual transitions only, no auto-expiry |
| source | varchar(10) | `manual`, `api` |
| external_id | varchar(255) | Nullable, the org's own ID for Push API idempotency |
| published_at | timestamptz | Nullable |
| closed_at | timestamptz | Nullable |
| created_at, updated_at | timestamptz | Managed by Eloquent |
| deleted_at | timestamptz | Soft delete |

**Indexes:** organization_id, occupation_id, industry_id, status, published_at
**Unique:** `(organization_id, external_id)` where external_id is not null

## 🎯 job_posting_skills

Skill requirements, from the taxonomy only.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| job_posting_id | uuid FK → job_postings | CASCADE |
| skill_id | bigint FK → skills | Standard |
| is_required | boolean | true = required, false = nice-to-have: weighted differently in matching |
| created_at | timestamptz | Set on insert |

**Unique:** `(job_posting_id, skill_id)`

## 📨 match_alerts_sent

Scores are not stored. See [features/jobs/matching.md](../features/jobs/matching.md) for why, and for the retrieve-then-rank pipeline that replaced `match_scores`.

This table exists for one reason: a user is alerted at most once per posting, and something has to remember that. It is bounded by alerts actually sent, not by possible pairs.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| job_posting_id | uuid FK → job_postings | CASCADE |
| user_id | uuid FK → users | CASCADE |
| score | smallint | The score at the moment of alerting, kept for support questions, never read by matching |
| sent_at | timestamptz | Set on insert |

**Unique:** `(job_posting_id, user_id)`, which is what enforces "once"

## 🙋 job_interests

A user's "express interest" action on a posting. Personal data: deleted in Tier 1 erasure.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| job_posting_id | uuid FK → job_postings | CASCADE |
| user_id | uuid FK → users | CASCADE |
| created_at | timestamptz | Set on insert |

**Unique:** `(job_posting_id, user_id)`
