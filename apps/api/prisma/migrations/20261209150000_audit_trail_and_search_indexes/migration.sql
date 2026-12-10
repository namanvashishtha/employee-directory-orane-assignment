-- Audit trail (employee_events) and indexes for searching and paging large directories.

-- Trigram matching, so `ILIKE '%term%'` can use an index (a trusted extension since PostgreSQL 13).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "employee_event_type" AS ENUM ('CREATED', 'UPDATED', 'DEACTIVATED', 'REACTIVATED');

-- Replaced by (first_name, last_name, id): the id tie-breaker makes the default sort fully
-- index-ordered, which keyset pagination relies on.
-- DropIndex
DROP INDEX "employees_first_name_last_name_idx";

-- CreateTable
CREATE TABLE "employee_events" (
    "id" SERIAL NOT NULL,
    "employee_record_id" INTEGER NOT NULL,
    "type" "employee_event_type" NOT NULL,
    "actor" VARCHAR(100) NOT NULL,
    "request_id" VARCHAR(128),
    "changes" JSONB NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_events_employee_record_id_occurred_at_id_idx" ON "employee_events"("employee_record_id", "occurred_at", "id");

-- CreateIndex
CREATE INDEX "employees_first_name_last_name_id_idx" ON "employees"("first_name", "last_name", "id");

-- Search: one GIN trigram index per searched column. Each search term is an OR across the
-- four columns, which PostgreSQL answers with a BitmapOr of these indexes. Terms shorter than
-- three characters have no trigrams and still scan.
-- (On a large, busy table, build these with CREATE INDEX CONCURRENTLY in a migration of their
-- own, because CONCURRENTLY cannot run inside a transaction.)
-- CreateIndex
CREATE INDEX "employees_first_name_trgm_idx" ON "employees" USING GIN ("first_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "employees_last_name_trgm_idx" ON "employees" USING GIN ("last_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "employees_email_trgm_idx" ON "employees" USING GIN ("email" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "employees_employee_id_trgm_idx" ON "employees" USING GIN ("employee_id" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "employee_events" ADD CONSTRAINT "employee_events_employee_record_id_fkey" FOREIGN KEY ("employee_record_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written invariants (Prisma's schema language cannot express these).
-- ---------------------------------------------------------------------------

-- Every event names who made the change.
ALTER TABLE "employee_events" ADD CONSTRAINT "employee_events_actor_not_blank_chk" CHECK (btrim("actor") <> '');

-- `changes` is always a JSON object: { field: { from, to } }.
ALTER TABLE "employee_events" ADD CONSTRAINT "employee_events_changes_is_object_chk" CHECK (jsonb_typeof("changes") = 'object');

-- The audit trail is append-only: history cannot be rewritten or erased, whoever the writer
-- is. (TRUNCATE, which the test suite uses to reset its own database, does not fire row
-- triggers; in production the application's role would not be granted TRUNCATE.)
CREATE FUNCTION "employee_events_reject_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'employee_events is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "employee_events_append_only"
BEFORE UPDATE OR DELETE ON "employee_events"
FOR EACH ROW EXECUTE FUNCTION "employee_events_reject_change"();
