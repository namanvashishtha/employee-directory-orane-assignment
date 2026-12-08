import { todayIsoDate } from '@ed/shared';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ErrorState } from '@/components/error-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { errorMessage } from '@/lib/api-client';
import { useDocumentTitle } from '@/lib/use-document-title';
import { useCreateEmployee, useDepartments } from '../api/queries';
import { EmployeeForm, type EmployeeFormValues } from '../components/employee-form';
import { FormSkeleton } from '../components/form-skeleton';
import { useBackToList } from '../hooks/use-back-to-list';
import { handleSaveError } from '../save-errors';

export function EmployeeCreatePage() {
  useDocumentTitle('Add employee');
  const { listHref, goBack } = useBackToList();
  const departments = useDepartments();
  const create = useCreateEmployee();

  async function handleSubmit(values: EmployeeFormValues) {
    try {
      const employee = await create.mutateAsync(values);
      toast.success(`${employee.fullName} was added`, {
        description: `Employee ID ${employee.employeeId}`,
      });
      goBack();
    } catch (error) {
      return handleSaveError(error, 'Could not add employee');
    }
  }

  return (
    <>
      <PageHeader
        title="Add employee"
        description="Fields marked * are required."
        back={<BackLink href={listHref} />}
      />
      <Card className="max-w-3xl">
        <CardContent className="py-6">
          {departments.isPending ? (
            <FormSkeleton />
          ) : departments.isError ? (
            <ErrorState
              title="Couldn't load departments"
              message={errorMessage(departments.error)}
              onRetry={() => void departments.refetch()}
            />
          ) : (
            <EmployeeForm
              mode="create"
              departments={departments.data}
              defaultValues={{
                employeeId: '',
                firstName: '',
                lastName: '',
                email: '',
                dateOfJoining: todayIsoDate(),
                status: 'ACTIVE',
              }}
              onSubmit={handleSubmit}
              onCancel={goBack}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}

export function BackLink({ href }: { href: string }) {
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-3 text-slate-600">
      <Link to={href}>
        <ArrowLeft />
        Back to employees
      </Link>
    </Button>
  );
}
