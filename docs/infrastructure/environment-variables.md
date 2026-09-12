# Environment Variables

Every environment variable the application reads, set in Forge per environment. Frontend variables live here too: this is one monolith, and Vite reads the `VITE_*` entries from the same file.

## ⚙️ Application

| Variable | Example | Notes |
|----------|---------|-------|
| APP_NAME | syoksheet | Standard |
| APP_ENV | production | `staging` for staging |
| APP_KEY | base64:xxx… | `php artisan key:generate` |
| APP_DEBUG | false | `true` for staging |
| APP_URL | https://syoksheet.com | Fallback root for URL generation outside a request, never a per-domain setting. Staging: https://staging.syoksheet.com. Local: https://syoksheet.ddev.site |
| DOMAIN_PUBLIC | syoksheet.com | The apex host. Read by `config/domains.php` and matched by `Route::domain()`. Staging: staging.syoksheet.com. Local: syoksheet.ddev.site |
| DOMAIN_APP | app.syoksheet.com | The authenticated user host |
| DOMAIN_ADMIN | admin.syoksheet.com | The admin host |
| DOMAIN_API | api.syoksheet.com | The external API host |

### APP_URL is a fallback, not an origin

Laravel reads `APP_URL` only when there is no request to take a host from: queued jobs, console commands, mail. Inside a request, `url()` and `route()` follow the actual `Host` header and `Route::domain()` matches on it, so `APP_URL` never decides which domain works.

Three domains originate out-of-request links, so no single fallback can be correct for all of them:

| Domain | Links it originates |
|---------|---------------------|
| `app.` | Email verification, password reset, account-deletion confirmation and cancellation |
| `admin.` | Admin authentication mail, account provisioning |
| apex | Collaborator and verifier invitations |

The rule is therefore that **no notification relies on the fallback**: each builds its URL against its own domain's configured host. `APP_URL` points at the apex so that anything which does fall through fails loudly and identically for every audience, rather than working for users and silently breaking for admins, which is the failure that survives testing.

Signed URLs make this strict rather than cosmetic. The signature covers the full URL and `hasValidSignature()` re-derives it from the incoming request, so a host mismatch is rejected outright, not merely served as a 404.

## 🗄️ Databases

Primary (`DB_*`) and audit (`AUDIT_DB_*`): two databases on one Forge managed PostgreSQL cluster per environment, reached over the Forge private network with public access disabled. The two connections share a host and differ in database name and credentials. Production and staging differ only in cluster size and credentials.

| Variable | Example | Notes |
|----------|---------|-------|
| DB_CONNECTION | pgsql | Standard |
| DB_HOST / DB_PORT | [cluster private host] / [cluster port] | From the cluster's credentials panel |
| DB_DATABASE / DB_USERNAME / DB_PASSWORD | syoksheet_primary / syoksheet / [secure] | Per environment |
| DB_SSLMODE | require | Managed DB requirement |
| AUDIT_DB_HOST / AUDIT_DB_PORT | Same values as `DB_HOST` / `DB_PORT` | Same cluster, different database |
| AUDIT_DB_DATABASE / AUDIT_DB_USERNAME / AUDIT_DB_PASSWORD | syoksheet_audit / … / [secure] | `audit` connection |
| AUDIT_DB_SSLMODE | require | Standard |

## 🧰 Redis

| Variable | Example | Notes |
|----------|---------|-------|
| REDIS_HOST / REDIS_PORT / REDIS_PASSWORD | `127.0.0.1` / 6379 / [secure] | Redis runs on the app server, not a managed cluster. Locally: `redis` on 6379, no password |
| REDIS_DB / REDIS_CACHE_DB / REDIS_SESSION_DB / REDIS_QUEUE_DB | 0 / 1 / 2 / 3 | Standard |
| CACHE_STORE / SESSION_DRIVER / QUEUE_CONNECTION | redis | Standard |
| SESSION_CONNECTION | session | Standard |

## 🔐 Sessions

| Variable | Example | Notes |
|----------|---------|-------|
| SESSION_DOMAIN | null | Host-only, both environments. Only `app.` and `admin.` hold a session and they run separate guards, so neither needs the other's cookie. A leading-dot parent domain would also send it to `api.`, which is bearer-token only, and to the apex, which is public, stateless and cached. Guard separation is enforced by guards, not cookies |

No `SANCTUM_STATEFUL_DOMAINS` or CORS origin list. The UIs are same-origin Inertia pages, and `api.*` is bearer-token/webhook traffic. Public `api.*` GET endpoints may enable permissive CORS if third parties embed them.

## 📦 Cloudflare R2

