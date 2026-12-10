import {
  MAX_JOINING_YEARS_AHEAD,
  MIN_JOINING_DATE,
  addYearsIsoDate,
  employeeCreateSchema,
  todayIsoDate,
  type Department,
  type FieldError as ApiFieldError,
} from '@ed/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleExclamationPoint } from 'lucide-react';
import { useForm, type Path } from 'react-hook-form';
import type { z } from 'zod';
import { UnsavedChangesDialog } from '@/components/unsaved-changes-dialog';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { fieldA11y } from '@/components/ui/field-a11y';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { useUnsavedChangesGuard } from '@/lib/use-unsaved-changes-guard';

export type EmployeeFormInput = z.input<typeof employeeCreateSchema>;
export type EmployeeFormValues = z.output<typeof employeeCreateSchema>;
/** Field errors returned by the server (400/409) are shown under the matching inputs. */
export type EmployeeFormResult = { fieldErrors?: ApiFieldError[] } | void;

const FORM_FIELDS = new Set<string>([
  'employeeId',
  'firstName',
  'lastName',
  'email',
  'departmentId',
  'dateOfJoining',
  'status',
]);

interface EmployeeFormProps {
  mode: 'create' | 'edit';
  defaultValues: Partial<EmployeeFormInput>;
  departments: Department[];
  onSubmit: (values: EmployeeFormValues) => Promise<EmployeeFormResult>;
  onCancel: () => void;
}

export function EmployeeForm({
  mode,
  defaultValues,
  departments,
  onSubmit,
  onCancel,
}: EmployeeFormProps) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<EmployeeFormInput, unknown, EmployeeFormValues>({
    // Same schema as the API: identical rules and messages on both sides.
    resolver: zodResolver(employeeCreateSchema),
    defaultValues,
    mode: 'onTouched',
  });

  // While a save is in flight the page navigates away on success, which must not be held.
  const leaveGuard = useUnsavedChangesGuard(isDirty && !isSubmitting);

  const submit = handleSubmit(async (values) => {
    const result = await onSubmit(values);
    let focusFirst = true;
    for (const { field, message } of result?.fieldErrors ?? []) {
      if (FORM_FIELDS.has(field)) {
        setError(
          field as Path<EmployeeFormInput>,
          { type: 'server', message },
          { shouldFocus: focusFirst },
        );
        focusFirst = false;
      } else {
        setError('root.server', { type: 'server', message });
      }
    }
  });

  const isEdit = mode === 'edit';
  const employeeIdHint = isEdit
    ? 'Employee ID cannot be changed after creation.'
    : 'EMP followed by 3–6 digits, e.g. EMP013.';

  return (
    <>
      <form onSubmit={submit} noValidate aria-label={isEdit ? 'Edit employee' : 'Add employee'}>
        {errors.root?.server && (
          <Alert tone="error" className="mb-5">
            <CircleExclamationPoint />
            <span>{errors.root.server.message}</span>
          </Alert>
        )}

        <div className="grid gap-x-5 gap-y-5 md:grid-cols-2">
          <Field
            id="employeeId"
            label="Employee ID"
            required
            hint={employeeIdHint}
            error={errors.employeeId?.message}
          >
            <Input
              {...fieldA11y('employeeId', errors.employeeId?.message, employeeIdHint)}
              {...register('employeeId')}
              readOnly={isEdit}
              autoComplete="off"
              placeholder="EMP013"
              className="font-mono uppercase placeholder:normal-case"
            />
          </Field>

          <Field id="status" label="Status" required error={errors.status?.message}>
            <NativeSelect {...fieldA11y('status', errors.status?.message)} {...register('status')}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </NativeSelect>
          </Field>

          <Field id="firstName" label="First name" required error={errors.firstName?.message}>
            <Input
              {...fieldA11y('firstName', errors.firstName?.message)}
              {...register('firstName')}
              autoComplete="given-name"
            />
          </Field>

          <Field id="lastName" label="Last name" required error={errors.lastName?.message}>
            <Input
              {...fieldA11y('lastName', errors.lastName?.message)}
              {...register('lastName')}
              autoComplete="family-name"
            />
          </Field>

          <Field
            id="email"
            label="Email"
            required
            error={errors.email?.message}
            className="md:col-span-2"
          >
            <Input
              {...fieldA11y('email', errors.email?.message)}
              {...register('email')}
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
            />
          </Field>

          <Field id="departmentId" label="Department" required error={errors.departmentId?.message}>
            <NativeSelect
              {...fieldA11y('departmentId', errors.departmentId?.message)}
              {...register('departmentId', {
                setValueAs: (value: unknown) =>
                  value === '' || value === undefined || value === null ? undefined : Number(value),
              })}
            >
              <option value="">Select a department</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </NativeSelect>
          </Field>

          <Field
            id="dateOfJoining"
            label="Date of joining"
            required
            error={errors.dateOfJoining?.message}
          >
            <Input
              {...fieldA11y('dateOfJoining', errors.dateOfJoining?.message)}
              {...register('dateOfJoining')}
              type="date"
              min={MIN_JOINING_DATE}
              max={addYearsIsoDate(todayIsoDate(), MAX_JOINING_YEARS_AHEAD)}
            />
          </Field>
        </div>

        <div className="mt-8 flex flex-col-reverse gap-2 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting || (isEdit && !isDirty)}>
            {isSubmitting ? (
              <>
                <Spinner />
                Saving…
              </>
            ) : isEdit ? (
              'Save changes'
            ) : (
              'Add employee'
            )}
          </Button>
        </div>
      </form>
      <UnsavedChangesDialog blocker={leaveGuard} />
    </>
  );
}
