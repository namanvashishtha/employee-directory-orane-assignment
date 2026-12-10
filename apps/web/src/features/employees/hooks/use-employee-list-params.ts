import { employeeListQuerySchema, type EmployeeListQuery } from '@ed/shared';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

type ListParamChanges = Partial<Record<keyof EmployeeListQuery, string | number | undefined>>;

/**
 * List state (search, filters, sort, page) lives in the URL: shareable links,
 * working back button, and a refresh keeps the view. The URL is untrusted input,
 * so it is parsed with the same schema the API uses; invalid values fall back to defaults.
 */
export function useEmployeeListParams() {
  const [searchParams, setSearchParams] = useSearchParams();

  const params = useMemo(() => parseListParams(searchParams), [searchParams]);

  const update = useCallback(
    (changes: ListParamChanges, { resetPage = true }: { resetPage?: boolean } = {}) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(changes)) {
            if (value === undefined || value === '') next.delete(key);
            else next.set(key, String(value));
          }
          if (resetPage && !('page' in changes)) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const clearFilters = useCallback(
    () => update({ search: undefined, departmentId: undefined, status: undefined }),
    [update],
  );

  const hasFilters = Boolean(params.search || params.departmentId || params.status);

  return { params, update, clearFilters, hasFilters };
}

function parseListParams(searchParams: URLSearchParams): EmployeeListQuery {
  // The UI pages by number; a `cursor` (keyset paging, for API clients) is ignored.
  const { cursor: _cursor, ...raw } = Object.fromEntries(searchParams);
  const result = employeeListQuerySchema.safeParse(raw);
  if (result.success) return result.data;

  const invalid = new Set(result.error.issues.map((issue) => String(issue.path[0])));
  return employeeListQuerySchema.parse(
    Object.fromEntries(Object.entries(raw).filter(([key]) => !invalid.has(key))),
  );
}