| Variable | Example |
|----------|---------|
| FILESYSTEM_DISK | r2_private |
| R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY | [key] / [secret] |
| R2_PUBLIC_BUCKET | syoksheet-public-production (staging: syoksheet-public-staging) |
| R2_PRIVATE_BUCKET | syoksheet-private-production (staging: syoksheet-private-staging) |
| R2_ENDPOINT | https://[account].r2.cloudflarestorage.com |
| R2_PUBLIC_URL | https://cdn.syoksheet.com (staging: https://staging.cdn.syoksheet.com) |

Two disks, `r2_public` and `r2_private`, over one credential pair. `FILESYSTEM_DISK` is `r2_private` so an unqualified `Storage::put()` cannot accidentally publish; avatars, org logos and verification marks are written with an explicit `Storage::disk('r2_public')`.

No region or path-style variable exists, deliberately. The S3 driver needs both, but neither varies by environment: R2 always wants `region => 'auto'`, and the local stand-in needs `use_path_style_endpoint => true`, which R2 also accepts. Both belong hardcoded in the disk definitions rather than in `.env`.

The backup, audit-archive and build-artifact buckets deliberately have no variables here. None is reached through Laravel's filesystem layer: the first two belong to shell commands run by the scheduler, the third to CI and the deploy script, and each carries its own credential scoped to its own bucket.

## 📧 Resend

| Variable | Example |
|----------|---------|
| MAIL_MAILER | resend |
| RESEND_API_KEY | re_xxx… |
| MAIL_FROM_ADDRESS / MAIL_FROM_NAME | noreply@syoksheet.com / syoksheet |

## 🔑 Google OAuth

| Variable | Notes |
|----------|-------|
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | From the Google Cloud OAuth 2.0 client. Separate credentials per environment |
| GOOGLE_REDIRECT_URI | https://app.syoksheet.com/auth/google/callback (staging URI on staging). Interactive sign-in happens on `app.`, never on `api.`, which is bearer-token only |

## 💳 DodoPayments

| Variable |
|----------|
| DODO_API_KEY |
| DODO_WEBHOOK_SECRET |
| DODO_PRO_PRODUCT_ID |
| DODO_BUSINESS_PRODUCT_ID |

## 🔐 Staff Single Sign-On

Admin authentication runs on OIDC against Microsoft Entra ID. Locally the provider is a container in DDEV, so no tenant is needed to develop against.

| Variable | Example | Notes |
|----------|---------|-------|
| ADMIN_OIDC_DISCOVERY_URL | https://login.microsoftonline.com/[tenant-id]/v2.0/.well-known/openid-configuration | Everything else is read from discovery. Local points at the DDEV provider |
| ADMIN_OIDC_CLIENT_ID | [client id] | From the Entra app registration |
| ADMIN_OIDC_CLIENT_SECRET | [secret] | **Expires, commonly at 24 months.** On the rotation list in syoksheet-docs → infrastructure/operations.md, because staff logins stop on the day it lapses |
| ADMIN_OIDC_ENABLED | true | False locally when working without the provider container, which falls back to the break-glass password path |

## 💓 Heartbeat Monitoring

One URL per watched command, production only. **Unset means no ping**, which is how local and staging stay silent without a code path of their own.

| Variable | Example | Notes |
|----------|---------|-------|
| HEARTBEAT_SCHEDULER | [Better Stack heartbeat URL] | Pinged every scheduler run. The fast signal that cron is alive |
| HEARTBEAT_GDPR_DELETIONS | [Better Stack heartbeat URL] | `gdpr:process-deletions` |
| HEARTBEAT_GDPR_ANONYMIZE | [Better Stack heartbeat URL] | `gdpr:anonymize-accounts` |
| HEARTBEAT_BILLING_DUNNING | [Better Stack heartbeat URL] | `billing:process-dunning` |
| HEARTBEAT_PARTITIONS | [Better Stack heartbeat URL] | `db:run-partition-maintenance` |
| HEARTBEAT_AUDIT_ARCHIVE | [Better Stack heartbeat URL] | `audit:archive` |

Adding a seventh is a new variable and a `config/monitoring.php` entry, never a change to the command. Switching monitoring provider changes the URLs and nothing else.

## 🔎 Search (Meilisearch)

| Variable | Example |
|----------|---------|
| SCOUT_DRIVER | meilisearch |
| MEILISEARCH_HOST | http://127.0.0.1:7700 |
| MEILISEARCH_KEY | [master key] |

## 🤖 AI

| Variable | Example | Notes |
|----------|---------|-------|
| AI_PROVIDER | anthropic | Sets `ai.default` for the Laravel AI SDK. The only provider we configure |
| ANTHROPIC_API_KEY | sk-ant-… | Empty locally. AI jobs no-op |

Models are **not** environment variables. Each agent names its own with the `#[Model]` attribute, so a change to one use case cannot silently move another. See [../ai.md](../ai.md).

