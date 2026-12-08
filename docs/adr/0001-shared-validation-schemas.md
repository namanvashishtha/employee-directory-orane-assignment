# ADR 1: Shared validation schemas, enforced in three layers

**Status:** Accepted

## Context

The brief requires the backend to perform the authoritative validation and not rely on the
front end, while the UI must show understandable messages. Writing the rules twice (once in the
form, once in the API) tends to drift: the form accepts something the API rejects, or the
messages differ.

## Decision

- Define the rules once as Zod schemas in `packages/shared` (`employeeCreateSchema`,
  `employeeUpdateSchema`, `employeeListQuerySchema`), with human-readable messages.
- The web form uses them through React Hook Form's Zod resolver for instant feedback.
- The API re-validates **every** request body, query string and route parameter with the same
  schemas before any business logic runs. This is the authoritative check.
- PostgreSQL constraints (unique indexes, FK, CHECKs) remain the final guarantee for anything that
  depends on data, or for writers other than this API.
- The OpenAPI request schemas are generated from the same Zod schemas.

## Consequences

- One change updates the form, the API and the docs together; the unit tests cover the rules once.
- The client cannot bypass validation: a request that skips the UI gets the same 400 messages.
- Front end and back end are coupled at build time through the shared package, which is
  acceptable inside one repository and one team.
