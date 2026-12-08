import { formatIsoDate, type Employee, type EmployeeSortField, type SortOrder } from '@ed/shared';
import { ArrowDown, ArrowUp, ArrowUpDown, Pencil, UserX } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { StatusBadge } from './status-badge';

interface EmployeeTableProps {
  employees: Employee[];
  sort: EmployeeSortField;
  order: SortOrder;
  onSortChange: (sort: EmployeeSortField, order: SortOrder) => void;
  onDeactivate: (employee: Employee) => void;
}

export function EmployeeTable({
  employees,
  sort,
  order,
  onSortChange,
  onDeactivate,
}: EmployeeTableProps) {
  const location = useLocation();
  const sortProps = { sort, order, onSortChange };

  return (
    <Table>
      <TableHeader>
        <tr>
          <SortableHead field="employeeId" label="Employee ID" {...sortProps} />
          <SortableHead field="name" label="Full name" {...sortProps} />
          <SortableHead field="email" label="Email" {...sortProps} />
          <SortableHead field="department" label="Department" {...sortProps} />
          <SortableHead field="dateOfJoining" label="Joined" {...sortProps} />
          <SortableHead field="status" label="Status" {...sortProps} />
          <TableHead className="w-44">
            <span className="sr-only">Actions</span>
          </TableHead>
        </tr>
      </TableHeader>
      <TableBody>
        {employees.map((employee) => {
          const inactive = employee.status === 'INACTIVE';
          return (
            <TableRow key={employee.id} className={cn(inactive && 'text-slate-500')}>
              <TableCell className="font-mono text-xs whitespace-nowrap">
                {employee.employeeId}
              </TableCell>
              <TableCell
                className={cn('font-medium whitespace-nowrap', !inactive && 'text-slate-900')}
              >
                {employee.fullName}
              </TableCell>
              <TableCell className="max-w-64 truncate" title={employee.email}>
                {employee.email}
              </TableCell>
              <TableCell className="whitespace-nowrap">{employee.department.name}</TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">
                {formatIsoDate(employee.dateOfJoining)}
              </TableCell>
              <TableCell>
                <StatusBadge status={employee.status} />
              </TableCell>
              <TableCell>
                <div className="flex gap-1">
                  <Button asChild variant="ghost" size="sm">
                    <Link
                      to={`/employees/${employee.id}/edit`}
                      state={{ listSearch: location.search }}
                      aria-label={`Edit ${employee.fullName}`}
                    >
                      <Pencil />
                      Edit
                    </Link>
                  </Button>
                  {!inactive && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-700 hover:bg-red-50 hover:text-red-800"
                      onClick={() => onDeactivate(employee)}
                      aria-label={`Deactivate ${employee.fullName}`}
                    >
                      <UserX />
                      Deactivate
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

interface SortableHeadProps {
  field: EmployeeSortField;
  label: string;
  sort: EmployeeSortField;
  order: SortOrder;
  onSortChange: (sort: EmployeeSortField, order: SortOrder) => void;
}

function SortableHead({ field, label, sort, order, onSortChange }: SortableHeadProps) {
  const active = sort === field;
  const Icon = !active ? ArrowUpDown : order === 'asc' ? ArrowUp : ArrowDown;
  return (
    <TableHead aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button
        type="button"
        className="inline-flex items-center gap-1 uppercase hover:text-slate-900"
        onClick={() => onSortChange(field, active && order === 'asc' ? 'desc' : 'asc')}
      >
        {label}
        <Icon className={cn('size-3.5', !active && 'opacity-40')} aria-hidden="true" />
      </button>
    </TableHead>
  );
}
