import type {
  DataResponse,
  Department,
  Employee,
  EmployeeCreateInput,
  EmployeeListQuery,
  EmployeeUpdateInput,
  PaginatedResponse,
} from '@ed/shared';
import { apiRequest } from '@/lib/api-client';

function toQueryString(params: Partial<EmployeeListQuery>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

export const employeesApi = {
  list: (params: Partial<EmployeeListQuery>, signal?: AbortSignal) =>
    apiRequest<PaginatedResponse<Employee>>(`/employees${toQueryString(params)}`, { signal }),

  get: async (id: number, signal?: AbortSignal) =>
    (await apiRequest<DataResponse<Employee>>(`/employees/${id}`, { signal })).data,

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
