import type { DataResponse, Department } from '@ed/shared';
import { Router } from 'express';
import { methodNotAllowed } from '../../middleware/error-handler';
import type { DepartmentRepository } from './department.repository';

/** Departments are reference data managed by migrations/seed, so the API is read-only. */
export function departmentRouter(departments: DepartmentRepository): Router {
  const router = Router();

  router
    .route('/')
    .get(async (_req, res) => {
      const body: DataResponse<Department[]> = { data: await departments.findAll() };
      res.json(body);
    })
    .all(methodNotAllowed('GET'));

  return router;
}
