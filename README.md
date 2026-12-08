# Employee Directory

A full-stack application to **view, search, filter, add, edit and deactivate** employee records.
React + TypeScript on the front end, an Express 5 REST API, and PostgreSQL. Validation rules are
shared by both sides, and the server and database have the final say.

![Employee list](docs/screenshots/employee-list.jpg)

> **Branding:** the UI follows Orane Consulting's public visual identity (logo, navy and blue
> palette, Plus Jakarta Sans), as an internal tool for Orane would. The Orane Consulting name and
> logo belong to Orane Consulting and are used here only for this technical assessment.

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
- [Data model](#data-model)
- [Key design decisions](#key-design-decisions)
- [Assumptions](#assumptions)
- [Trade-offs and what I would do next](#trade-offs-and-what-i-would-do-next)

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

On start-up the API container applies the migrations and runs the seed script. The seed is
idempotent: it creates the sample data once and never overwrites changes made in the app.
Stop with `docker compose down` (add `-v` to delete the database volume and start fresh).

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

| Command                                                       | What runs                                                             |
| ------------------------------------------------------------- | --------------------------------------------------------------------- |
| `npm test`                                                    | Everything below except end-to-end (**84 tests**)                     |
| `npm test -w @ed/shared`                                      | Unit tests for the shared validation rules (29)                       |
| `npm test -w @ed/api`                                         | API unit tests + **integration tests against a real PostgreSQL** (41) |
| `npm test -w @ed/web`                                         | UI tests: React Testing Library + MSW against the real routes (14)    |
| `npm run test:e2e`                                            | Playwright end-to-end in a real browser against the running stack (2) |
| `npm run lint` · `npm run typecheck` · `npm run format:check` | Static checks                                                         |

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

What the backend tests prove (the "important business rules"):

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

---

## Technology choices

| Layer        | Choice                                                                                     | Why                                                                                                                                                                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language     | **TypeScript** everywhere (strict)                                                         | One language end to end, so the API contract and validation rules can be shared.                                                                                                                                                                                                                     |
| Front end    | **React 19 + Vite**                                                                        | Fast dev loop, simple production build.                                                                                                                                                                                                                                                              |
| Server state | **TanStack Query**                                                                         | Caching, loading/error states, and cache invalidation after writes, so the list updates without a manual refresh.                                                                                                                                                                                    |
| Forms        | **React Hook Form + Zod resolver**                                                         | Accessible, low-re-render forms that use the _same_ schema as the API.                                                                                                                                                                                                                               |
| UI           | **Tailwind CSS** + small shadcn-style components, **Radix** AlertDialog, **sonner** toasts | Consistent and readable. Brand colours live in one `@theme` block in `index.css`; the Plus Jakarta Sans font is bundled from npm, so the app works offline. Radix supplies the accessible focus-trapped confirmation dialog. Native `<select>`/`<input type="date">` keep forms simple and testable. |
| Routing      | **React Router**                                                                           | Deep-linkable pages (`/employees/:id/edit`); list filters live in the URL.                                                                                                                                                                                                                           |
| API          | **Express 5**                                                                              | Small and well understood. v5 forwards async errors to the error handler natively.                                                                                                                                                                                                                   |
| Database     | **PostgreSQL 17**                                                                          | Relational, with the constraints this domain needs (unique, FK, CHECK, `DATE`).                                                                                                                                                                                                                      |
| Data access  | **Prisma 7** (with the `pg` driver adapter)                                                | Type-safe queries and versioned SQL migrations that are committed and reviewable.                                                                                                                                                                                                                    |
| Validation   | **Zod 4** in `@ed/shared`                                                                  | Single source of truth for rules and messages; also generates the OpenAPI request schemas.                                                                                                                                                                                                           |
| Tests        | **Vitest**, **Supertest**, **React Testing Library**, **MSW**, **Playwright**              | Unit, real-database integration, UI and end-to-end layers.                                                                                                                                                                                                                                           |
| Delivery     | **Docker Compose** (PostgreSQL + API + nginx), **GitHub Actions**                          | One-command run, automated verification.                                                                                                                                                                                                                                                             |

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
  D --> DB[("PostgreSQL<br/>unique · FK · CHECK constraints")]
  SH[["@ed/shared<br/>Zod schemas + API types"]] -.-> UI
  SH -.-> C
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
│  │  ├─ config/             environment validation (fails fast)
│  │  ├─ errors/             AppError types, Prisma error mapping, Problem Details
│  │  ├─ middleware/         error handler, 404/405 handlers
│  │  ├─ modules/employees/  routes · controller · service · repository · mapper
│  │  ├─ modules/departments/
│  │  └─ docs/openapi.ts     OpenAPI 3.1 document (request schemas generated from Zod)
│  └─ test/                  unit/ and integration/ (real PostgreSQL)
├─ apps/web/src/
│  ├─ app/                   routes, layout, query client
│  ├─ components/            shared UI (ui/ primitives, empty/error states)
│  ├─ features/employees/    api/ (fetch + query hooks) · components/ · hooks/ · pages/
│  └─ test/                  MSW fake API + render helper
├─ e2e/                      Playwright specs
├─ docs/adr/                 architecture decision records
└─ docker-compose.yml
```

---

## API

Base path `/api/v1`. Interactive documentation: **`/api/docs`** (raw spec: `/api/openapi.json`).

| Method | Path                        | Purpose                                                                                  | Success                     | Errors              |
| ------ | --------------------------- | ---------------------------------------------------------------------------------------- | --------------------------- | ------------------- |
| `GET`  | `/employees`                | List with `search`, `departmentId`, `status`, `page`, `pageSize` (≤100), `sort`, `order` | `200 { data, meta }`        | `400`               |
| `GET`  | `/employees/:id`            | One employee                                                                             | `200 { data }`              | `400`, `404`        |
| `POST` | `/employees`                | Create                                                                                   | `201 { data }` + `Location` | `400`, `409`        |
| `PUT`  | `/employees/:id`            | Update editable fields; body includes `version`                                          | `200 { data }`              | `400`, `404`, `409` |
| `POST` | `/employees/:id/deactivate` | Deactivate (idempotent, record kept)                                                     | `200 { data }`              | `404`               |
| `GET`  | `/departments`              | Departments for the filter and form                                                      | `200 { data }`              |                     |
| `GET`  | `/api/health`               | Liveness + database check                                                                | `200` / `503`               |                     |

Any other method on these paths returns `405` with an `Allow` header. There is no `DELETE`.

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
`PAYLOAD_TOO_LARGE` (413), `INTERNAL_ERROR` (500, never leaks internals). Every response carries
an `x-request-id` header (taken from the caller or generated) that also appears in the logs.

---

## Data model

The migration is [`apps/api/prisma/migrations/…_init/migration.sql`](apps/api/prisma/migrations).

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
`(first_name, last_name)` (the default sort).

---

## Key design decisions

Short write-ups are in [`docs/adr/`](docs/adr).

1. **One set of validation rules, enforced in three places**
   ([ADR 1](docs/adr/0001-shared-validation-schemas.md)). The Zod schemas in `@ed/shared` drive
   the form, the API and the OpenAPI docs. The server never trusts the client.
2. **Uniqueness is guaranteed by the database**
   ([ADR 2](docs/adr/0002-database-enforced-uniqueness.md)). A pre-check gives friendly messages
   (and reports a duplicate ID and email together), but a "check then insert" can race. The
   unique indexes are the real guarantee, and their violations are mapped to the same `409`.
3. **Deactivation is a state transition, not a delete**
   ([ADR 3](docs/adr/0003-deactivation-as-state-transition.md)). `POST /employees/:id/deactivate`
   is explicit, idempotent and keeps the record. Setting status to Inactive in the edit form goes
   through the same confirmation step.
4. **Optimistic locking for edits** ([ADR 4](docs/adr/0004-optimistic-locking.md)). Each update
   must carry the `version` it was based on. If someone else saved first, the UI explains it and
   offers to reload instead of overwriting their change.
5. **Dates are calendar dates.** `dateOfJoining` stays a `YYYY-MM-DD` string end to end and a
   `DATE` column in PostgreSQL, so no timezone can shift it by a day.
6. **The URL holds the list state.** Search, filters, sort and page are query parameters
   (parsed with the shared schema), so links are shareable, the back button works, and after
   saving a form you return to the same filtered view.
7. **Thin layers, explicit wiring.** Controllers only translate HTTP, services hold the business
   rules, and repositories own Prisma. `createApp()` wires them by hand, and tests use the same
   factory with a test database.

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
  the brief does not mention users or permissions. See "what I would do next".
- **Desktop and laptop screens** are the target, as the brief says. The layout still adapts
  reasonably (the table scrolls horizontally and the filters stack) on narrow screens.

---

## Trade-offs and what I would do next

Deliberately **not** built, to keep the scope proportional to the brief: authentication,
department management, bulk import/export, an audit-history UI, and any integration with
HR/payroll systems (excluded by the brief).

With more time, or before production use:

- **AuthN/AuthZ**: SSO/OIDC login and roles (e.g. HR admin can write, others read-only),
  enforced in API middleware.
- **Audit trail**: an `employee_events` table (who changed what, when), written in the same
  transaction as each change.
- **Search at scale**: `pg_trgm` GIN indexes (or full-text search) for `ILIKE '%term%'`, and
  keyset pagination instead of `OFFSET` for very large tables.
- **Operations**: rate limiting, metrics and tracing (the request id is already propagated),
  migrations as a separate deploy step rather than at container start, secrets from a vault.
- **UX**: unsaved-changes prompt on navigation, configurable page size, CSV export.

### Notes on dependencies

- `npm audit` reports **0 vulnerabilities**. One transitive package, `effect` (used by Prisma's
  config loader), is raised to its patched release via `overrides` in the root `package.json`.
  Because Prisma declares an exact version, `npm ls` labels it "invalid"; this is expected.
- `allowScripts` in the root `package.json` approves install scripts only for the packages that
  need them (Prisma, esbuild) on npm versions that enforce script approval; older npm ignores it.
