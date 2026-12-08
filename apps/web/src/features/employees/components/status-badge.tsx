import type { EmployeeStatus } from '@ed/shared';
import { Badge } from '@/components/ui/badge';

/** Colour plus text plus a dot, so status never relies on colour alone. */
export function StatusBadge({ status }: { status: EmployeeStatus }) {
  const active = status === 'ACTIVE';
  return (
    <Badge tone={active ? 'success' : 'neutral'}>
      <span
        className={`size-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-slate-400'}`}
        aria-hidden="true"
      />
      {active ? 'Active' : 'Inactive'}
    </Badge>
  );
}
