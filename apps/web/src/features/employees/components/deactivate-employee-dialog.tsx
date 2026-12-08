import type { Employee } from '@ed/shared';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

interface DeactivateEmployeeDialogProps {
  employee: Pick<Employee, 'fullName' | 'employeeId'> | null;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DeactivateEmployeeDialog({
  employee,
  pending,
  onConfirm,
  onCancel,
}: DeactivateEmployeeDialogProps) {
  return (
    <ConfirmDialog
      open={employee !== null}
      onOpenChange={(open) => !open && onCancel()}
      title="Deactivate employee?"
      description={
        employee && (
          <>
            <p>
              <strong className="font-medium text-slate-900">{employee.fullName}</strong> (
              {employee.employeeId}) will be marked as inactive.
            </p>
            <p className="mt-2">
              Their record is kept and can be reactivated later by editing the employee.
            </p>
          </>
        )
      }
      confirmLabel="Deactivate"
      pendingLabel="Deactivating…"
      pending={pending}
      onConfirm={onConfirm}
    />
  );
}
