import type { Employee } from '@ed/shared';
import { Inbox, SearchX, UserPlus, Users, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { errorMessage } from '@/lib/api-client';
import { useDocumentTitle } from '@/lib/use-document-title';
import { cn } from '@/lib/utils';
import { useDeactivateEmployee, useDepartments, useEmployees } from '../api/queries';
import { DeactivateEmployeeDialog } from '../components/deactivate-employee-dialog';
import { EmployeeFilters } from '../components/employee-filters';
import { EmployeeTable } from '../components/employee-table';
import { Pagination } from '../components/pagination';
import { TableSkeleton } from '../components/table-skeleton';
import { useEmployeeListParams } from '../hooks/use-employee-list-params';

export function EmployeeListPage() {
  useDocumentTitle('Employees');
  const location = useLocation();
  const { params, update, clearFilters, hasFilters } = useEmployeeListParams();
  const employees = useEmployees(params);
  const departments = useDepartments();
  const deactivate = useDeactivateEmployee();
  const [toDeactivate, setToDeactivate] = useState<Employee | null>(null);

  function confirmDeactivation() {
    if (!toDeactivate) return;
    deactivate.mutate(toDeactivate.id, {
      onSuccess: (employee) => {
        toast.success(`${employee.fullName} was deactivated`, {
          description: 'The record is kept and can be reactivated from Edit.',
        });
        setToDeactivate(null);
      },
      onError: (error) =>
        toast.error('Could not deactivate employee', { description: errorMessage(error) }),
    });
  }

  const addButton = (
    <Button asChild>
      <Link to="/employees/new" state={{ listSearch: location.search }}>
        <UserPlus />
        Add employee
      </Link>
    </Button>
  );

  function renderBody() {
    if (employees.isPending) return <TableSkeleton />;

    if (!employees.data) {
      return (
        <ErrorState
          title="Couldn't load employees"
          message={errorMessage(employees.error)}
          onRetry={() => void employees.refetch()}
          retrying={employees.isFetching}
        />
      );
    }

    const { data, meta } = employees.data;
    if (data.length === 0) {
      if (meta.total > 0) {
        return (
          <EmptyState
            icon={Inbox}
            title="This page is empty"
            description={`There are only ${meta.totalPages} page(s) of results.`}
            action={
              <Button variant="outline" onClick={() => update({ page: undefined })}>
                Go to first page
              </Button>
            }
          />
        );
      }
      if (hasFilters) {
        return (
          <EmptyState
            icon={SearchX}
            title="No employees match your filters"
            description="Try a different search term or clear the filters to see everyone."
            action={
              <Button variant="outline" onClick={clearFilters}>
                <X />
                Clear filters
              </Button>
            }
          />
        );
      }
      return (
        <EmptyState
          icon={Users}
          title="No employees yet"
          description="Add your first employee to start building the directory."
          action={addButton}
        />
      );
    }

    return (
      <div className={cn('transition-opacity', employees.isPlaceholderData && 'opacity-60')}>
        <EmployeeTable
          employees={data}
          sort={params.sort}
          order={params.order}
          onSortChange={(sort, order) => update({ sort, order })}
          onDeactivate={setToDeactivate}
        />
      </div>
    );
  }

  const total = employees.data?.meta.total;

  return (
    <>
      <PageHeader
        title="Employees"
        description={
          total === undefined ? (
            'View, search and manage employee records.'
          ) : (
            <span className="inline-flex items-center gap-2">
              {total} {total === 1 ? 'employee' : 'employees'}
              {hasFilters
                ? total === 1
                  ? ' matches your filters'
                  : ' match your filters'
                : ' in the directory'}
              {employees.isFetching && !employees.isPending && (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Spinner className="size-3.5" /> Updating…
                </span>
              )}
            </span>
          )
        }
        actions={addButton}
      />

      <Card className="overflow-hidden">
        <EmployeeFilters
          params={params}
          departments={departments.data ?? []}
          hasFilters={hasFilters}
          onChange={(changes) => update(changes)}
          onClear={clearFilters}
        />
        <div aria-busy={employees.isFetching} aria-live="polite">
          {renderBody()}
        </div>
        {employees.data && (
          <Pagination meta={employees.data.meta} onPageChange={(page) => update({ page })} />
        )}
      </Card>

      <DeactivateEmployeeDialog
        employee={toDeactivate}
        pending={deactivate.isPending}
        onConfirm={confirmDeactivation}
        onCancel={() => setToDeactivate(null)}
      />
    </>
  );
}