## 📈 Observability

| Variable | Example | Notes |
|----------|---------|-------|
| SENTRY_LARAVEL_DSN | [Better Stack DSN] | Set on staging and production. Locally it points at **Buggregator**, which speaks the same protocol |
| SENTRY_ENVIRONMENT | production / staging / local | Separates the two reporting environments in one project. The variable keeps its name because the SDK is Sentry's |
| SENTRY_RELEASE | [commit SHA] | Set at deploy; matches the build artifact key and the uploaded source maps |
| SENTRY_TRACES_SAMPLE_RATE | 0.1 production, lower on staging | Tuned per route via `traces_sampler` when there is traffic to size it against |
| SENTRY_SEND_DEFAULT_PII | false | Never `true`. `before_send` scrubbing is required before launch and is not implemented yet |
| VITE_SENTRY_DSN | (same DSN) | Browser SDK in the Svelte apps |
| LOG_CHANNEL | stack | Local: daily only |
| LOG_DAILY_DAYS | 14 | Local application log retention. The log is shipped to Better Stack, so the file on disk is only a buffer if the network drops. The web server access log is kept 30 days in Better Stack and is shipped outside Laravel |

## 🖥️ Server-Side Rendering

Only the apex is server-side rendered. `app.` and `admin.` opt out in their middleware, not through configuration.

| Variable | Example | Notes |
|----------|---------|-------|
| INERTIA_SSR_ENABLED | true | Locally the renderer is served by `npm run dev`. With Vite not running, apex pages fall back to client-side rendering and a refused connection is deliberately not reported |
| INERTIA_SSR_URL | http://127.0.0.1:13714 | Loopback only, never reachable off the machine. The port must match `vite.config.ts`, which pins the same value: changing one alone disables SSR silently, with only a message in Better Stack to show for it |

## 🗂️ Apex Response Cache

`Cache-Control` on apex GET responses, read by Cloudflare. The apex is the only cacheable domain, because it is the only one that shares no user data.

| Variable | Example | Notes |
|----------|---------|-------|
| PUBLIC_CACHE_MAX_AGE | 60 | Seconds a response is fresh |
| PUBLIC_CACHE_STALE_WHILE_REVALIDATE | 300 | Serve stale and refresh in the background, which keeps the renderer off the critical path |
| PUBLIC_CACHE_STALE_IF_ERROR | 86400 | Keep serving the last good copy through an origin or SSR outage |

## 🚦 Abuse Rate Limits

These throttle abuse, not tiers. They apply to every account on every plan, and the canonical values live in syoksheet-docs → product/pricing.md. Change them here only to respond to an incident.

| Variable | Default | Applies to |
|----------|---------|------------|
| `ABUSE_BRAGS_PER_HOUR` | 30 | Brag creation, per user |
| `ABUSE_BRAGS_PER_DAY` | 100 | Brag creation, per user |
| `ABUSE_VERIFICATION_REQUESTS_PER_DAY` | 20 | Verification requests, per user |
| `ABUSE_REPORTS_PER_HOUR` | 10 | Trust and safety reports, **per IP**. The public form takes notices from anyone, so this is the one abuse limit that cannot key on an account |

## 🧱 Left at the framework default

Read by `config/` but never changed from what Laravel ships, in any environment. Listed so this file can honestly claim to cover every variable the application reads: if one of these ever needs an environment-specific value, it graduates to a section above.

| Variable | Default | Why it stays |
|----------|---------|--------------|
| APP_LOCALE / APP_FALLBACK_LOCALE | `en` | English is the only first-class language at launch. A user's own locale lives in `users.locale`, not here |
| LOG_LEVEL | `debug` | Better Stack filters on ingest, so the application ships everything and the decision is made downstream |
| LOG_STACK | `single` | The `stack` channel's members. `LOG_CHANNEL` selects `stack`, and the members that matter are set there |
| SESSION_LIFETIME | `120` | Two hours of inactivity. Revisit when there is a session-length complaint, not before |
| REDIS_CLIENT | `phpredis` | The extension is installed in DDEV and on the server. Predis is the fallback nobody needs |
| REDIS_QUEUE_CONNECTION | `default` | Queue priorities are separated by queue name, not by connection |
| MAIL_HOST / MAIL_PORT / MAIL_USERNAME / MAIL_PASSWORD / MAIL_SCHEME / MAIL_URL / MAIL_EHLO_DOMAIN | Laravel's `smtp` mailer defaults | Read only by the `smtp` mailer, which is never selected. `MAIL_MAILER` is `resend`, and that transport takes `RESEND_API_KEY` alone |
| VITE_APP_NAME | `${APP_NAME}` | Derived, never set on its own |
