import {
  employeeCreateSchema,
  employeeListQuerySchema,
  employeeUpdateSchema,
  idParamSchema,
  type DataResponse,
  type Employee,
} from '@ed/shared';
import type { RequestHandler } from 'express';
import { parseOrThrow } from '../../lib/validate';
import type { EmployeeService } from './employee.service';

/**
 * HTTP adapter: validate input -> call the service -> shape the response.
 * No business rules live here.
 */
export function createEmployeeController(service: EmployeeService) {
  const list: RequestHandler = async (req, res) => {
    const query = parseOrThrow(employeeListQuerySchema, req.query);
    res.json(await service.list(query));
  };

  const getById: RequestHandler = async (req, res) => {
    const { id } = parseOrThrow(idParamSchema, req.params);
    res.json(envelope(await service.getById(id)));
  };

  const create: RequestHandler = async (req, res) => {
    const input = parseOrThrow(employeeCreateSchema, req.body);
    const employee = await service.create(input);
    res.status(201).location(`${req.baseUrl}/${employee.id}`).json(envelope(employee));
  };

  const update: RequestHandler = async (req, res) => {
    const { id } = parseOrThrow(idParamSchema, req.params);
    const input = parseOrThrow(employeeUpdateSchema, req.body);
    res.json(envelope(await service.update(id, input)));
  };

  const deactivate: RequestHandler = async (req, res) => {
    const { id } = parseOrThrow(idParamSchema, req.params);
    res.json(envelope(await service.deactivate(id)));
  };

  return { list, getById, create, update, deactivate };
}

const envelope = (employee: Employee): DataResponse<Employee> => ({ data: employee });
