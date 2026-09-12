# API Docs

Technical documentation for the syoksheet Laravel application: the implementation spec the codebase is built from. Product and platform documentation (what features do, pricing, decisions, infrastructure) lives in the `syoksheet-docs` repository.

> [!NOTE]
> **Almost none of this is built yet.** These are specifications, not descriptions. The Phase column below says when each domain arrives; the build sequence itself is in `.claude/work/plans/implementation-order.md`. Phases 0 to 2c are complete, which is the foundation, the frontend groundwork and the apex shell. The apex is currently the homepage and `security.txt` alone: `/how-it-works`, `/for-organizations` and `/pricing` were built and then removed on 2026-09-12.

## 🧭 Where to look

| You want | Look in |
|----------|---------|
| How a table is shaped | [Database](#-database), one file per domain |
| What an endpoint does, validates and fires | [Feature Specs](#-feature-specs) |
| Whether an operation is part of the sold API | [api/openapi.json](api/openapi.json). If it is not there, it is not sold |
| The canonical schedule | [Scheduled Jobs](scheduled-jobs.md) |
| Which audit event to fire, and its shape | [Events Catalog](features/audit/events.md) |
| An error code or a rate limit code | [Validation Conventions](validation.md) |
| Something wrong that nobody is fixing yet | [Known Gaps](known-gaps.md) |
| Why any of this is the way it is | `syoksheet-docs → product/decisions.md` |

## 🏗️ Core

- [API Architecture](architecture.md): guards, databases, queues, events, trace context, integrations
- [Scheduled Jobs](scheduled-jobs.md): the canonical Artisan schedule, and which spec owns each command
- [Validation Conventions](validation.md): uploads, identifiers, business-rule error codes, abuse rate limits
- [Localization](localization.md): locale handling, taxonomy translations, the Weblate workflow, English at launch
- [AI Integration](ai.md): the Laravel AI SDK, three use cases, review gates, and the no-personal-data rule
- [Known Gaps](known-gaps.md): what is wrong or accepted right now, and why it is still open

## 🗄️ Database

Two PostgreSQL databases. [Conventions and index](database/README.md) covers identifiers, partitioning and the full table list.

| Domain | Holds |
|--------|-------|
| [Users](database/users.md) | Accounts, emails, social logins, passkeys, notifications, the match profile |
| [Organizations](database/organizations.md) | Orgs, teams, membership, invitations, DNS, SSO, webhooks |
| [Brags](database/brags.md) | Achievements, attachments, links, collaborators, verification |
| [Taxonomy](database/taxonomy.md) | Occupations, skills, industries, aliases, frequencies, neighbors |
| [Jobs](database/jobs.md) | Postings, posting skills, interests, alert records |
| [Location](database/location.md) | Countries, states, cities from GeoNames |
| [Billing](database/billing.md) | Subscriptions and payment webhook events |
| [Analytics](database/analytics.md) | View events and monthly aggregates |
| [Privacy](database/privacy.md) | Consent, agreement acceptance, exports, deletion, legal holds, suppression |
| [Trust & Safety](database/trust-safety.md) | Reports, moderation cases, enforcement, appeals, the incident register |
| [Admin](database/admin.md) | Admin accounts and RBAC |
| [Audit](database/audit.md) | **A separate database.** Append-only events, nothing else |

## ⚙️ Feature Specs

| Domain | Phase | Specs |
|--------|-------|-------|
| Auth | 3 | [Endpoints](features/auth/endpoints.md) · [Passkeys](features/auth/passkeys.md) · [SSO](features/auth/sso.md) (Phase 18) |
| Users | 3 | [Profile](features/users/profile.md) · [Emails](features/users/emails.md) · [Tokens](features/users/tokens.md) |
| Admin | 5 | [Endpoints](features/admin/endpoints.md) · [Impersonation](features/admin/impersonation.md) |
| Audit | 6 | [Implementation](features/audit/implementation.md) · [Events Catalog](features/audit/events.md) |
| Notifications | 7 | [Notifications](features/users/notifications.md) |
| Privacy | 8, 17 | [Consent](features/privacy/consent.md) · [Account Deletion](features/privacy/account-deletion.md) · [Data Export](features/privacy/data-export.md) · [Incidents](features/privacy/incidents.md) |
| Taxonomy | 10 | [Endpoints](features/taxonomy/endpoints.md) · [Import & Administration](features/taxonomy/import.md) |
| Organizations | 11 | [Endpoints](features/organizations/endpoints.md) · [DNS Verification](features/organizations/dns-verification.md) |
| Brags | 12 | [Endpoints](features/brags/endpoints.md) · [Verification](features/brags/verification.md) · [Collaborators](features/brags/collaborators.md) |
| Billing | 13 | [Endpoints & Webhooks](features/billing/webhooks.md) · [Lifecycle & Dunning](features/billing/lifecycle.md) |
| Trust & Safety | 13b | [Endpoints & Implementation](features/trust-safety/endpoints.md) |
| Public pages | 14 | [Endpoints](features/public/endpoints.md) · [PDF Export](features/users/pdf-export.md) |
| Jobs | 15 | [Endpoints & Push API](features/jobs/endpoints.md) · [Matching](features/jobs/matching.md) |
| Org webhooks | 16 | [Outbound Webhooks](features/organizations/webhooks.md) |

Phase numbers are sequence, not status. Nothing above Phase 2c exists in code.

## 📡 API Reference

`api.syoksheet.com` is the external, sold API. The internal UIs run on Inertia web routes and never consume it.

- [Conventions, auth modes and Bruno rules](api/README.md)
- [OpenAPI spec](api/openapi.json): the contract, grown per operation in the same commit as the route
- Bruno collection: `bruno/` at the repo root, holding executable requests and CI smoke tests

## 🛠️ Infrastructure

Server provisioning, environments and platform architecture live in `syoksheet-docs → infrastructure/`. These three are application-scoped.

- [Local Development](infrastructure/local-development.md): DDEV, the services it runs, and how to reach them
- [Environment Variables](infrastructure/environment-variables.md): every variable the application reads, with its production and staging values
- [Deployment](infrastructure/deployment.md): the Forge deploy script, the CI pipeline, Cloudflare rules, rollback
