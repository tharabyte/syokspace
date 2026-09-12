# Brags: Endpoints & Implementation

Brag CRUD with abuse rate limiting and field locking. Product behavior (fields, place field, business rules) in syoksheet-docs → features/brags.md.

## 🔌 Endpoints

| Route | Behavior |
|-------|-----------|
| `GET /api/v1/me/brags` | Own brags: timeline order (`date_start` desc), filterable by skill, tag, org, date; paginated |
| `POST /api/v1/me/brags` | Create: title, description, date_start, place_text, occupation_id, visibility required. No tier limit. Abuse rate limited (429 `brag_creation_rate_limited`) |
| `GET /api/v1/me/brags/{brag}` | Detail with tags, links, attachments, skills, collaborators, verifications |
| `PATCH /api/v1/me/brags/{brag}` | Update: locked fields rejected while `is_locked` (see below) |
| `DELETE /api/v1/me/brags/{brag}` | Move to trash (`deleted_at` set). Removed from the wall, search, matching and every public page immediately |
| `POST /api/v1/me/brags/{brag}/restore` | Restore from trash while it is still there |
| `DELETE /api/v1/me/brags/{brag}/permanent` | Erase now, honoring an explicit erasure request without waiting for the sweep |
| `POST /api/v1/me/brags/{brag}/unlock` | Removes ALL verifications, unlocks fields; `on_verification` visibility reverts to `private`. Always audited (`brag.unlocked`) |
| `POST /api/v1/me/brags/{brag}/attachments` / `DELETE .../attachments/{attachment}` | Upload to `syoksheet-private-{env}` / remove. **Pro only**: Free has no attachments (`code: attachment_requires_pro`) |
| `GET /api/v1/me/brags/{brag}/history` | The brag's contextual activity: audit log filtered by subject |

## 🔒 Field Locking

Once any verification exists, `is_locked = true` and these fields reject updates: `title`, `description`, `date_start`, `date_end`, `place_text`, `organization_id`, `occupation_id`, the factual claims verifiers vouched for.

Always editable: `position_text`, `visibility`, `is_confidential`, `industry_id`, tags, links, attachments, collaborators.

## 📍 Place Handling

- Org selected from the DNS-verified suggestions → `organization_id` set.
- Freeform → `place_text` as typed + `place_normalized` (lowercased, trimmed, punctuation-stripped) for later auto-link matching.

## 📏 Enforcement

- Creation is rate limited per user on every plan, from `config('abuse.brags.per_hour')` and `config('abuse.brags.per_day')`, returning 429 `brag_creation_rate_limited`. There is no tier limit on brag count.
- Downgrade hides attachments on unverified brags, never the brags themselves. Personal and org billing are fully independent, so an organization plan never lifts a member's personal limits. See [../billing/lifecycle.md](../billing/lifecycle.md).
- Visibility `on_verification` → treated as private until the first verification lands, then public.

## 📋 Audit Events

`brag.created`, `brag.updated` (changed fields), `brag.deleted` (moved to trash, full before state), `brag.purged` (erased for good), `brag.visibility_changed`, `brag.unlocked`. Admin removal is `admin.brag_removed` in the `admin` domain, and removal through a moderation case is `enforcement.applied`. See [../audit/events.md](../audit/events.md).

## 🗑️ Trash and Purge

A deleted brag sits in the trash for 30 days and is then erased completely by `brags:purge-trash`, verified ones included. Verification rows cascade away with it; the organization's proof of what it confirmed survives in the `brag.verification_approved` audit event, which carries a snapshot of the title and claim.

The sweep skips users under an active legal hold. Trashed brags remain in the data export while they exist.

## 🗄️ Tables

See [database/brags.md](../../database/brags.md).
