import {
  formatIsoDate,
  type AuditedField,
  type EmployeeEvent,
  type EmployeeEventType,
  type FieldChange,
} from '@ed/shared';
import { RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { useEmployeeEvents } from '../api/queries';

const TITLES: Record<EmployeeEventType, string> = {
  CREATED: 'Added to the directory',
  UPDATED: 'Updated',
  DEACTIVATED: 'Deactivated',
  REACTIVATED: 'Reactivated',
};

const DOT: Record<EmployeeEventType, string> = {
  CREATED: 'bg-brand-blue',
  UPDATED: 'bg-slate-400',
  DEACTIVATED: 'bg-red-500',
  REACTIVATED: 'bg-emerald-500',
};

const FIELD_LABELS: Record<AuditedField, string> = {
  employeeId: 'Employee ID',
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Email',
  department: 'Department',
  dateOfJoining: 'Date of joining',
  status: 'Status',
};

const timestamp = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

function displayValue(field: AuditedField, value: string | null): string {
  if (value === null || value === '') return '(none)';
  if (field === 'status') return value === 'ACTIVE' ? 'Active' : 'Inactive';
  if (field === 'dateOfJoining') return formatIsoDate(value);
  return value;
}

/** The employee's audit trail: who changed what, and when. Newest first. */
export function EmployeeHistory({ employeeId }: { employeeId: number }) {
  const events = useEmployeeEvents(employeeId);

  return (
    <Card aria-labelledby="history-title">
      <CardHeader>
        <CardTitle id="history-title">History</CardTitle>
        <CardDescription>
          Every change to this record: what changed, who made it and when.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {events.isPending ? (
          <div className="space-y-3" aria-label="Loading history">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : events.isError ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
            Couldn't load the history: {errorMessage(events.error)}
            <Button variant="outline" size="sm" onClick={() => void events.refetch()}>
              <RotateCw />
              Try again
            </Button>
          </div>
        ) : (
          <HistoryList events={events.data} />
        )}
      </CardContent>
    </Card>
  );
}

function HistoryList({ events }: { events: EmployeeEvent[] }) {
  if (events.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        No changes recorded yet. This record predates the audit trail.
      </p>
    );
  }
  const startsWithCreation = events.at(-1)?.type === 'CREATED';

  return (
    <>
      <ol className="space-y-5">
        {events.map((event) => (
          <li key={event.id} className="flex gap-3">
            <span
              aria-hidden="true"
              className={cn('mt-1.5 size-2 shrink-0 rounded-full', DOT[event.type])}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-slate-900">
                <span className="font-medium">{TITLES[event.type]}</span>{' '}
                <span className="text-slate-500">by {event.actor}</span>
              </p>
              <p className="text-xs text-slate-500">
                <time dateTime={event.occurredAt}>
                  {timestamp.format(new Date(event.occurredAt))}
                </time>
              </p>
              {event.type !== 'CREATED' && <ChangeList changes={event.changes} />}
            </div>
          </li>
        ))}
      </ol>
      {!startsWithCreation && (
        <p className="mt-5 text-xs text-slate-500">
          Earlier changes were made before the audit trail was enabled.
        </p>
      )}
    </>
  );
}

function ChangeList({ changes }: { changes: EmployeeEvent['changes'] }) {
  const entries = Object.entries(changes) as Array<[AuditedField, FieldChange]>;
  return (
    <ul className="mt-2 space-y-1 text-sm text-slate-700">
      {entries.map(([field, { from, to }]) => (
        <li key={field}>
          <span className="font-medium">{FIELD_LABELS[field]}:</span>{' '}
          <del className="text-slate-500">{displayValue(field, from)}</del>{' '}
          <span aria-hidden="true">→</span>
          <span className="sr-only">changed to</span>{' '}
          <ins className="no-underline">{displayValue(field, to)}</ins>
        </li>
      ))}
    </ul>
  );
}
