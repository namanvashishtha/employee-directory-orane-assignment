import { Navigate, type RouteObject } from 'react-router';
import { EmployeeCreatePage } from '@/features/employees/pages/employee-create-page';
import { EmployeeEditPage } from '@/features/employees/pages/employee-edit-page';
import { EmployeeListPage } from '@/features/employees/pages/employee-list-page';
import { NotFoundPage, RouteErrorPage } from '@/pages/fallback-pages';
import { AppLayout } from './app-layout';

/** Route table, shared by the browser router and by tests (memory router). */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <Navigate to="/employees" replace /> },
      { path: 'employees', element: <EmployeeListPage /> },
      { path: 'employees/new', element: <EmployeeCreatePage /> },
      { path: 'employees/:id/edit', element: <EmployeeEditPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
