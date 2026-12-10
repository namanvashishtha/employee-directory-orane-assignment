import type {
  DataResponse,
  Department,
  Employee,
  EmployeeCreateInput,
  EmployeeEvent,
  EmployeeFilterQuery,
  EmployeeListQuery,
  EmployeeUpdateInput,
  PaginatedResponse,
} from '@ed/shared';
import { API_BASE, apiRequest } from '@/lib/api-client';

function toQueryString(params: Partial<Record<string, string | number | undefined>>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

export const employeesApi = {
  /** Offset paging (numbered pages with a total); the UI never sends `cursor`. */
  list: (params: Omit<EmployeeListQuery, 'cursor'>, signal?: AbortSignal) =>
    apiRequest<PaginatedResponse<Employee>>(`/employees${toQueryString(params)}`, { signal }),

  get: async (id: number, signal?: AbortSignal) =>
    (await apiRequest<DataResponse<Employee>>(`/employees/${id}`, { signal })).data,

  events: async (id: number, signal?: AbortSignal) =>
    (await apiRequest<DataResponse<EmployeeEvent[]>>(`/employees/${id}/events`, { signal })).data,

  /**
   * Download link for a CSV of everyone matching these filters, in this order. A plain link
   * (not fetch): the browser streams the file straight to disk, whatever its size.
   */
  exportUrl: ({ search, departmentId, status, sort, order }: EmployeeFilterQuery) =>
    `${API_BASE}/employees/export${toQueryString({ search, departmentId, status, sort, order })}`,

  create: async (input: EmployeeCreateInput) =>
    (await apiRequest<DataResponse<Employee>>('/employees', { method: 'POST', body: input })).data,

  update: async (id: number, input: EmployeeUpdateInput) =>
    (await apiRequest<DataResponse<Employee>>(`/employees/${id}`, { method: 'PUT', body: input }))
      .data,

  deactivate: async (id: number) =>
    (await apiRequest<DataResponse<Employee>>(`/employees/${id}/deactivate`, { method: 'POST' }))
      .data,
};

export const departmentsApi = {
  list: async (signal?: AbortSignal) =>
    (await apiRequest<DataResponse<Department[]>>('/departments', { signal })).data,
};
