# Employee Directory

[![CI](https://github.com/namanvashishtha/employee-directory-orane-assignment/actions/workflows/ci.yml/badge.svg)](https://github.com/namanvashishtha/employee-directory-orane-assignment/actions/workflows/ci.yml)

A full-stack application to **view, search, filter, add, edit and deactivate** employee records.
React 19 + TypeScript on the front end, an Express 5 REST API, and PostgreSQL 17 through Prisma.
Validation rules are written once and shared by both sides, and the server and database have the
final say.

![Employee list](docs/screenshots/employee-list.jpg)

## At a glance

- **Runs with one command.** `docker compose up --build`, then open http://localhost:8080. Sample
  data is seeded automatically.
- **One set of validation rules, enforced in three places.** The same Zod schemas drive the form,
  the API and the OpenAPI docs. PostgreSQL constraints are the final guarantee.
- **Correct under concurrency.** Duplicate employee IDs and emails are blocked by unique indexes
  even when requests race, and two people editing the same record cannot silently overwrite each
  other (optimistic locking).
- **Nothing is ever deleted, and every change is on record.** Deactivation is an explicit,
  confirmed, idempotent state change (`DELETE` returns `405`). Who changed what, and when, is
  written to an append-only audit table in the same transaction as the change itself.
- **Ready for a large directory.** Search is served by trigram indexes, the API offers keyset
  (cursor) pagination, and the CSV export streams any number of rows in constant memory.
- **Tested at every layer.** 157 unit, integration (real PostgreSQL) and UI tests, plus Playwright
  end-to-end journeys in a real browser. CI runs all of them, with lint, typecheck, build and the
  Docker images, on every push.
- **Built like a production service.** Per-client rate limits, Prometheus metrics, OpenTelemetry
  tracing, migrations as a separate deploy step and secrets read from files. RFC 9457 error
  responses with per-field details, and one request ID that links the response, the log lines,
  the trace and the audit entry. Swagger docs, a health check, security headers, request size
  limits and graceful shutdown.

## Reviewer's guide

If you have ten minutes, these files show the decisions that matter most:

| Look at                                                                                                                                       | What it shows                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/shared/src/employee.schema.ts`](packages/shared/src/employee.schema.ts)                                                            | Every validation rule and message, defined once and used by the form, the API and the OpenAPI document                             |
| [`migration.sql`: hand-written `CHECK` constraints](apps/api/prisma/migrations/20261208172625_init/migration.sql#L53)                         | Invariants Prisma cannot express: lower-case emails, non-blank names, `deactivated_at` consistent with status                      |
| [`employee.service.ts`](apps/api/src/modules/employees/employee.service.ts)                                                                   | The business rules: duplicate pre-check, stale-version check, idempotent deactivation                                              |
| [`employee.repository.ts`: `updateIfVersionMatches`](apps/api/src/modules/employees/employee.repository.ts#L127)                              | Optimistic locking as one conditional `UPDATE … WHERE id = ? AND version = ?`, and the audit event written in the same transaction |
| [`prisma-error-mapper.ts`](apps/api/src/errors/prisma-error-mapper.ts)                                                                        | A unique-index violation that wins a race becomes the same field-level `409` as the pre-check                                      |
| [The concurrency test](apps/api/test/integration/employees.api.test.ts#L113)                                                                  | Five simultaneous identical creates give exactly one `201`, four `409`s and one row                                                |
| [The atomicity test](apps/api/test/integration/audit-trail.api.test.ts#L144)                                                                  | Forces the audit insert to fail inside PostgreSQL and proves the change is rolled back with it                                     |
| [`migration.sql`: audit trail and search indexes](apps/api/prisma/migrations/20261209150000_audit_trail_and_search_indexes/migration.sql#L74) | The append-only trigger on `employee_events`, and the trigram indexes behind `ILIKE '%term%'`                                      |
| [`employee-order.ts`](apps/api/src/modules/employees/employee-order.ts#L108)                                                                  | Keyset pagination: a total order with an `id` tie-breaker, and an index-friendly "rows after this one" filter                      |
| [`employee.controller.ts`: `exportCsv`](apps/api/src/modules/employees/employee.controller.ts#L61)                                            | A CSV export streamed with backpressure from keyset batches, so memory stays flat at any size                                      |
| [`employee-edit-page.tsx`](apps/web/src/features/employees/pages/employee-edit-page.tsx#L120)                                                 | The UI explains a concurrent edit and offers to reload, instead of overwriting someone else's change                               |
| [`e2e/employee-directory.spec.ts`](e2e/employee-directory.spec.ts)                                                                            | The whole journey in a real browser: add, find, edit and deactivate an employee                                                    |

## Features

- **List** employees in a sortable, paginated table, with summary tiles for total, active and
  inactive employees and departments.
- **Search** by name, email or employee ID as you type (debounced, case-insensitive). Multi-word
  searches work: "aarav sharma" finds Aarav Sharma.
- **Filter** by department and status. Search, filters, sort and page live in the URL, so a view
  can be shared, the back button works, and saving a form returns you to the same filtered list.
- **Add and edit** employees with inline validation. Errors the server finds, such as a duplicate
  email, appear under the matching field.
- **Deactivate** with a confirmation dialog. Inactive employees stay in the directory and are
  clearly marked.
- **History** on every employee's page: who added, changed, deactivated or reactivated them, what
  changed (old and new values) and when.
- **Export CSV** of exactly what the list shows (same search, filters and sort), every page of it.
- **Choose the page size** (10, 25, 50 or 100 rows), kept in the URL like the rest of the view.
- **Unsaved changes are protected.** Leaving a form with unsaved edits asks first; closing or
  reloading the tab brings up the browser's own warning.
- **Every state is handled:** loading skeletons, empty results with a "clear filters" action, and
  error states with retry.

| Validation (server-side duplicates shown on the right fields)      | Deactivation needs confirmation                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| ![Duplicate validation](docs/screenshots/duplicate-validation.jpg) | ![Deactivate confirmation](docs/screenshots/deactivate-confirmation.jpg) |

---

## Contents

- [Quick start](#quick-start)
- [Running the tests](#running-the-tests)
- [Technology choices](#technology-choices)
- [Architecture](#architecture)
- [API](#api)
- [Operations](#operations)
- [Data model](#data-model)
- [Key design decisions](#key-design-decisions)
- [Assumptions](#assumptions)
- [Known limitations and what I would do next](#known-limitations-and-what-i-would-do-next)
- [Notes](#notes)

---

## Quick start

### Option A: Docker (one command)

Requires Docker Desktop (or Docker Engine with Compose v2).

```bash
docker compose up --build
```

| What                  | URL                              |
| --------------------- | -------------------------------- |
| Application           | http://localhost:8080            |
| API docs (Swagger UI) | http://localhost:8080/api/docs   |
| Health check          | http://localhost:8080/api/health |

Start-up runs in order: the database, then a one-off `migrate` container that applies the
migrations and runs the seed script, then the API (only if migrating succeeded), then nginx.
The seed is idempotent: it creates the sample data once and never overwrites changes made in the
app. Stop with `docker compose down` (add `-v` to delete the database volume and start fresh).

The database password is read from a secret file, `deploy/secrets/db_password.dev`. That file
exists for local development only; see [Secrets](#secrets) for how other environments supply it.

**With traces and metrics (optional).** An add-on Compose file starts Jaeger and Prometheus next
to the app and switches tracing on:

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d --build
```

| What                 | URL                    |
| -------------------- | ---------------------- |
| Traces (Jaeger)      | http://localhost:16686 |
| Metrics (Prometheus) | http://localhost:9090  |

`docker compose up -d --remove-orphans` returns to the plain stack.

### Option B: local development (hot reload)

Requires **Node.js 20.19+** (24 LTS recommended, see `.nvmrc`) and **PostgreSQL 14+**.

```bash
npm install
cp apps/api/.env.example apps/api/.env   # points at the compose database on port 5433
docker compose up -d db                  # or use your own PostgreSQL and edit DATABASE_URL
npm run db:setup                         # apply migrations + seed sample data
docker compose stop web                  # free port 8080 if the Docker app is running
npm run dev                              # web app on :8080 (API on :3000 behind it)
```

Open http://localhost:8080. **The app is always on port 8080**, in Docker and in dev mode, so run
one or the other. Both use the same database (the compose `db` service), so data you enter is
visible in either. The Vite dev server proxies `/api` to the API, so no CORS configuration is
needed; in Docker, nginx plays the same role.

### Seed data

5 departments (Engineering, Product, Human Resources, Finance, Sales) and 12 employees, 3 of
them inactive. The data is in [`apps/api/prisma/seed-data.ts`](apps/api/prisma/seed-data.ts).

---

## Running the tests

| Command                                                       | What runs                                                                  |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `npm test`                                                    | Everything below except end-to-end (**157 tests**)                         |
| `npm test -w @ed/shared`                                      | Unit tests for the shared validation rules (29)                            |
| `npm test -w @ed/api`                                         | API unit tests (35) + **integration tests against a real PostgreSQL** (71) |
| `npm test -w @ed/web`                                         | UI tests: React Testing Library + MSW against the real routes (22)         |
| `npm run test:e2e`                                            | Playwright end-to-end in a real browser against the running stack (3)      |
| `npm run lint` · `npm run typecheck` · `npm run format:check` | Static checks                                                              |

Notes:

- **Integration tests** use a separate database. It is derived from `DATABASE_URL` with the name
  `employee_directory_test`, or you can set `TEST_DATABASE_URL`. The suite creates and migrates
  it automatically, and **refuses to run against any database whose name does not end in
  `_test`**, because tests truncate tables.
- **End-to-end tests** use the app on http://localhost:8080 (Docker or dev mode), or start
  `npm run dev` if nothing is running. First run `npx playwright install chromium` once, or set
  `PLAYWRIGHT_CHANNEL=chrome` to use an installed Chrome. They add uniquely named test
  employees, so run them against a database whose contents you don't mind changing.
- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs lint, format check,
  typecheck, all tests (with a PostgreSQL service container), the production build, Playwright,
  and the Docker image build.

What the backend tests prove (the important business rules):

- Every required field is validated with a readable message. Email format and real calendar
  dates (e.g. `2025-02-30` is rejected) are checked by the server, not only by the browser.
- Employee ID and email are unique. This holds **case-insensitively** and **under concurrency**:
  five simultaneous identical creates produce exactly one `201` and four `409`s.
- Real PostgreSQL unique-index violations are mapped to the correct field.
- Updates with a stale `version` are rejected (`409 STALE_VERSION`), so concurrent edits are
  never silently lost.
- Employee ID cannot be changed after creation.
- Deactivation keeps the record, is idempotent, and `DELETE` is not supported (`405`).
- Search matches full names ("aarav sharma"), emails and IDs; `%` and `_` are treated literally.
- Every create, update and deactivation records who did it, what changed and the request ID.
  The test forces the audit insert to fail inside PostgreSQL and checks that the change is
  rolled back with it. The audit table rejects `UPDATE` and `DELETE`. Rejected writes and no-op
  saves record nothing.
- Keyset pagination walks every sort field in both directions in exactly the list's order, on
  data full of duplicate names. A cursor stays put when rows are inserted before it.
- The trigram indexes are usable for the exact SQL Prisma generates for search (checked with
  `EXPLAIN`).
- The CSV export streams more than 1,000 rows in batches, every row exactly once, with
  spreadsheet formulas neutralised.
- Rate limits answer `429` Problem Details with `Retry-After`; metrics are labelled by route
  template, never by raw URL.

---

## Technology choices

| Layer        | Choice                                                                                     | Why                                                                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language     | **TypeScript** everywhere (strict)                                                         | One language end to end, so the API contract and validation rules can be shared.                                                                                                                                                |
| Front end    | **React 19 + Vite**                                                                        | Fast dev loop, simple production build.                                                                                                                                                                                         |
| Server state | **TanStack Query**                                                                         | Caching, loading/error states, and cache invalidation after writes, so the list updates without a manual refresh.                                                                                                               |
| Forms        | **React Hook Form + Zod resolver**                                                         | Accessible, low-re-render forms that use the _same_ schema as the API.                                                                                                                                                          |
| UI           | **Tailwind CSS** + small shadcn-style components, **Radix** AlertDialog, **sonner** toasts | Consistent and readable. Brand colours live in one `@theme` block in `index.css`. Radix supplies the accessible, focus-trapped confirmation dialog. Native `<select>` and `<input type="date">` keep forms simple and testable. |
| Routing      | **React Router**                                                                           | Deep-linkable pages (`/employees/:id/edit`); list filters live in the URL.                                                                                                                                                      |
| API          | **Express 5**                                                                              | Small and well understood. v5 forwards async errors to the error handler natively.                                                                                                                                              |
| Database     | **PostgreSQL 17**                                                                          | Relational, with the constraints this domain needs (unique, FK, CHECK, `DATE`).                                                                                                                                                 |
| Data access  | **Prisma 7** (with the `pg` driver adapter)                                                | Type-safe queries and versioned SQL migrations that are committed and reviewable.                                                                                                                                               |
| Validation   | **Zod 4** in `@ed/shared`                                                                  | Single source of truth for rules and messages; also generates the OpenAPI request schemas.                                                                                                                                      |
| Tests        | **Vitest**, **Supertest**, **React Testing Library**, **MSW**, **Playwright**              | Unit, real-database integration, UI and end-to-end layers.                                                                                                                                                                      |
| Operations   | **express-rate-limit**, **prom-client**, **OpenTelemetry** (Jaeger + Prometheus add-on)    | Standard, vendor-neutral building blocks: Prometheus text format for metrics, OTLP for traces, IETF `RateLimit` headers.                                                                                                        |
| Delivery     | **Docker Compose** (PostgreSQL + migrate job + API + nginx), **GitHub Actions**            | One-command run, automated verification.                                                                                                                                                                                        |

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React SPA<br/>pages · components · TanStack Query"]
  end
  UI -- "/api/v1 (JSON)" --> P["nginx (Docker)<br/>or Vite proxy (dev)"]
  P --> R
  subgraph API["Express API"]
    R["Routes"] --> C["Controllers<br/>validate input"] --> S["Services<br/>business rules"] --> D["Repositories<br/>Prisma queries"]
    E["Error handler<br/>RFC 9457 Problem Details"]
  end
  D --> DB[("PostgreSQL<br/>unique · FK · CHECK constraints<br/>append-only audit trail")]
  MJ["migrate job<br/>(deploy step)"] --> DB
  SH[["@ed/shared<br/>Zod schemas + API types"]] -.-> UI
  SH -.-> C
  API -. "OTLP traces" .-> J[("Jaeger")]
  PR[("Prometheus")] -. "scrape /metrics" .-> API
```

**Validation happens in three layers.** The browser validates for instant feedback. The API
re-validates every request with the same schemas, and that check is authoritative. The database
constraints are the final guarantee, including for writers other than this API.

```
employee-directory/
├─ packages/shared/          Zod schemas, enums, API contract types, date helpers (+ unit tests)
├─ apps/api/
│  ├─ prisma/                schema.prisma, migrations/ (SQL), seed.ts, seed-data.ts
│  ├─ src/
│  │  ├─ app.ts              composition root: wires repositories → services → controllers
│  │  ├─ server.ts           start-up + graceful shutdown
│  │  ├─ instrumentation.ts  OpenTelemetry bootstrap, loaded with `node --import` (off by default)
│  │  ├─ migrate.ts          deploy step: migrations (+ seed), run as its own container
│  │  ├─ config/             environment validation (fails fast), *_FILE secrets
│  │  ├─ errors/             AppError types, Prisma error mapping, Problem Details
│  │  ├─ lib/                metrics, tracing helpers, logger, audit request context
│  │  ├─ middleware/         error handler, 404/405 handlers, rate limits
│  │  ├─ modules/employees/  routes · controller · service · repository · mapper
│  │  │                      + ordering/keyset cursors, audit diffs, CSV format
│  │  ├─ modules/departments/
│  │  └─ docs/openapi.ts     OpenAPI 3.1 document (request schemas generated from Zod)
│  └─ test/                  unit/ and integration/ (real PostgreSQL)
├─ apps/web/src/
│  ├─ app/                   routes, layout, query client
│  ├─ components/            shared UI (ui/ primitives, empty/error states)
│  ├─ features/employees/    api/ (fetch + query hooks) · components/ · hooks/ · pages/
│  └─ test/                  MSW fake API + render helper
├─ e2e/                      Playwright specs
├─ deploy/                   Prometheus config, local-development secret
├─ docs/screenshots/         images used in this README
├─ docker-compose.yml
└─ docker-compose.observability.yml   optional Jaeger + Prometheus add-on
```

---

## API

Base path `/api/v1`. Interactive documentation: **`/api/docs`** (raw spec: `/api/openapi.json`).

| Method | Path                        | Purpose                                                                                                  | Success                     | Errors              |
| ------ | --------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------- |
| `GET`  | `/employees`                | List with `search`, `departmentId`, `status`, `sort`, `order`, `pageSize` (≤100), and `page` or `cursor` | `200 { data, meta }`        | `400`               |
| `GET`  | `/employees/export`         | CSV of everyone the list would show for the same filters and sort (every page)                           | `200 text/csv`              | `400`               |
| `GET`  | `/employees/:id`            | One employee                                                                                             | `200 { data }`              | `400`, `404`        |
| `GET`  | `/employees/:id/events`     | The employee's audit trail, newest first                                                                 | `200 { data }`              | `400`, `404`        |
| `POST` | `/employees`                | Create                                                                                                   | `201 { data }` + `Location` | `400`, `409`        |
| `PUT`  | `/employees/:id`            | Update editable fields; body includes `version`                                                          | `200 { data }`              | `400`, `404`, `409` |
| `POST` | `/employees/:id/deactivate` | Deactivate (idempotent, record kept)                                                                     | `200 { data }`              | `404`               |
| `GET`  | `/departments`              | Departments for the filter and form                                                                      | `200 { data }`              |                     |
| `GET`  | `/api/health`               | Liveness + database check                                                                                | `200` / `503`               |                     |

Any other method on these paths returns `405` with an `Allow` header. There is no `DELETE`.
Every `/api/v1` endpoint can also answer `429` (see [Rate limiting](#rate-limiting)).

**Paging.** `page` gives numbered pages and a total, which is what the UI uses. `cursor` is
keyset pagination: pass the previous response's `meta.nextCursor` to continue after its last
row. Each keyset page costs the same however deep it is and skips the `COUNT(*)`, so API clients
walking a large directory should use it. Every response carries `nextCursor`, so a client can
start with page 1 and continue with cursors. A cursor is tied to the `sort` and `order` it was
made for.

**Who made a change.** `POST` and `PUT` requests may send an `X-Actor` header (up to 100
characters), recorded in the audit trail; without it the actor is `anonymous`. See
[Assumptions](#assumptions).

**Errors** follow [RFC 9457 Problem Details](https://www.rfc-editor.org/rfc/rfc9457)
(`application/problem+json`), with a stable `code` and per-field `errors`:

```json
{
  "type": "https://employee-directory.local/problems/duplicate-value",
  "title": "Conflict",
  "status": 409,
  "detail": "A record with the same unique value already exists.",
  "code": "DUPLICATE_VALUE",
  "instance": "/api/v1/employees",
  "requestId": "6f1c2a9e-…",
  "errors": [{ "field": "email", "message": "An employee with this email already exists" }]
}
```

Codes: `VALIDATION_FAILED` (400), `MALFORMED_REQUEST` (400), `NOT_FOUND` (404),
`METHOD_NOT_ALLOWED` (405), `DUPLICATE_VALUE` (409), `STALE_VERSION` (409),
`PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500, never leaks internals).
Every response carries an `x-request-id` header (taken from the caller or generated). The same
ID appears in the log lines, on the trace, and on any audit event the request wrote.

---

## Operations

### Rate limiting

Each client (by IP address) gets 600 requests a minute across `/api/v1`, and separately 60
writes (`POST`/`PUT`) a minute, since writes are costlier and are what a runaway script would
hammer. Responses carry the IETF `RateLimit` and `RateLimit-Policy` headers; over the limit, the
API answers `429` Problem Details with `Retry-After`. The health check and `/metrics` are never
limited. All of this is configurable (`RATE_LIMIT_*`, see `apps/api/.env.example`).

The client address comes from `X-Forwarded-For` only as far as `TRUST_PROXY` allows: Compose
sets it to `1` (exactly one proxy, nginx), so a client cannot dodge the limit by sending its own
header. Counters live in memory, which suits a single API instance; see
[Known limitations](#known-limitations-and-what-i-would-do-next).

### Metrics

`GET /metrics` on the API port serves Prometheus metrics: `http_requests_total` and
`http_request_duration_seconds` by method, route template (`/api/v1/employees/:id`, never the
raw URL, so label cardinality stays bounded) and status code, plus Node.js process metrics (CPU,
memory, event-loop lag, GC). It is deliberately outside `/api`: nginx and the Vite proxy only
forward `/api`, so browsers cannot reach it, while Prometheus scrapes the API container
directly ([`deploy/prometheus.yml`](deploy/prometheus.yml)).

### Tracing

[`src/instrumentation.ts`](apps/api/src/instrumentation.ts) starts OpenTelemetry before the app
loads (`node --import`). Each request then becomes a trace: the HTTP request, the Express route,
every Prisma operation and the SQL it ran. An incoming W3C `traceparent` header is honoured. Log
lines carry `trace_id`/`span_id`, and spans carry the request ID, so a log line, a trace and an
audit entry can each lead to the others.

Tracing is off unless an exporter is configured with the standard variables
(`OTEL_EXPORTER_OTLP_ENDPOINT=http://jaeger:4318`, or `OTEL_TRACES_EXPORTER=console` to print
spans locally). When it is off, none of it is loaded.

### Migrations are a deploy step

The API never changes the schema. [`src/migrate.ts`](apps/api/src/migrate.ts) applies pending
migrations (and, with `SEED=true`, the sample data), then exits. It runs from the same image as
the API, as the `migrate` service in Compose, and the API starts only after it has succeeded.
Elsewhere it would be a Kubernetes Job or a pre-deploy hook. This way several replicas never
race to migrate, the API's database role needs no DDL rights, and a failed migration stops the
rollout before new code serves traffic.

### Secrets

Any secret setting can be given as `<NAME>_FILE`, the path of a file holding the value:
`DATABASE_URL_FILE`, or `DATABASE_PASSWORD_FILE` to keep the password out of the URL. This is
how secret managers hand secrets to applications: Vault Agent and the Secrets Store CSI driver
render files, and Kubernetes and Docker mount secrets as files. The application stays
vault-agnostic, and the value never sits in an environment variable, where it would show up in
`docker inspect`, crash reports and child processes.

In Compose, PostgreSQL (`POSTGRES_PASSWORD_FILE`), the migrate job and the API all read one
secret file. Locally that is `deploy/secrets/db_password.dev`; set `DB_PASSWORD_FILE` to point
Compose at a file your secret manager writes instead.

---

## Data model

The migration is [`apps/api/prisma/migrations/…_init/migration.sql`](apps/api/prisma/migrations/20261208172625_init/migration.sql).

**departments**: `id` (PK), `name` (unique).

**employees**

| Column                     | Type                       | Rules                                                                         |
| -------------------------- | -------------------------- | ----------------------------------------------------------------------------- |
| `id`                       | `SERIAL`                   | Primary key (database-generated)                                              |
| `employee_id`              | `VARCHAR(20)`              | Required, **unique**, upper-cased, format `EMP` + 3–6 digits                  |
| `first_name`, `last_name`  | `VARCHAR(100)`             | Required, trimmed, `CHECK` not blank                                          |
| `email`                    | `VARCHAR(254)`             | Required, valid, **unique**; stored lower-case (`CHECK email = lower(email)`) |
| `department_id`            | `INT`                      | Required, `FK → departments(id)`, `ON DELETE RESTRICT`                        |
| `date_of_joining`          | `DATE`                     | Required, real calendar date, 1950-01-01 to one year from today               |
| `status`                   | enum `ACTIVE` / `INACTIVE` | Required                                                                      |
| `deactivated_at`           | `TIMESTAMPTZ`              | `CHECK`: set exactly when status is `INACTIVE`                                |
| `version`                  | `INT`                      | Optimistic-locking token, `CHECK > 0`                                         |
| `created_at`, `updated_at` | `TIMESTAMPTZ`              | Audit timestamps                                                              |

Indexes: unique on `employee_id` and `email`; b-tree on `department_id`, `status` and
`(first_name, last_name, id)` (the default sort, with its tie-breaker, so keyset pages are read
straight off the index); GIN trigram (`pg_trgm`) on `first_name`, `last_name`, `email` and
`employee_id`, which serve the `ILIKE '%term%'` search that a b-tree cannot.

**employee_events** (audit trail, [migration](apps/api/prisma/migrations/20261209150000_audit_trail_and_search_indexes/migration.sql))

| Column               | Type           | Rules                                                     |
| -------------------- | -------------- | --------------------------------------------------------- |
| `id`                 | `SERIAL`       | Primary key                                               |
| `employee_record_id` | `INT`          | `FK → employees(id)`, `ON DELETE RESTRICT`                |
| `type`               | enum           | `CREATED`, `UPDATED`, `DEACTIVATED`, `REACTIVATED`        |
| `actor`              | `VARCHAR(100)` | Who made the change; `CHECK` not blank                    |
| `request_id`         | `VARCHAR(128)` | The request that made it (matches the logs and the trace) |
| `changes`            | `JSONB`        | `{ field: { from, to } }`; `CHECK` it is an object        |
| `occurred_at`        | `TIMESTAMPTZ`  | When                                                      |

A trigger rejects every `UPDATE` and `DELETE`, so the history cannot be rewritten by any writer.
Index on `(employee_record_id, occurred_at, id)` for one employee's history.

---

## Key design decisions

Each decision below names the problem, what I chose, and what it costs.

1. **One set of validation rules, enforced in three places.** Rules written twice drift apart:
   the form accepts something the API rejects, or the messages differ. So the Zod schemas in
   `@ed/shared` drive the form, the API and the OpenAPI docs, and the server never trusts the
   client. _Cost:_ the front end and back end share a build-time dependency, which is fine inside
   one repository.
2. **Uniqueness is guaranteed by the database.** A "check, then insert" in application code can
   race: two requests both see the email as free and both insert. The service still runs a
   pre-check, because it gives friendly messages and reports a duplicate ID and email together,
   but the unique indexes are the real guarantee, and their violations are mapped to the same
   `409`. A test fires five identical creates at once to prove it.
3. **Deactivation is a state transition, not a delete.** HR records are referenced elsewhere and
   needed for history. `POST /employees/:id/deactivate` is explicit, idempotent and keeps the
   record, and a conditional update means concurrent deactivations cannot overwrite the original
   timestamp. Setting status to Inactive in the edit form goes through the same confirmation step.
4. **Optimistic locking for edits.** Without it, the last person to press Save silently wipes out
   the other's change. Each update must carry the `version` it was based on and is applied as one
   conditional `UPDATE`. If someone else saved first, the UI explains it and offers to reload.
   _Cost:_ an extra field in the update contract. Locking rows instead would hold database locks
   while someone fills in a form.
5. **Dates are calendar dates.** `dateOfJoining` stays a `YYYY-MM-DD` string end to end and a
   `DATE` column in PostgreSQL, so no timezone can shift it by a day.
6. **The URL holds the list state.** Search, filters, sort and page are query parameters, parsed
   with the shared schema, so links are shareable, the back button works, and after saving a form
   you return to the same filtered view.
7. **The audit trail is written with the change, not after it.** Logging changes from
   application code after the write can lose events (a crash between the two) or record changes
   that were rolled back. Each write and its `employee_events` row share one transaction, so
   both commit or neither does. A test proves it by making the insert fail inside PostgreSQL.
   Values are stored as a person would read them (the department's name), so the history stays
   true even if reference data changes. A no-op save writes nothing. _Cost:_ one extra insert per
   write, and a slightly longer transaction.
8. **Two ways to page.** Numbered pages with a total suit people, and `OFFSET` is fine at
   directory sizes. For API clients walking large result sets, keyset pagination (`cursor`)
   seeks straight to the last row's sort values instead of reading and discarding everything
   before it, and does not shift when rows are inserted. Every sort ends with `id`, so the order
   is total even with duplicate names. The CSV export uses the same mechanism internally.
   _Cost:_ cursors only go forward and cannot jump to page N.
9. **Thin layers, explicit wiring.** Controllers only translate HTTP, services hold the business
   rules, and repositories own Prisma. [`createApp()`](apps/api/src/app.ts) wires them by hand
   with no DI framework, and the tests use the same factory with a test database.

---

## Assumptions

Where the brief left room for interpretation, I went with these:

- **Employee ID format** is `EMP` followed by 3–6 digits (from the brief's example `EMP001`). It
  is entered by the user, normalised to upper case, and **cannot be changed after creation**
  because other systems would refer to it.
- **Email uniqueness ignores case** (`Aarav@Example.com` = `aarav@example.com`). Emails are stored
  lower-cased.
- **Date of joining** must be a real date between 1950-01-01 and one year from today. Future
  dates cover accepted offers.
- **Status is set on create** (default Active in the form). An employee can be created as
  Inactive, e.g. when back-filling historical records.
- **Reactivation** is supported by editing the employee and setting Status to Active. The brief
  only asks for deactivation, so there is no separate "reactivate" button.
- **Departments are reference data** managed by migrations and the seed. The UI lists them but
  does not create or rename them.
- **Search** is case-insensitive, matches name, email and employee ID, and requires every word
  to match, so "aarav sharma" finds Aarav Sharma.
- **No authentication.** The app is treated as an internal tool for a single trusted role, and
  the brief does not mention users or permissions. See the next section.
- **Who made a change** is taken from the optional `X-Actor` request header, and is `anonymous`
  without it (the web app does not send one). Without sign-in, any identity would be
  self-declared; the audit trail is built so that, once SSO exists, `actor` becomes the
  authenticated user's ID and nothing else changes.
- **Desktop and laptop screens** are the target, as the brief says. The layout still adapts
  reasonably (the table scrolls horizontally and the filters stack) on narrow screens.

---

## Known limitations and what I would do next

Deliberately **not** built, to keep the scope proportional to the brief: authentication,
department management, bulk import, and any integration with HR/payroll systems (excluded by the
brief).

Known limitations in what is built:

- The Employee ID **format** (`EMP` + digits, upper case) is enforced by the shared schema in the
  API, but not by a database `CHECK` the way email case is. A direct SQL insert could bypass it.
- The summary tiles make one small count request each. At scale, a single `/employees/stats`
  endpoint with `GROUP BY status` would replace them.
- The audit trail records who a caller _says_ it is (`X-Actor`) until there is sign-in.
- Employees created before the audit trail was added have no "created" entry; their history
  starts with their first change after the migration, and the UI says so.
- Rate-limit counters are kept in each API process. With several replicas, both limiters need a
  shared store (e.g. Redis) for the limit to be global.
- Search terms shorter than three characters have no trigrams, so they cannot use the trigram
  indexes and fall back to a scan.
- Only the default sort (name) is fully index-backed for keyset paging; other sorts would get
  composite indexes once real query patterns justify them.

With more time, or before production use:

- **AuthN/AuthZ**: SSO/OIDC login and roles (e.g. HR admin can write, others read-only),
  enforced in API middleware. The audit `actor` then comes from the signed-in user.
- **Audit**: a directory-wide audit view with filters, paging for very long histories, and a
  retention policy.
- **Operations**: a shared rate-limit store (Redis), alerting rules and dashboards on the
  metrics, trace sampling tuned for production traffic, and Vault Agent or the CSI driver wired
  into the real deployment target.

---

## Notes

**Branding.** The UI follows Orane Consulting's public visual identity (logo, navy and blue
palette, Plus Jakarta Sans), as an internal tool for Orane would. The Orane Consulting name and
logo belong to Orane Consulting and are used here only for this technical assessment.

**Dependencies.**

- `npm audit` reports **0 vulnerabilities**. One transitive package, `effect` (used by Prisma's
  config loader), is raised to its patched release via `overrides` in the root `package.json`.
  Because Prisma declares an exact version, `npm ls` labels it "invalid"; this is expected.
- `allowScripts` in the root `package.json` approves install scripts only for the packages that
  need them (Prisma, esbuild) on npm versions that enforce script approval; older npm ignores it.
