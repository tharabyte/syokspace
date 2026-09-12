# Admin: Database Schema

Tables for internal admin accounts and Spatie Laravel Permission RBAC.

## 🛡️ admins

Completely separate from `users`: different table, guard, and tokens. No soft deletes, no profile fields.

**An admin row is never deleted.** Moderation decisions, second approvals, appeal reviews and legal holds all reference admins by foreign key, and those records must outlive the person. Offboarding is deactivation.

| Column | Type | Notes |
|--------|------|-------|
| id | uuid PK | Public identifier |
| name | varchar(255) | Standard |
| email | varchar(255) | Unique, login identifier |
| password | varchar(255) | **Nullable.** Staff sign in through OIDC and have none. Only the break-glass account keeps one |
| oidc_subject | varchar(255) | Nullable, unique. The `sub` claim from the identity provider, bound on first successful login and never reassigned |
| last_login_at | timestamptz | Nullable. Drives the quarterly access review and surfaces dormant admin accounts, which are a standard breach route |
| deactivated_at | timestamptz | Nullable. Set on offboarding; the guard refuses login while it is set |
| deactivated_by | uuid FK → admins | Nullable. Who performed the offboarding |
| deactivation_reason | varchar(255) | Nullable. Free text, internal |
| remember_token | varchar(100) | Laravel session persistence |
| created_at, updated_at | timestamptz | Managed by Eloquent |

## 🔑 Spatie Permission Tables

Installed via `spatie/laravel-permission`, all scoped to the `admin` guard. Used exclusively for admin RBAC: **not** for org team permissions.

| Table | Columns |
|-------|---------|
| roles | id, name, guard_name, timestamps |
| permissions | id, name, guard_name, timestamps |
| model_has_roles | role_id, model_type, model_id |
| model_has_permissions | permission_id, model_type, model_id |
| role_has_permissions | permission_id, role_id |

## 🚪 Offboarding

Deactivation does four things in one transaction:

1. Sets `deactivated_at`, `deactivated_by` and `deactivation_reason`.
2. Revokes every session and personal access token the admin holds.
3. **Removes every role and permission assignment.** A deactivated admin is inert even if the login check is ever bypassed, rather than merely blocked at the door.
4. Fires `admin.deactivated`, whose `properties` record the exact set of roles and permissions removed.

The audit event is where "what did this person have access to" is answered from, which is the more durable place for it than a row someone may later edit. Reactivation is therefore a deliberate fresh grant, never a silent restoration of old power, and fires `admin.reactivated`.

**Index:** `deactivated_at`, so the active-admin list and the access review are both cheap.

> [!NOTE]
> Org teams use a separate custom model (`org_teams`, `org_team_members`) with a `permissions` jsonb column. See [organizations.md](organizations.md). The two systems never interact.
