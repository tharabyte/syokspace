# Data Privacy: Database Schema

Tables for GDPR consent tracking, agreement acceptance, data export requests, account deletion requests, legal holds and contact suppression. All on the primary database.

## ✅ consent_records

Append-only log of every consent action. Each row is a single grant or withdrawal, never updated. The most recent row per `(user_id, consent_type)` is the current state. On account erasure the rows are deleted with the account: a row with `user_id` nulled proves nothing about a person, and the `consent.given` audit event says the same thing on a database the application cannot rewrite.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| user_id | uuid FK → users | CASCADE |
| consent_type | varchar(50) | `MarketingEmails`, `Analytics`, `Marketing`, `CandidateVisibility`: `ConsentType` enum |
| action | varchar(20) | `given`, `withdrawn` |
| policy_version | varchar(50) | Privacy policy version in effect at the time |
| ip_address | varchar(45) | IPv4 or IPv6. Nulled at 18 months by `gdpr:expire-identifiers` |
| user_agent | text | Nulled at 18 months by `gdpr:expire-identifiers` |
| created_at | timestamptz | No `updated_at` |

**Index:** `(user_id, consent_type)` for latest-consent queries

`CandidateVisibility` is defined in the enum from day one but dormant until the jobs feature ships. There is no `AiProcessing` type: matching is a fixed formula and no personal data reaches an AI provider, so a consent for it would ask permission for something that never happens.

## ✍️ agreement_acceptances

Append-only proof that a user accepted the service agreements and acknowledged the privacy policy. Separate from `consent_records` because a contract cannot be withdrawn while the account continues, so the `given`/`withdrawn` action has no meaning here. The newest row per `(user_id, document)` is what the user currently stands on; anything older triggers the re-acceptance modal.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| user_id | uuid FK → users | CASCADE |
| document | varchar(50) | `service_agreements` or `privacy_policy` |
| version | varchar(50) | The dated version in force, matching the file name under `resources/legal/` |
| accepted_at | timestamptz | Required |
| ip_address | varchar(45) | Evidence of the act. Nulled at 18 months |
| user_agent | text | Evidence of the act. Nulled at 18 months |
| context | varchar(30) | `signup` or `reacceptance` |
| created_at | timestamptz | No `updated_at`, rows are never modified |

**Index:** `(user_id, document)`

A material change to either document gives 30 days notice, then requires re-acceptance before the app is usable. Age is not recorded here or anywhere else: the minimum of 18 lives in the service agreements, and accepting them is the attestation.

## 📦 user_data_export_requests

One active request per user at a time, with a 30-day cooldown between completed requests.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| user_id | uuid FK → users | CASCADE |
| status | varchar(20) | `pending`, `processing`, `ready`, `expired`, `failed` |
| download_url | varchar(500) | Nullable: signed `syoksheet-private-{env}` URL, set when ready |
| expires_at | timestamptz | Nullable: 48 hours after ready |
| requested_at | timestamptz | Required |
| completed_at | timestamptz | Nullable |
| created_at, updated_at | timestamptz | Managed by Eloquent |

## 🗑️ account_deletion_requests

Tracks a deletion request through the 30-day cooling off and three-tier erasure.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| user_id | uuid FK → users | CASCADE |
| status | varchar(30) | `cooling_off`, `on_hold`, `tier1_complete`, `tier2_complete`, `completed`, `canceled` |
| requested_at | timestamptz | Required |
| cooling_off_ends_at | timestamptz | `requested_at` + 30 days |
| tier1_completed_at | timestamptz | Nullable |
| tier2_completed_at | timestamptz | Nullable |
| completed_at | timestamptz | Nullable |
| canceled_at | timestamptz | Nullable |
| created_at, updated_at | timestamptz | Managed by Eloquent |

A request belonging to a user under an active legal hold stalls at `on_hold` rather than being refused, so erasure resumes by itself when the hold lifts.

The full erasure pipeline (what each tier deletes or anonymises) is specified in [features/privacy/account-deletion.md](../features/privacy/account-deletion.md).

## ⚖️ legal_holds

Pauses every automated erasure for one account: Tier 1, Tier 2 and the trash purge. Placed by an admin holding `legal_holds.manage`, never automatically. Article 17(3)(e) permits the pause where data is needed to establish, exercise or defend legal claims, and Article 12 requires the user to be told their request is paused and why.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| user_id | uuid FK → users | CASCADE |
| reason | text | Why the hold exists. Internal only |
| placed_by | uuid FK → admins | A hold always has an author |
| placed_at | timestamptz | Required |
| expires_at | timestamptz | Nullable. A hold with no end date is one nobody remembers to lift |
| released_at | timestamptz | Nullable. Released rather than deleted, so the history survives |

**Index:** `user_id` filtered on `released_at is null`

## 🚫 email_suppressions

Addresses that must never be contacted again, populated by the stop-contact link in every verification request email and by a verifier's erasure request. Storing the addresses themselves would mean keeping a permanent list of people who asked to be forgotten, so the table holds only a hash: matching works, retention does not.

| Column | Type | Notes |
|--------|------|-------|
| id | bigint PK | Internal key, never exposed |
| email_hash | varchar(64) | Unique. Hashed address, never the address |
| reason | varchar(30) | `verifier_opt_out` or `erasure_request` |
| created_at | timestamptz | No `updated_at` |

Checked before any verification request is sent. It suppresses outbound contact only and is never used to look anyone up.
