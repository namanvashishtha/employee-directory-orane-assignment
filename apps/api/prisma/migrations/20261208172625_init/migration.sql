-- CreateEnum
CREATE TYPE "employee_status" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "departments" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" SERIAL NOT NULL,
    "employee_id" VARCHAR(20) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "department_id" INTEGER NOT NULL,
    "date_of_joining" DATE NOT NULL,
    "status" "employee_status" NOT NULL DEFAULT 'ACTIVE',
    "deactivated_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "departments_name_key" ON "departments"("name");

-- CreateIndex
CREATE UNIQUE INDEX "employees_employee_id_key" ON "employees"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_email_key" ON "employees"("email");

-- CreateIndex
CREATE INDEX "employees_department_id_idx" ON "employees"("department_id");

-- CreateIndex
CREATE INDEX "employees_status_idx" ON "employees"("status");

-- CreateIndex
CREATE INDEX "employees_first_name_last_name_idx" ON "employees"("first_name", "last_name");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written invariants (Prisma's schema language cannot express CHECKs).
-- The API validates all of this first; these constraints make sure no other
-- writer (scripts, manual SQL, future services) can break the rules either.
-- ---------------------------------------------------------------------------

-- Emails are stored lower-cased, which makes the plain unique index case-insensitive.
ALTER TABLE "employees" ADD CONSTRAINT "employees_email_lowercase_chk" CHECK ("email" = lower("email"));

-- Names are never blank.
ALTER TABLE "employees" ADD CONSTRAINT "employees_names_not_blank_chk" CHECK (btrim("first_name") <> '' AND btrim("last_name") <> '');

-- Optimistic-locking token is always positive.
ALTER TABLE "employees" ADD CONSTRAINT "employees_version_positive_chk" CHECK ("version" > 0);

-- deactivated_at is set exactly when the employee is INACTIVE.
ALTER TABLE "employees" ADD CONSTRAINT "employees_deactivated_at_matches_status_chk" CHECK (("status" = 'INACTIVE') = ("deactivated_at" IS NOT NULL));
