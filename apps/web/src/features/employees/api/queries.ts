import type {
  Employee,
  EmployeeCreateInput,
  EmployeeListQuery,
  EmployeeUpdateInput,
} from '@ed/shared';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { departmentsApi, employeesApi } from './employees-api';

/** Hierarchical query keys: invalidating `lists()` refreshes every filtered list at once. */
export const employeeKeys = {
  all: ['employees'] as const,
  lists: () => [...employeeKeys.all, 'list'] as const,
  list: (params: EmployeeListQuery) => [...employeeKeys.lists(), params] as const,
  detail: (id: number) => [...employeeKeys.all, 'detail', id] as const,
};

export const departmentKeys = { all: ['departments'] as const };

export function useEmployees(params: EmployeeListQuery) {
  return useQuery({
    queryKey: employeeKeys.list(params),
    queryFn: ({ signal }) => employeesApi.list(params, signal),
    // Keep showing the previous page while the next one loads (no flicker when filtering).
    placeholderData: keepPreviousData,
  });
}

export function useEmployee(id: number) {
  return useQuery({
    queryKey: employeeKeys.detail(id),
    queryFn: ({ signal }) => employeesApi.get(id, signal),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function useDepartments() {
  return useQuery({
    queryKey: departmentKeys.all,
    queryFn: ({ signal }) => departmentsApi.list(signal),
    staleTime: 5 * 60_000, // reference data, rarely changes
  });
}

/**
 * After any write: cache the fresh employee and refetch lists. Returning the
 * invalidation promise keeps the mutation pending until lists are fresh, so the
 * list the user lands on already shows the change.
 */
function syncAfterWrite(queryClient: QueryClient, employee: Employee) {
  queryClient.setQueryData(employeeKeys.detail(employee.id), employee);
  return queryClient.invalidateQueries({ queryKey: employeeKeys.lists() });
}

export function useCreateEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EmployeeCreateInput) => employeesApi.create(input),
    onSuccess: (employee) => syncAfterWrite(queryClient, employee),
  });
}

export function useUpdateEmployee(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EmployeeUpdateInput) => employeesApi.update(id, input),
    onSuccess: (employee) => syncAfterWrite(queryClient, employee),
  });
}

export function useDeactivateEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => employeesApi.deactivate(id),
    onSuccess: (employee) => syncAfterWrite(queryClient, employee),
  });
}
