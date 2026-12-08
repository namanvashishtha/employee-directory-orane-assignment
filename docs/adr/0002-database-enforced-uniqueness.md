# ADR 2: Uniqueness is enforced by the database

**Status:** Accepted

## Context

Employee ID and email must be unique. The obvious implementation, "SELECT to check, then
INSERT", is a time-of-check/time-of-use race: two concurrent requests can both see the value as
free and both insert it.

## Decision

- Unique indexes on `employees.employee_id` and `employees.email` are the guarantee.
- Emails are normalised to lower case before saving, and a `CHECK (email = lower(email))`
  constraint makes the plain unique index effectively case-insensitive.
- The service still runs a pre-check, but only for user experience: it can report _both_ a
  duplicate ID and a duplicate email in a single response.
- When a race slips past the pre-check, PostgreSQL raises a unique violation (Prisma `P2002`),
  which the error handler maps to the same `409 DUPLICATE_VALUE` with the correct field. It reads
  the constraint name, so it works with the `pg` driver adapter and older Prisma engines alike.

## Consequences

- Correct under any concurrency. The integration test fires five identical creates in parallel
  and asserts exactly one `201` and four `409`s.
- The mapping from constraint names to fields must be kept in sync if constraints are renamed
  (covered by tests that trigger real violations).
