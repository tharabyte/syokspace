# Consent: Endpoints & Implementation

The consent recording API. What each consent type means and when it is collected is product-level. See syoksheet-docs → features/privacy.md.

## 🔌 Endpoints

| Route | Behavior |
|-------|-----------|
| `GET /api/v1/me/consent` | Current state per consent type, the latest `consent_records` row per `(user_id, consent_type)` |
| `POST /api/v1/me/consent` | Record actions: `{ consents: [{ type, action: given\|withdrawn }] }`, one append-only row each, capturing IP, user agent, and the current `policy_version` |

## ⚙️ Implementation

- `ConsentType` enum: `MarketingEmails`, `Analytics`, `Marketing`, `CandidateVisibility`. New consent types must be added to the enum and documented before the feature using them ships.
- There is no `AiProcessing` type. Matching is a fixed formula over skills, occupation, industry and location, and no brag or profile content reaches an AI provider, so the consent would ask permission for something that never happens.
- Match scoring itself needs no consent: it runs for every user and drives their own alerts. `CandidateVisibility` records the one thing the user actually chooses, which is whether organizations can find them. Scoring's legal basis is contract, stated in the privacy policy.
- Rows are never updated or deleted. Withdrawal is a new row with `action = withdrawn`.
- `MarketingEmails` withdrawal also unsubscribes from the marketing list immediately.
- Pre-login banner choices live in the frontend's `localStorage` and are synced through `POST /api/v1/me/consent` on login.
- The current `policy_version` comes from config; a material policy change increments it, which makes the frontend re-show the banner (state for the new version is empty).
- On account erasure the rows are deleted with the account. The `consent.given` audit event survives as the record, on a database the application cannot rewrite.
- `ip_address` and `user_agent` are nulled at 18 months by `gdpr:expire-identifiers`. The consent itself is the proof; the IP is corroborating metadata that stops being needed.

## ✍️ Agreement Acceptance

Separate from consent and stored in `agreement_acceptances`: accepting the service agreements and acknowledging the privacy policy are contract acts, not revocable permissions. A material change to either gives 30 days notice and then requires re-acceptance through a modal before the app is usable. The minimum age of 18 lives in the service agreements, so accepting them is the age attestation and no date of birth is stored.

## 📋 Audit Events

`consent.given`, `consent.withdrawn`, `agreement.accepted`. See [../audit/events.md](../audit/events.md).

## 🗄️ Tables

See [database/privacy.md](../../database/privacy.md).
