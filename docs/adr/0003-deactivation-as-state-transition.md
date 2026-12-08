# ADR 3: Deactivation is a state transition, not a delete

**Status:** Accepted

## Context

Deactivation must preserve the record, be visually distinct, and be protected against accidental
use. A `DELETE` endpoint with a soft-delete flag would blur "removed" and "inactive"; a generic
`PATCH { status }` hides an important business action inside a field update.

## Decision

- Model status as `ACTIVE` / `INACTIVE` plus a `deactivated_at` timestamp (a `CHECK` keeps the two
  consistent).
- Expose an explicit action: `POST /api/v1/employees/:id/deactivate`. It is idempotent:
  deactivating an inactive employee returns it unchanged. It uses a conditional
  `UPDATE … WHERE status = 'ACTIVE'`, so concurrent calls cannot overwrite the original timestamp.
- Do not expose `DELETE` at all; the API answers `405` with an `Allow` header.
- In the UI, deactivation (from the list, from the edit page, or by switching the status field to
  Inactive in the form) always goes through a confirmation dialog.

## Consequences

- The intent is visible in the API and in the logs, and future side effects (revoking access,
  notifying payroll, writing an audit event) have an obvious home.
- Reactivation is done through the edit form (status → Active), which clears `deactivated_at`.
