# Verification: Endpoints & Implementation

The verification request lifecycle for both paths: personal (tokened email link) and organization (queue). Product behavior in syoksheet-docs → features/verification.md.

## 🔌 Owner Endpoints

| Route | Behavior |
|-------|-----------|
| `POST /api/v1/me/brags/{brag}/verification-requests` | Create: `{ type: personal, verifier_name, verifier_email }` or `{ type: organization, organization_id }`. No pending limit on either tier; a 20/day per-user abuse rate limit applies. Org verification queues are uncapped on every tier |
| `GET /api/v1/me/brags/{brag}/verification-requests` | List with status |
| `DELETE /api/v1/me/verification-requests/{request}` | Cancel pending |

**A user can never approve their own brag.** The approve action is rejected when the brag's owner is the approving user, with no override, not even for the org owner. Without it anyone owning a domain could create an org, pass DNS verification and mint verified achievements for themselves, which forges the badge the product sells. Where a member is the only holder of `verification.approve`, their own brags simply stay unverified until the org grants the permission to someone else.

**Creation rules:** no duplicate active request to the same email per brag; org requests require the brag's place/org to match the org or its whitelisted domains; resend only after expiry (30 days).

## 🌐 External Verifier Endpoints (unauthenticated, token-scoped)

| Route | Behavior |
|-------|-----------|
| `GET /api/verify/{token}` | Full brag payload for the standalone verifier page. Handles expired / used / invalid / brag-deleted states |
| `POST /api/verify/{token}` | Verify: `{ relationship, comment?, anonymity_level }` (`full`, `anonymous`). One-time use |
| `POST /api/verify/{token}/decline` | Decline with optional reason (stored in `verification_rejections`, owner-visible only) |

## 🏢 Org Queue Endpoints

| Route | Permission | Behavior |
|-------|-----------|-----------|
| `GET /api/v1/organizations/{org}/verification-queue` | `verification.approve` | Pending org requests |
| `PATCH /api/v1/organizations/{org}/verification-queue/{request}` | `verification.approve` | `{ action: approve, comment? }` or `{ action: reject, reason? }`: records `verified_by_org_user_id` |

## ⚙️ Side Effects

- First verification on a brag → `is_locked = true` (see [endpoints.md](endpoints.md)).
- Unlock removes all `verifications` rows for the brag.
- A verifier who signs up later is linked by email match: `verifier_user_id` set on their past verifications, in-app notification sent.
- `verification:expire-requests` (daily) expires pending requests older than 30 days and notifies owners, clearing `verifier_name` and `verifier_email` as it goes. See [scheduled-jobs.md](../../scheduled-jobs.md). A canceled request is cleared the same way.

## 🧑 External Verifiers Are Not Users

A personal verification request holds the name and email of someone who never signed up, received from the user who asked. Article 14 therefore applies: the request email carries a notice saying what is held, that it came from the requesting user, and what rights they have.

- Every verification email carries a stop-contact link. Following it writes a hashed address to `email_suppressions`, which is checked before any request is sent. The address itself is never stored, so honoring the request does not create a permanent list of people who asked to be forgotten.
- A verifier asking for erasure has the completed verification **anonymized** rather than deleted, through the existing `anonymity_level` field. The user keeps the record their achievement rests on; the verifier's identity leaves it. An anonymized verification should be displayed differently from a named one, since it no longer carries the same weight.

## 📋 Audit Events

`brag.verification_requested`, `brag.verification_approved`, `brag.verification_rejected`: `organization_id` set for org-type requests, which adds `management` visibility. See [../audit/events.md](../audit/events.md).

## 🗄️ Tables

See [database/brags.md](../../database/brags.md).
