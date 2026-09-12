# Local Development

Every project service runs inside DDEV. Never interact with PHP, PostgreSQL, or Redis directly from the host.

## ⚙️ Project Setup

```bash
ddev config --project-type=laravel --docroot=public --php-version=8.4 \
  --database=postgres:18 \
  --project-name=syoksheet \
  --additional-hostnames=api.syoksheet,app.syoksheet,admin.syoksheet \
  --nodejs-version=24
ddev add-on get ddev/ddev-redis
ddev start
```

> [!IMPORTANT]
> **On a fresh clone, copy `.env.example` to `.env` before running `composer install`.**
> Composer's `post-autoload-dump` hook runs `artisan package:discover`, which boots the
> application, and booting registers routes. `bootstrap/app.php` asks `Domain::host()`
> for all four hosts, and `config/domains.php` has no fallback values on purpose, so an
> unset `DOMAIN_*` throws rather than silently serving every domain everywhere. The
> failure looks like a Composer error, which sends you looking in the wrong place:
>
> ```
> RuntimeException: No host configured for the public domain. Set DOMAIN_PUBLIC ...
> Script @php artisan package:discover --ansi ... returned with error code 1
> ```
>
> CI does the same thing, in `.github/actions/setup-php`, for the same reason.

> [!WARNING]
> `.ddev/config.yaml` sets `disable_settings_management: true`, and it must stay set. DDEV's `laravel` project type otherwise rewrites `DB_*` and `MAIL_*` in `.env` on **every start**, pointing them at its own `db` database and its built-in Mailpit. The symptom is a value you fixed reverting silently after an unrelated restart: `DB_DATABASE` back to `db`, so migrations land in DDEV's throwaway database, and `MAIL_HOST` back to `127.0.0.1`, so mail never reaches Buggregator. `.env` is ours to manage, seeded from `.env.example`.

HTTPS is used locally so cookie behavior across the four subdomains matches production. One-time host setup:

```bash
brew install mkcert nss && mkcert -install && ddev restart
```

DDEV always provisions its Postgres instance with a database named `db`, and that name cannot be configured. The application expects `syoksheet`, so `.ddev/scripts/create-databases.sh`, run by a `post-start` hook, creates it along with `syoksheet_audit` and the two testing databases on every start. Buckets are created the same way by `create-buckets.sh`, which runs in the rustfs-cli container because the AWS CLI lives there. Nothing is done by hand: a manually created database would not survive `ddev delete`, and a fresh clone would come up broken. The hook guards on `pg_database` because Postgres has no `CREATE DATABASE IF NOT EXISTS`, and needs no `GRANT`, since the `db` role is a superuser and owns what it creates.

## 📦 Services

| Service | Provides | Notes |
|---------|----------|-------|
| web | PHP 8.4, nginx, Node 24 | Serves all four subdomains |
| db | PostgreSQL 18 | Holds all four databases, created by the `post-start` hook. DDEV's own `db` database is left unused |
| redis | Redis 7 | Sessions, cache, queue |
| buggregator | Mail, dumps, logs, HTTP inspection | Replaces Mailpit. Speaks the Sentry protocol |
| rustfs | S3-compatible object storage | Stands in for Cloudflare R2. S3 API on 9000, console on 9001 |
| rustfs-cli | AWS CLI | Runs the bucket `post-start` hook. The RustFS image ships no S3 client, so the tool needs its own container. Idle otherwise |
| redis-insight | Redis browser UI | `ddev redis-insight`, or `https://syoksheet.ddev.site:5540`. Depends on the redis add-on. Local convenience only, never deployed |
| xhgui | Profiling | Started on demand with `ddev xhgui` |
| mailpit | DDEV built-in mail catcher | Unused. Mail goes to Buggregator, but DDEV always provides this and it cannot be removed |

Base URL: `https://app.syoksheet.ddev.site`. Three additional hostnames plus DDEV's own `syoksheet.ddev.site` give all four domains locally, so `Route::domain()` groups behave exactly as in production. Marketing sits on the bare hostname, mirroring the apex; there is no local `www.`, because there is no apex redirect to rehearse.

## 🗄️ Databases

Two **databases**, never two schemas. Postgres cannot join or foreign-key across databases, which is what enforces the audit log's "raw IDs, no cross-database FK constraints".

| Connection | Host | Database | Test database | Credentials |
|------------|------|----------|---------------|-------------|
| `pgsql` (default) | `db` | `syoksheet_primary` | `syoksheet_primary_testing` | `db` / `db` |
| `audit` | `db` | `syoksheet_audit` | `syoksheet_audit_testing` | `db` / `db` |

