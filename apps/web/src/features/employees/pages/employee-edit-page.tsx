import type { Employee } from '@ed/shared';
import { RotateCw, TriangleExclamationPoint, UserX } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { PageHeader } from '@/components/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ApiError, errorMessage } from '@/lib/api-client';
import { useDocumentTitle } from '@/lib/use-document-title';
import {
  useDeactivateEmployee,
  useDepartments,
  useEmployee,
  useUpdateEmployee,
} from '../api/queries';
import { DeactivateEmployeeDialog } from '../components/deactivate-employee-dialog';
import { EmployeeHistory } from '../components/employee-history';
import {
  EmployeeForm,
  type EmployeeFormResult,
  type EmployeeFormValues,
} from '../components/employee-form';
import { FormSkeleton } from '../components/form-skeleton';
import { StatusBadge } from '../components/status-badge';
import { useBackToList } from '../hooks/use-back-to-list';
import { handleSaveError } from '../save-errors';
import { BackLink } from './employee-create-page';

export function EmployeeEditPage() {
  const id = Number(useParams().id);
  const validId = Number.isInteger(id) && id > 0;
  const employee = useEmployee(id);
  const departments = useDepartments();
  const { listHref } = useBackToList();
  useDocumentTitle(employee.data ? `Edit ${employee.data.fullName}` : 'Edit employee');

  const notFound =
    !validId || (employee.error instanceof ApiError && employee.error.status === 404);

  let body;
  if (notFound) {
    body = (
      <EmptyState
        icon={UserX}
        title="Employee not found"
        description="This employee does not exist. It may have been mistyped in the address bar."
        action={<BackLink href={listHref} />}
      />
    );
  } else if (employee.isPending || departments.isPending) {
    body = (
      <CardContent className="py-6">
        <FormSkeleton />
      </CardContent>
    );
  } else if (employee.isError || departments.isError) {
    body = (
      <ErrorState
        title="Couldn't load this employee"
        message={errorMessage(employee.error ?? departments.error)}
        onRetry={() => {
          void employee.refetch();
          void departments.refetch();
        }}
      />
    );
  } else {
    return (
      <EditEmployee
        // A new version (after reload or save) remounts the form with fresh values.
        key={employee.data.version}
        employee={employee.data}
        departments={departments.data}
        onReload={() => employee.refetch()}
      />
    );
  }

  return (
    <>
      <PageHeader title="Edit employee" back={<BackLink href={listHref} />} />
      <Card className="max-w-3xl">{body}</Card>
    </>
  );
}

interface EditEmployeeProps {
  employee: Employee;
  departments: NonNullable<ReturnType<typeof useDepartments>['data']>;
  onReload: () => Promise<unknown>;
}

function EditEmployee({ employee, departments, onReload }: EditEmployeeProps) {
  const { listHref, goBack } = useBackToList();
  const update = useUpdateEmployee(employee.id);
  const deactivate = useDeactivateEmployee();
  const [stale, setStale] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [statusConfirm, setStatusConfirm] = useState<((ok: boolean) => void) | null>(null);
  const [deactivateOpen, setDeactivateOpen] = useState(false);

  async function handleSubmit(values: EmployeeFormValues): Promise<EmployeeFormResult> {
    // Setting status to Inactive is a deactivation too, so it gets the same confirmation step.
    if (employee.status === 'ACTIVE' && values.status === 'INACTIVE') {
      const confirmed = await new Promise<boolean>((resolve) => setStatusConfirm(() => resolve));
      if (!confirmed) return;
    }

    const { employeeId: _immutable, ...fields } = values;
    try {
      const saved = await update.mutateAsync({ ...fields, version: employee.version });
      toast.success(`${saved.fullName} was updated`);
      goBack();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'STALE_VERSION') {
        setStale(true);
        return;
      }
      return handleSaveError(error, 'Could not save changes');
    }
  }

  function answerStatusConfirm(ok: boolean) {
    statusConfirm?.(ok);
    setStatusConfirm(null);
  }

  function confirmDeactivation() {
    deactivate.mutate(employee.id, {
      onSuccess: (saved) => {
        toast.success(`${saved.fullName} was deactivated`, {
          description: 'The record is kept and can be reactivated by setting status to Active.',
        });
        setDeactivateOpen(false);
        goBack();
      },
      onError: (error) =>
        toast.error('Could not deactivate employee', { description: errorMessage(error) }),
    });
  }

  return (
    <>
      <PageHeader
        title="Edit employee"
        description={
          <span className="inline-flex items-center gap-2">
            {employee.fullName} · <span className="font-mono text-xs">{employee.employeeId}</span>
            <StatusBadge status={employee.status} />
          </span>
        }
        back={<BackLink href={listHref} />}
      />

      <div className="flex max-w-3xl flex-col gap-6">
        {stale && (
          <Alert tone="warning">
            <TriangleExclamationPoint />
            <div className="flex-1">
              <p className="font-medium">
                Someone else changed this employee while you were editing.
              </p>
              <p className="mt-1">
                Reload to see the latest version. Your unsaved changes on this page will be lost.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                disabled={reloading}
                onClick={async () => {
                  setReloading(true);
                  await onReload();
                  setReloading(false);
                  setStale(false);
                }}
              >
                <RotateCw className={reloading ? 'animate-spin' : undefined} />
                Reload latest version
              </Button>
            </div>
          </Alert>
        )}

        <Card>
          <CardContent className="py-6">
            <EmployeeForm
              mode="edit"
              departments={departments}
              defaultValues={{
                employeeId: employee.employeeId,
                firstName: employee.firstName,
                lastName: employee.lastName,
                email: employee.email,
                departmentId: employee.department.id,
                dateOfJoining: employee.dateOfJoining,
                status: employee.status,
              }}
              onSubmit={handleSubmit}
              onCancel={goBack}
            />
          </CardContent>
        </Card>

        <EmployeeHistory employeeId={employee.id} />

        <Card className="border-red-200">
          <CardHeader className="border-red-100">
            <CardTitle>Deactivate employee</CardTitle>
            <CardDescription>
              {employee.status === 'ACTIVE'
                ? 'Marks the employee as inactive. The record is kept and can be reactivated later.'
                : 'This employee is inactive. To reactivate, set Status to Active above and save.'}
            </CardDescription>
          </CardHeader>
          {employee.status === 'ACTIVE' && (
            <CardContent>
              <Button variant="destructive-outline" onClick={() => setDeactivateOpen(true)}>
                <UserX />
                Deactivate employee
              </Button>
            </CardContent>
          )}
        </Card>
      </div>

      <DeactivateEmployeeDialog
        employee={deactivateOpen ? employee : null}
        pending={deactivate.isPending}
        onConfirm={confirmDeactivation}
        onCancel={() => setDeactivateOpen(false)}
      />

      <ConfirmDialog
        open={statusConfirm !== null}
        onOpenChange={(open) => !open && answerStatusConfirm(false)}
        title="Deactivate employee?"
        description={
          <p>
            You changed the status of{' '}
            <strong className="font-medium text-slate-900">{employee.fullName}</strong> to Inactive.
            Saving will deactivate them; the record is kept and can be reactivated later.
          </p>
        }
        confirmLabel="Save and deactivate"
        onConfirm={() => answerStatusConfirm(true)}
      />
    </>
  );
}
