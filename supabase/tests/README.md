# Isolated MarketLab checks

Install the project dependencies and run `npm run test:all` from the repository root.
This runs the Node tests under `scripts/*.test.mjs`, followed by SQL and HTTP checks
in all four database profiles. Use `npm run test:http` for the HTTP checks alone.
For SQL alone use `node scripts/test-db.mjs --all`. Any failure produces a nonzero exit.

| Command arguments for `node scripts/test-db.mjs` | Installation | Initial privileges |
| --- | --- | --- |
| No arguments | Fresh | Standard |
| `--upgrade` | Upgrade | Standard |
| `--broad-defaults` | Fresh | Broad |
| `--upgrade --broad-defaults` | Upgrade | Broad |

Each profile gets its own in-memory PGlite database with pgcrypto, synthetic users,
minimal Auth tables and a Storage bucket catalog. The runner reads no project credentials,
connects to no external database and skips pg_cron scheduling. It omits the demo
login from the in-memory schema and verifies the user table starts empty. It checks bucket metadata
only. Hosted Auth, object access, parallel transactions, scheduled jobs and
Telegram delivery require separate integration tests.

## Installation and permissions

The runner uses [prepare-schema.mjs](../../scripts/prepare-schema.mjs) and the
[snapshot manifest](../schema-snapshot.json) to validate migration history and order.
A fresh installation uses the generated schema. The upgrade starts before the first
verbatim migration in the snapshot, inserts a synthetic account and closed trade,
replays the included tail and pending migrations, then verifies the balance and trade.

The broad profile starts with grants on public tables, sequences and functions for
anon, authenticated and service_role. Both profiles expect the same effective access.
The grant migration `20261228105119_restrict_marketlab_grants.sql` supersedes earlier
grants on named MarketLab objects. Update the permission matrix when adding a table.
The service opens personal trades through `open_learning_trade`. Only the function
owner accesses the receipt table during that operation.

## Test discovery

The runner loads every SQL test in this directory except `security-fixture.sql`,
plus every `scripts/check-*.sql`. It enables PL/pgSQL assertions. Standalone tests
keep their own BEGIN and ROLLBACK and may use owner access for fixture setup.
The remaining tests run in rollback transactions with the shared synthetic fixture
and service_role, except for the catalog checks in `rls-permissions.sql`.

- Schema and access checks cover RLS, table and column privileges, sequences,
  server RPCs, staff roles, authentication and private video bucket configuration.
- Class checks cover membership, seat limits, teacher reports, notes, peer privacy,
  graded attempts and the separation of classroom and personal balances.
- Market and account checks cover order retries, stop execution, fees, stale quotes,
  rollback, collateral, rewards, equity, learning metrics and Telegram leases.

## Local HTTP checks

Use `node scripts/test-db.mjs --http` for SQL and HTTP in one profile, or
`--http-only` for HTTP alone. The following scripts can also be run directly with
Node. Each direct run uses a fresh database with broad defaults before migrations.

| Script in `scripts/` | Coverage |
| --- | --- |
| `check-class-market.mjs` | Seats, teacher permissions, personal and class trades, notes, wallet and repeated orders |
| `check-learning-path.mjs` | Login, assessments, lesson locks, remediation, four practice trades and final metrics with and without the video column |
| `check-learning-integration.mjs` | Moderator session, read-only user list, denied administrative writes, lesson versions and revocation |
| `check-lesson-translation.mjs` | Access checks, translated draft, stable answer IDs and saved content |

Each case clones the in-memory database, seeds course lessons and prices, switches
to the restricted service_role and closes the clone in a finally block. The test
client sends HTTP requests to a temporary loopback port. The harness loads the
application's route handlers, supplies request-local cookies and replaces external
translation with fixed provider responses. It uses no existing localhost server.

The Supabase client uses an in-process adapter for the REST operations in these
scenarios. Each call runs a separate SQL transaction. PGlite serializes database
access even when the HTTP clients send simultaneous requests. Verify actual lock
contention, PostgREST, Next.js middleware and external services separately on
a disposable deployment.
