# Users: Database Schema

Tables for user accounts, email addresses, social logins, password resets, and in-app notifications.

## 👤 users

There is **no `email` column**: all emails live in `user_emails`.

| Column | Type | Notes |
|--------|------|-------|
| id | uuid PK | Public identifier |
| name | varchar(255) | Required |
| username | varchar(100) | Unique, nullable (set during profile setup) |
| custom_slug | varchar(30) | Unique, nullable. Pro custom wall URL; cleared on downgrade fallback |
| avatar_url | varchar(500) | Nullable, `syoksheet-public-{env}` |
| bio | text | Nullable |
| current_role | varchar(255) | Nullable, freeform display headline |
| current_company | varchar(255) | Nullable, freeform display |
| country_id | bigint FK → countries | Nullable. See [location.md](location.md) |
| state_id | bigint FK → states | Nullable |
| city_id | bigint FK → cities | Nullable |
| website_url | varchar(500) | Nullable |
| social_links | jsonb | Nullable |
| password | varchar(255) | Nullable (null for Google-only accounts) |
| email_verified_at | timestamptz | Nullable |

| locale | varchar(15) | Default `en`. BCP 47; see [localization.md](../localization.md) |
| plan | varchar(20) | Default `free` (`free`, `pro`) |
| is_open_to_work | boolean | Default false: requires the `CandidateVisibility` consent to enable |
| match_skill_ids | bigint[] | The deduplicated skills across all this user's achievements, rebuilt whenever their achievements or the skills on them change. A **GIN index** makes it queryable from both directions: does this user hold skill X, and which users hold skill X |
| match_occupation_ids | bigint[] | Same, for occupations |
| match_industry_ids | bigint[] | Same, for industries |
| notification_preferences | jsonb | Nullable, per-category email toggles, e.g. `{"verification": {"email": false}}`; null = all on. Categories: `verification`, `collaboration`, `organization`, `jobs` |
| suspended_at | timestamptz | Nullable: when the suspension began. Suspended users are 404 on public pages, 403 on login |
| suspended_until | timestamptz | Nullable: null means indefinite and lifted by hand. A date lifts itself via `enforcement:expire` |
| suspension_reason | varchar(20) | Nullable: `moderation`, `pending_deletion`, `admin_hold`. Separates a sanction from an account on its way out, which share `suspended_at` but need different messages and only one of which can be appealed |
| last_active_at | timestamptz | Nullable. Last sign-in, read by `users:dormant-check-in`. Dormant accounts are never deleted; the yearly email only confirms the account is still wanted |
| remember_token | varchar(100) | Laravel session persistence |
| created_at, updated_at | timestamptz | Managed by Eloquent |
| deleted_at | timestamptz | Soft delete |

**Indexes:** unique username, unique custom_slug, index plan, index is_open_to_work, index deleted_at, index country_id, **GIN** on match_skill_ids

### The match profile columns

`match_skill_ids`, `match_occupation_ids` and `match_industry_ids` are a derived cache of the user's own data, not new facts. They exist because scoring starts by asking "what does this person know", and gathering that across every achievement on every request is work with an answer that rarely changes.

They are safe to store where match scores were not, because they are an **input** with one source. A user's skills depend only on that user's achievements, so a single row is rebuilt on a single event. Match scores depended on the user, the posting and the taxonomy, three moving things, which is why keeping them true was so expensive.

Rebuilt when an achievement is created, edited or deleted, when its skills change, or when the profile location changes. One row, one update.

## 📧 user_emails

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| user_id | uuid FK → users | CASCADE |
| email | varchar(255) | Unique across the platform |
| type | varchar(20) | `primary`, `recovery`, `work` |
| is_verified | boolean | Default false |
| verified_at | timestamptz | Nullable |
| created_at, updated_at | timestamptz | Managed by Eloquent |

One `primary` and at most one `recovery` per user; unlimited `work` emails, one per org joined.

## 🔗 social_accounts

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| user_id | uuid FK → users | CASCADE |
| provider | varchar(50) | `google` |
| provider_id | varchar(255) | Unique per provider |
| provider_data | jsonb | Nullable |
| created_at, updated_at | timestamptz | Managed by Eloquent |

## 🔑 password_reset_tokens

Standard Laravel: email (PK), token, created_at.

## 🔑 passkeys

WebAuthn credentials, one row per registered device. Managed by Fortify over `laravel/passkeys`; the schema is the package's own and is documented here only so the domain model is complete.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| user_id | uuid FK → users | CASCADE |
| name | varchar(255) | User-supplied, e.g. "MacBook Pro" |
| credential_id | text | Unique. The authenticator's credential identifier |
| public_key | text | The credential's public key |
| sign_count | bigint | Replay protection counter |
| last_used_at | timestamptz | Nullable |
| created_at, updated_at | timestamptz | Managed by Eloquent |

A user may hold several. Deleted on account erasure. There are no TOTP columns anywhere: passkeys replaced two-factor entirely.

## 🔔 notifications

Single table covering all notifiable types via morph columns.

| Column | Type | Notes |
|--------|------|-------|
| id | uuid | Public identifier. Part of the composite primary key `(id, created_at)`, which a partitioned table requires |
| notifiable_type | varchar(255) | `App\Models\User`, `App\Models\Admin`, `App\Models\Organization` |
| notifiable_id | uuid | Matches the UUID PKs of all notifiable models |
| type | varchar(255) | Fully-qualified notification class name |
| data | jsonb | `title`, `body`, `action_url`, plus event-specific fields |
| read_at | timestamptz | Null = unread |
| created_at | timestamptz | No `updated_at` |

**Primary key:** `(id, created_at)`. **Index:** composite on `(notifiable_type, notifiable_id, read_at)`

### Partitioning

Declaratively partitioned by `RANGE (created_at)`, one partition per month, with roughly four alive at a time. pg_partman creates them ahead and drops those past 90 days, so no mass delete ever runs against a table that is written to constantly. See [README.md](README.md).

Setting `read_at` is safe: a row only moves between partitions if the partitioning column changes, and `created_at` is fixed at insert.

Marking one read looks it up by UUID with no date in the query, so all live partitions are checked. Four small index lookups is the right trade at this size. UUIDv7 encodes its own creation time, so the partition could be derived from the ID instead, but that ties ID generation, the partitioning scheme and every query site together, and it fails silently: one ID created any other way sends the lookup to the wrong partition and returns "not found" for a row that exists. Not worth it for four partitions.
