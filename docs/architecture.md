# Application Architecture

How the Laravel application is structured: one app serving four domains, guards, databases, queues, events, and integrations. Platform-level architecture (servers, managed resources, Cloudflare) lives in syoksheet-docs → infrastructure/architecture.md.

## 🌐 Domains

One application, routed by `Route::domain()` groups:

| Host | Serves | Rendering |
|-----------|---------|-----------|
| `app.syoksheet.com` | User app | Inertia + Svelte pages, `web` session auth (user guard) |
| `admin.syoksheet.com` | Admin panel | Inertia + Svelte pages, admin session guard |
| `syoksheet.com` (apex) | Marketing, public walls, jobs directory, policy pages | Inertia + Svelte with server-side rendering. SEO-first, no auth. `www.syoksheet.com` redirects here |
| `api.syoksheet.com` | **The sold API**: Pro user tokens, Jobs Push API, Dodo webhooks, verifier/collaborator/invitation token pages' endpoints | JSON via Sanctum bearer tokens / signed or tokened routes |

Paths differ by host, and the difference is load-bearing. All three HTML hosts are
Inertia: a route returns a page, a write returns a redirect, and there is **no `/api`
prefix**, because there is no internal API to prefix. Only `api.` carries versioned
JSON paths, `/v1/*` and `/admin/v1/*`, and it needs no `/api` prefix either since the
host already says so.

Server-side rendering runs on the apex alone, because it is the only host whose pages
are crawled. `app.` and `admin.` sit behind auth and disable it. The full reasoning,
along with the process isolation, caching and client-side rules that follow from it,
is in `.claude/work/specs/ssr-and-domain-rendering.md`.

## 🔐 Auth & Guards

| Host | Auth | Notes |
|---------|------|-------|
| `app.*` Inertia routes | Session (`web` guard, user provider) | Same-origin, no CORS, no Sanctum-SPA layer |
| `admin.*` Inertia routes | Session (`admin` guard) | Separate guard + provider; bidirectional isolation as before |
| `api.*` `/v1/*` | `auth:sanctum` → `EnsureUser` | `user:api` bearer tokens (Pro) |
| `api.*` `/admin/v1/*` | `auth:sanctum` → `EnsureAdmin` | `admin:api` bearer tokens (scripts) |
| Auth flows, `/verify/*`, `/collaborate/*`, `/invitations/*`, public endpoints, webhooks | Unauthenticated | Rate limited; token- or signature-scoped where applicable |

User↔Admin isolation is bidirectional and middleware-enforced: the wrong principal type on either host gets 403. Users resolve through `UserEmailProvider` (`user_emails.type = primary`): there is no `users.email` column.

> [!NOTE]
> The feature specs under `docs/features/` are **operation catalogs**, not URL specifications. Each defines an operation's validation, events, rules and error codes, and which host serves it. Whether an operation is also sold on `api.*` is decided per operation as it is built, and recorded in `openapi.json` and the Bruno collection, which are the only statement of the external contract.
>
> Tables still carrying `/api/v1/...` paths predate the move to Inertia and are being reshaped phase by phase, as each domain is built.

## 🖥️ Frontend Layer

- Inertia + **Svelte 5** + TypeScript, built by Vite (Laravel-native). The frontend is a self-contained TS project under `resources/ts/`: own `tsconfig` (strict), ESLint, `svelte-check`.
- **One bundle per domain**, not one shared bundle: one `entry.ts` per domain under `resources/ts/domains/{app,admin,public}/`, each declaring its own `pages/` directory. Pages are `domains/{domain}/pages/{resource}/{Action}.page.svelte`, so `Inertia::render('jobs/Index')` resolves to `pages/jobs/Index.page.svelte`. The `.page.svelte` extension narrows both the Vite glob and `inertia.pages.extensions`, so a plain `.svelte` file in that tree is a component and never a page. The apex must never ship admin code, and a marketing visitor must not download the product UI.
- **Server-side rendering runs on the apex only**, from a fourth entry, `ssr.ts`. `app.` and `admin.` are authenticated and never crawled, so they disable it. Rendering, isolation, caching and the client-side rules that follow are in `.claude/work/specs/ssr-and-domain-rendering.md`.
- Components: headless primitives (Bits UI, pinned) styled by the design system tokens, in `resources/ts/components/{group}/{name}/` with groups mirroring the design spec sections (actions, forms, data, feedback, navigation, layout). One folder per component, each with an `index.ts`, reached through the `$components` alias; there is no library-wide barrel, which would make a single import pull every component and undo the per-domain bundle split. Components are built by the phase whose screens need them, not up front. Specs and the mirror live in `design/` at the repo root. The data table is built in-house (no TanStack Table).
- PHP enums/DTOs generate TS types (`spatie/typescript-transformer`), no hand-duplicated types.

## 🗄️ Databases

