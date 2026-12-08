# ADR 4: Optimistic locking for updates

**Status:** Accepted

## Context

Two people can open the same employee and both save. Without protection the second save
silently overwrites the first ("lost update").

## Decision

- Each employee has an integer `version`, incremented on every write.
- `PUT /employees/:id` requires the `version` the client loaded. The repository runs
  `UPDATE … WHERE id = $1 AND version = $2`. If no row matches, the API returns
  `409 STALE_VERSION`.
- The edit page shows a clear banner ("someone else changed this employee") with a
  "Reload latest version" action instead of overwriting.

## Alternatives considered

- **Last write wins**: simplest, but loses data silently.
- **Pessimistic locks** (`SELECT … FOR UPDATE` held while a form is open): not workable over
  stateless HTTP, and it blocks other users.

## Consequences

- Correct without holding locks; conflicts are rare and cheap to resolve.
- Clients must send `version`. Deactivation also increments it, so an open edit form notices that
  the employee was deactivated in the meantime.
