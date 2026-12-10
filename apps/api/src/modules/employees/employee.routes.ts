import { Router } from 'express';
import { methodNotAllowed } from '../../middleware/error-handler';
import type { createEmployeeController } from './employee.controller';

/**
 * /api/v1/employees
 *
 * There is deliberately no DELETE: employees are deactivated, never removed.
 * Unsupported methods get 405 with an `Allow` header.
 */
export function employeeRouter(controller: ReturnType<typeof createEmployeeController>): Router {
  const router = Router();

  router
    .route('/')
    .get(controller.list)
    .post(controller.create)
    .all(methodNotAllowed('GET', 'POST'));

  // Before '/:id', which would otherwise read "export" as an id.
  router.route('/export').get(controller.exportCsv).all(methodNotAllowed('GET'));

  router
    .route('/:id')
    .get(controller.getById)
    .put(controller.update)
    .all(methodNotAllowed('GET', 'PUT'));

  router.route('/:id/deactivate').post(controller.deactivate).all(methodNotAllowed('POST'));

  router.route('/:id/events').get(controller.listEvents).all(methodNotAllowed('GET'));

  return router;
}
