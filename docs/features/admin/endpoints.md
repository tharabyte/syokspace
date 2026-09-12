# Admin: Endpoints & Implementation

All admin routes, provisioning, and RBAC wiring. The team/permission matrix is product-level. See syoksheet-docs → features/admin-panel.md.

## 🏗️ Architecture

Separate `Admin` model on the `admins` table. Two auth paths: the admin session guard for the Inertia UI on `admin.*`, and Sanctum bearer tokens (`admin:api` ability) for scripts. Spatie Laravel Permission manages roles/permissions on the `admin` guard.

**Guard isolation**: enforced at the middleware layer, bidirectionally:

- `/api/admin/v1/*`: `auth:sanctum` → `EnsureAdmin`. A `User` token → 403.
- `/api/v1/*`: `auth:sanctum` → `EnsureUser`. An `Admin` token → 403.

## 🛠️ Provisioning

- First super-admin: `ddev php artisan admin:create` (interactive prompts).
- Subsequent admins: `POST /api/admin/v1/admins` by a Super Admin.
- **Offboarding: `POST /api/admin/v1/admins/{admin}/deactivate`**, Super Admin only, `{ reason }`. In one transaction it sets `deactivated_at`, revokes every session and token, strips every role and permission assignment, and fires `admin.deactivated` carrying the set that was removed. An admin row is never deleted, because moderation decisions, second approvals, appeal reviews and legal holds reference admins by foreign key.
- Reactivation is `POST /api/admin/v1/admins/{admin}/reactivate` and is a fresh grant of roles, never a restoration of the old set.
- The admin guard refuses login while `deactivated_at` is set, and `last_login_at` is written on every successful login so dormant accounts and the quarterly access review both have a source.

## 🔌 Endpoints

### Auth & Profile

| Route | Behavior |
|-------|-----------|
| `GET /api/admin/auth/oidc/redirect` | Start the OIDC flow: authorization code with PKCE against the configured provider |
| `GET /api/admin/auth/oidc/callback` | Validate the ID token against JWKS, match `oidc_subject`, or bind it on first login. Provisions an admin with **no roles at all** if the account is unknown |
| `POST /api/admin/auth/login` | Password login. Reserved for the break-glass account; every other admin has a null password (Inertia web route on `admin.*`) |
| `POST /api/admin/auth/logout` | Clears session (cookie) or revokes token (bearer) → 204 |
| `GET /api/admin/v1/me` | Authenticated admin profile |
| `POST /api/admin/v1/me/confirm-password` | Required before token create/revoke → 201 |
| `GET/POST /api/admin/v1/me/tokens`, `DELETE .../tokens/{token}` | Own bearer tokens: plain text shown once, `admin:api` ability |

### Admin Accounts (Super Admin)

| Route | Behavior |
|-------|-----------|
| `GET /api/admin/v1/admins` | List |
| `POST /api/admin/v1/admins` | Create `{ name, email, password, role }` |
| `DELETE /api/admin/v1/admins/{admin}` | Hard delete → 204 |

### Users

| Route | Permission | Behavior |
|-------|-----------|-----------|
| `GET /api/admin/v1/users` | `users.view` | Search/list (`?search=`), paginated |
| `GET /api/admin/v1/users/{user}` | `users.view` | Profile: logged as `admin.user_data_viewed` |
| `PATCH /api/admin/v1/users/{user}` | `users.edit` | Update; `{ suspended: bool, reason }` requires `users.suspend`. Sets `suspended_at` and `suspension_reason = admin_hold`, which is what distinguishes it on the login screen from `moderation` (appealable) and `pending_deletion` (on its way out). Suspended users are 404 on public pages, 403 on login. A suspension for reported content belongs in a moderation case instead, which carries a statement of reasons and an appeal |
| `POST /api/admin/v1/users/{user}/impersonate` | `users.impersonate` | Impersonation token. See [impersonation.md](impersonation.md) |

### Content & Verification

| Route | Permission | Behavior |
|-------|-----------|-----------|
| `GET /api/admin/v1/brags` | `brags.view` | List/search |
| `DELETE /api/admin/v1/brags/{brag}` | `brags.delete` | Force delete (`admin.brag_removed`, reason + full before state) → 204. For a reported brag, use a moderation case instead: that path carries a statement of reasons and an appeal |
| `GET /api/admin/v1/verifications` | `verifications.view` | List requests |
| `PATCH /api/admin/v1/verifications/{id}` | `verifications.manage` | `{ action: approve\|reject, reason? }` |
| `GET /api/admin/v1/jobs` | `jobs.moderate` | List/search job postings |
| `DELETE /api/admin/v1/jobs/{job}` | `jobs.moderate` | Force remove (`admin.job_removed`, reason + before state) → 204 |

### Organizations & Billing

| Route | Permission | Behavior |
|-------|-----------|-----------|
| `GET /api/admin/v1/organizations` | `organizations.view` | List |
| `PATCH /api/admin/v1/organizations/{org}` | `organizations.manage` / `organizations.suspend` | `{ is_dns_verified?, suspended? }`: suspension sets `suspended_at`, org 404s publicly |
| `GET /api/admin/v1/billing/users/{user}` | `billing.view` | User subscription details |
| `GET /api/admin/v1/billing/organizations/{org}` | `billing.view` | Org subscription details |

### Compliance

| Route | Permission | Behavior |
|-------|-----------|-----------|
| `GET /api/admin/v1/audit-log` | `audit_log.view` | All events, filterable by domain, event, causer, subject, date |
| `GET /api/admin/v1/audit-log/export` | `audit_log.export` | CSV |
| `GET /api/admin/v1/gdpr/exports`, `GET /api/admin/v1/gdpr/deletions` | `gdpr.manage` | Monitor request pipelines |
| `GET/POST /api/admin/v1/incidents`, `PATCH .../{incident}` | `incidents.manage` | The personal data incident register. Not outages, which live in Better Stack. See [../privacy/incidents.md](../privacy/incidents.md) |
| `GET /api/admin/v1/legal-holds` | `legal_holds.manage` | Active and released holds, filterable by user |
| `POST /api/admin/v1/legal-holds` | `legal_holds.manage` | Place a hold: `{ user_id, reason, expires_at? }`. Pauses Tier 1, Tier 2 and the trash purge for that user, and stalls any deletion request at `on_hold`. The user is told their erasure is paused and why |
| `POST /api/admin/v1/legal-holds/{hold}/release` | `legal_holds.manage` | Release a hold. Erasure resumes on the next scheduled run. Released rather than deleted, so the history survives |

### Taxonomy

| Route | Permission | Behavior |
|-------|-----------|-----------|
| `GET /api/admin/v1/taxonomy/review-queue` | `taxonomy.manage` | Pending dedup merges |
| `PATCH /api/admin/v1/taxonomy/review-queue/{item}` | `taxonomy.manage` | `{ action: approve\|reject\|skip }` |
| `POST /api/admin/v1/taxonomy/{occupations\|skills\|industries}` | `taxonomy.manage` | Manual additions |

## 📋 Audit Events

`admin` domain, all `internal`. See [../audit/events.md](../audit/events.md).

## 🗄️ Tables

See [database/admin.md](../../database/admin.md).