The suite runs against **PostgreSQL, not SQLite**. `phpunit.xml` points `DB_DATABASE` and `AUDIT_DB_DATABASE` at the two test databases, and `Tests\TestCase` refuses to run when either connection names a database that does not end in `_testing`, so a misconfiguration fails loudly instead of truncating development data.

```bash
ddev php artisan migrate:all              # runs both connections
ddev exec psql -d syoksheet_audit
```

Audit migrations live in `database/migrations/audit/` with their own history table on the `audit` connection.

> [!WARNING]
> Changing the Postgres major version means destroying the data volume, not only editing `database.version`. DDEV refuses to start against a volume built by a different major version, and the message does not always say why. `ddev delete -O` removes it, the `-O` skipping the snapshot. There is no local data worth preserving, but it will not happen by itself.

## 🧠 Redis

Configure `.ddev/redis/redis.conf` to match production exactly:

| Setting | Value | Why |
|---------|-------|-----|
| `maxmemory-policy` | `volatile-lru` | Evicts only keys with an expiry, so queued jobs can never be dropped |
| `appendonly` | `yes` | Survives restarts |
| `appendfsync` | `everysec` | At most one second of loss |

Eviction policy is per-instance, not per-database, so the 0/1/2/3 split does not by itself protect the queue. Never use `Cache::forever()`; always set a TTL.

> [!WARNING]
> The add-on writes this file with a `#ddev-generated` marker on line 2 and overwrites the file on any add-on operation while that marker is present. It has been removed deliberately. Do not restore it, and check it is still absent after running `ddev add-on get ddev/ddev-redis` again.

Verify at runtime rather than by reading the file:

```bash
docker exec ddev-syoksheet-redis redis-cli CONFIG GET maxmemory-policy
```

## 🐛 Buggregator

One container replacing several tools. Reached at `https://buggregator.syoksheet.ddev.site`.

| Use | How |
|-----|-----|
| Outgoing mail | `MAIL_MAILER=smtp`, `MAIL_HOST=buggregator`, `MAIL_PORT=1025` |
| Errors | `SENTRY_LARAVEL_DSN` points here locally, at Better Stack in staging and production. Same SDK, same code, and Better Stack ingests Sentry SDK payloads |
| Dumps | `dump()` lands here instead of corrupting an Inertia response |
| Webhook payloads | An HTTP endpoint to point outbound webhooks at, from Phase 16 |

Declared in `.ddev/docker-compose.buggregator.yaml`, ours rather than a third-party add-on. Image `ghcr.io/buggregator/server:latest`, no volume: captured events are disposable.

| Port | Serves | Reached from |
|------|--------|--------------|
| 8000 | Web UI, Sentry protocol, Ray, XHProf, HTTP dumps | The router, as `https://buggregator.syoksheet.ddev.site` |
| 1025 | SMTP | The web container only, as `buggregator:1025` |
| 9912 | Symfony VarDumper socket | Published to `127.0.0.1`, for the PhpStorm plugin |
| 9913 | Monolog `SocketHandler` | Published to `127.0.0.1`, for the PhpStorm plugin |

The two socket ports are published to the host because the IDE plugin connects over raw TCP from outside Docker rather than through the router. SMTP is deliberately not published: nothing outside the Docker network sends mail.

> [!WARNING]
> `VIRTUAL_HOST` is written out as `buggregator.${DDEV_SITENAME}.ddev.site`, not as `buggregator.$DDEV_HOSTNAME`. `DDEV_HOSTNAME` expands to a comma-separated list of all five project hostnames, so the DDEV docs' subdomain pattern would attach the prefix to the first entry only and leave four bare hostnames claimed alongside it. The hostname needs no entry in `additional_hostnames`: `VIRTUAL_HOST` alone routes it, and the mkcert certificate already covers it.

Never use Resend locally. Beyond the 3,000/month quota with its 100/day cap, development traffic genuinely delivers, and bounces from fixture data damage the production sending domain's reputation.

## 🗃️ Object Storage

RustFS stands in for R2 using the same S3 driver, so only the endpoint and credentials differ. This matters because the `local` disk does **not** support `Storage::temporaryUrl()`, and signed URLs are required by PDF export (24-hour expiry) and GDPR data exports (48-hour expiry).

RustFS proves the code path; it does not replicate R2's quirks (R2 has no object ACLs at all, and its CORS and error semantics are its own). Staging points at real R2 buckets for that reason.