| Connection | Instance | Holds |
|------------|----------|-------|
| `pgsql` (default) | Database `syoksheet_primary` on the environment's managed PostgreSQL cluster | All application data: 61 tables, listed in [database/README.md](database/README.md) |
| `audit` | Database `syoksheet_audit` on the **same** cluster. A separate database, never a schema: Postgres cannot join or foreign-key across databases, which is what enforces the audit log's raw-ID rule | `audit_logs` alone: append-only, forever retention. The incident register is a working record and lives on the primary database |

Schema conventions and per-domain docs: [database/README.md](database/README.md). Writes to the `audit` connection go through `AuditLogJob` only.

## 🧰 Redis

| DB | Use |
|----|-----|
| 0 | Default: general, locks |
| 1 | Cache |
| 2 | Sessions |
| 3 | Queues |

## ⚡ Events, Queues & Jobs

Hybrid event architecture: one domain event → independent queued listeners.

| Queue | Priority | Work |
|-------|----------|------|
| `audit` | Highest: retries forever | `AuditLogJob` → audit DB |
| `notifications` | Medium | `NotificationJob` → `notifications` table + Reverb broadcast |
| `default` | Normal | Everything else (exports, DNS checks, Dodo webhook processing, outbound webhook deliveries, match recomputes, AI jobs, emails) |

Workers run under Forge daemons; Horizon monitors production queues. Scheduled commands: [scheduled-jobs.md](scheduled-jobs.md).

## 🔎 Search

Laravel Scout + Meilisearch (a process on the app VPS) for taxonomy search. See [features/taxonomy/endpoints.md](features/taxonomy/endpoints.md).

## 📦 Storage, Mail, Payments

| Concern | Service | Notes |
|---------|---------|-------|
| Files | Cloudflare R2, two disks (`r2_public`, `r2_private`), default `FILESYSTEM_DISK=r2_private` | Avatars, logos and verification marks in `syoksheet-public-{env}`; attachments, PDF exports and data-export ZIPs in `syoksheet-private-{env}`, reached by signed URL |
| Mail | Resend | From-addresses: noreply@, team@, billing@ (support@ is inbound-only): catalog in syoksheet-docs → features/notifications.md |
| Payments | DodoPayments | Webhook-driven sync: [features/billing/webhooks.md](features/billing/webhooks.md) |
| Realtime | Laravel Reverb | Notification broadcasts + org activity channels ([features/audit/implementation.md](features/audit/implementation.md)) |
| AI | Claude API via `laravel/ai` | Two batch, review-gated uses; no personal data: [ai.md](ai.md) |
| SSO gate | `EnsureOrgSsoSession` | Org-scoped routes when the org enables SSO: [features/auth/sso.md](features/auth/sso.md) |

## 📈 Observability

- **Better Stack** for errors, tracing, logs, uptime, heartbeats, the status page and, when there is anyone to page, on-call. One vendor for everything observability.
- The SDK is still Sentry's: `sentry/sentry-laravel` on the backend and Sentry's JS SDK in the Svelte apps. Better Stack ingests Sentry SDK payloads, so the DSN points at them and no application code knows the difference.
- **Buggregator speaks the Sentry protocol**, so the same SDK and DSN configuration points at Buggregator locally and Better Stack in staging and production. Identical code, three destinations.
- Source maps are uploaded from CI at build time via `sentry-cli`, which Better Stack accepts, and excluded from the deployed artifact. Without them a Svelte stack trace is unreadable; served publicly they expose source.
- Releases are keyed to commit SHA, matching the build artifact key.
- Local debugging → Telescope (local only, it is a `require-dev` package and every deploy runs `--no-dev`); queues → Horizon in local and production.
- No browser OpenTelemetry: frontend errors go to Better Stack through Sentry's browser SDK, frontend performance to Cloudflare Analytics.
- Every phase reviews what it sends: see the Observability review gate in `.claude/skills/build-step/SKILL.md`. Expected conditions (validation failures, 404s, auth challenges, invalid webhook signatures) are never reported as errors.

### Trace context

The SDK speaks W3C Trace Context, so one trace-id spans the browser, the request and the queued jobs it dispatches. That id is stored on every audit row and put on every application log line by a Monolog processor, which is what lets an audit entry lead back to what the request actually did.

Inbound `traceparent` is honored: a request to the Jobs Push API continues the caller's trace, so the stored id may be one an organization chose. It is a correlation hint, never a key.

Inbound **`baggage` is stripped at the edge and never stored**. The W3C specification places no restriction on its contents and warns it may carry sensitive information, so an organization's system could propagate their internal user identifiers into our request and make us the recipient of personal data nobody agreed to send. Internally it buys nothing either: one service plus queue workers, and a job payload already carries whatever context it needs. Outbound webhook deliveries send `traceparent` and never `baggage`.

## 🧱 Code Conventions

- PHP 8.4, Laravel 13. Pint + Larastan + Pest gate CI.
- PHP enums for every fixed value set (statuses, types, visibility, consent types); stored as varchar.
- Eloquent API Resources for all responses; versioned routes (`/api/v1/`).
- Authorization via policies + `Gate::authorize()` in controllers.
