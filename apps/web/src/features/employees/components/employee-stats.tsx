import type { LucideIcon } from 'lucide-react';
import { Network, UserCheck, Users, UserX } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useDepartments, useEmployeeCounts } from '../api/queries';

/** Directory-wide totals (not affected by the list filters). Refreshes after every change. */
export function EmployeeStats() {
  const counts = useEmployeeCounts();
  const departments = useDepartments();

  const tiles: Array<{ label: string; value?: number; icon: LucideIcon; tone: string }> = [
    {
      label: 'Total employees',
      value: counts.total,
      icon: Users,
      tone: 'bg-brand-blue-soft text-brand-blue',
    },
    {
      label: 'Active',
      value: counts.active,
      icon: UserCheck,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    { label: 'Inactive', value: counts.inactive, icon: UserX, tone: 'bg-slate-100 text-slate-500' },
    {
      label: 'Departments',
      value: departments.data?.length,
      icon: Network,
      tone: 'bg-violet-50 text-brand-violet',
    },
  ];

  return (
    <dl className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
      {tiles.map(({ label, value, icon: Icon, tone }) => (
        <div
          key={label}
          className="flex items-center gap-4 rounded-xl border border-slate-200/80 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(7,28,66,0.04)]"
        >
          <span
            className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', tone)}
          >
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="flex flex-col-reverse">
            <dt className="text-xs font-medium text-slate-500">{label}</dt>
            <dd className="text-2xl font-bold tracking-tight text-brand-navy tabular-nums">
              {value === undefined ? <Skeleton className="mb-1 h-7 w-10" /> : value}
            </dd>
          </div>
        </div>
      ))}
    </dl>
  );
}