| Setting | Value |
|---------|-------|
| S3 endpoint, from the web container | `http://rustfs:9000` |
| Console | `https://syoksheet.ddev.site:9001/rustfs/console/` |
| S3 endpoint, from the host browser | `https://syoksheet.ddev.site:9000` |
| Same over plain HTTP | `http://syoksheet.ddev.site:8998`, console on `8999` |
| Access key / secret | `rustfsadmin` / `rustfsadmin` |
| Public bucket | `syoksheet-public-local` |
| Private bucket | `syoksheet-private-local` |

The console path matters: `/rustfs/console/` on port 9001. The root of both ports is the S3 API, which answers an anonymous request with `AccessDenied`, so a bare `:9001` looks broken when it is not. The port also returns 503 with `x-rustfs-readiness-pending: iam` for a second or two after start, before IAM finishes initializing.

Local buckets carry `-local` for the same reason production carries `-production`: the name is always `syoksheet-<purpose>-<environment>` with no default case, so a misconfigured environment fails on a bucket that does not exist rather than quietly reaching one that does. The `backups`, `audit-archive` and `artifacts` buckets have no local counterpart, since nothing local runs those jobs.

`.ddev/docker-compose.rustfs.yaml` is committed rather than installed from an add-on, so a fresh clone needs no `ddev add-on get` for it. Why this service was chosen over the alternatives is recorded in syoksheet-docs → product/decisions.md.

Both buckets are created by a `post-start` hook in `.ddev/config.yaml`, never by hand in the console. `ddev delete` reclaims every volume in the project's Compose group, add-on volumes included, so a hand-made bucket does not survive and a fresh clone would come up with storage that fails on first write. Same reasoning as the `syoksheet` database hook above. The hook is allowed to fail the start, because `.ddev/config.yaml` sets `fail_on_hook_fail: true`; without it a failed hook still reports a successful `ddev start`.

The same script provisions CI, pointed at the published port through `RUSTFS_ENDPOINT`, so there is one set of `s3api` calls rather than two that drift apart.

## ⌨️ Commands

| Task | Command |
|------|---------|
| Artisan | `ddev php artisan ...` |
| Tests | `ddev php artisan test --compact` |
| Filtered tests | `ddev php artisan test --compact --filter=<Name>` |
| Pint | `ddev php vendor/bin/pint <paths>` |
| Larastan | `ddev php vendor/bin/phpstan analyse` |
| Svelte types | `ddev exec npm run check` |
| JS lint | `ddev exec npm run lint` |
| Install JS deps | `ddev exec npm ci` |
| Vite dev server | `ddev exec npm run dev` |
| Tinker | `ddev php artisan tinker` |
| PostgreSQL | `ddev psql` |
| Redis | `docker exec ddev-syoksheet-redis redis-cli PING` |
| List buckets | `ddev exec -s rustfs-cli aws --endpoint-url http://rustfs:9000 s3 ls` |
| Logs | `ddev php artisan pail` |
| Queue, day to day | `ddev php artisan queue:listen` |
| Queue, verifying behavior | `ddev php artisan horizon` |
| Profiling UI | `ddev xhgui` |
| Anything else | `ddev exec ...` |

> [!NOTE]
> `pint --dirty` fails locally because `.git` is not mounted into the container. Pass the changed paths explicitly. `redis-cli` is not installed in the web container, so Redis is inspected with `docker exec` against the `redis` container instead. In tinker the bare `Redis` name resolves to the phpredis extension's global class, not the facade: use the fully qualified `Illuminate\Support\Facades\Redis` or the container will report an undefined method.

Horizon is a **production dependency** (`require`, not `require-dev`) so that local and production share one queue configuration. The `audit` queue's retry-forever behavior is a Horizon supervisor setting, and hand-typed `queue:work` flags would exercise something different from what ships.

Workers are started manually, never as DDEV daemons: a background worker keeps running old code after every edit. `queue:listen` reloads per job, which suits iteration; `horizon` exercises the real supervisor configuration. The scheduler runs no daemon either. Invoke scheduled commands directly, and use `schedule:work` only when testing the schedule itself.

## 🧭 Conveniences

- Laravel Boost (MCP) provides schema inspection, read-only DB queries, and documentation search.
- Telescope is enabled locally for request, query and job debugging. It is local-only: a `require-dev` package, and every deploy runs `composer install --no-dev`.
- Never create or modify `.env` files directly.

## ⏳ Not Yet Local

| Service | Arrives | Note |
|---------|---------|------|
| Meilisearch | Phase 10 | No maintained DDEV add-on. Add a `.ddev/docker-compose.meilisearch.yaml`, the same pattern as `buggregator` |
| Reverb | Phase 7 | HTTPS means the browser needs `wss://`, so the port must be exposed with the mkcert certificate and `REVERB_*` plus `VITE_REVERB_*` set to match |
