import type { Department, EmployeeListQuery, EmployeeStatus } from '@ed/shared';
import { Search, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useDebouncedCallback } from '@/lib/use-debounced-callback';

interface EmployeeFiltersProps {
  params: EmployeeListQuery;
  departments: Department[];
  hasFilters: boolean;
  onChange: (changes: { search?: string; departmentId?: number; status?: EmployeeStatus }) => void;
  onClear: () => void;
}

export function EmployeeFilters({
  params,
  departments,
  hasFilters,
  onChange,
  onClear,
}: EmployeeFiltersProps) {
  // The text box updates instantly; the URL (and the API request) follows after a pause in typing.
  const urlSearch = params.search ?? '';
  const [input, setInput] = useState(urlSearch);
  const [syncedSearch, setSyncedSearch] = useState(urlSearch);
  if (urlSearch !== syncedSearch) {
    // The URL changed underneath us (Clear filters, back button): reflect it in the box.
    setSyncedSearch(urlSearch);
    if (urlSearch !== input.trim()) setInput(urlSearch);
  }

  const pushSearch = useDebouncedCallback(
    (value: string) => onChange({ search: value.trim() || undefined }),
    300,
  );

  return (
    <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:flex-row md:items-center">
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Search employees by name, email or employee ID"
          placeholder="Search by name, email or employee ID…"
          className="pl-9"
          value={input}
          maxLength={100}
          onChange={(event) => {
            setInput(event.target.value);
            pushSearch(event.target.value);
          }}
        />
      </div>

      <NativeSelect
        aria-label="Filter by department"
        className="md:w-52"
        value={params.departmentId ?? ''}
        onChange={(event) =>
          onChange({ departmentId: event.target.value ? Number(event.target.value) : undefined })
        }
      >
        <option value="">All departments</option>
        {departments.map((department) => (
          <option key={department.id} value={department.id}>
            {department.name}
          </option>
        ))}
      </NativeSelect>

      <NativeSelect
        aria-label="Filter by status"
        className="md:w-40"
        value={params.status ?? ''}
        onChange={(event) =>
          onChange({ status: (event.target.value || undefined) as EmployeeStatus | undefined })
        }
      >
        <option value="">All statuses</option>
        <option value="ACTIVE">Active</option>
        <option value="INACTIVE">Inactive</option>
      </NativeSelect>

      {hasFilters && (
        <Button
          variant="ghost"
          onClick={() => {
            pushSearch.cancel();
            onClear();
          }}
        >
          <X />
          Clear filters
        </Button>
      )}
    </div>
  );
}
