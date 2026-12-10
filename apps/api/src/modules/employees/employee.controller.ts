import {
  employeeCreateSchema,
  employeeExportQuerySchema,
  employeeListQuerySchema,
  employeeUpdateSchema,
  idParamSchema,
  todayIsoDate,
  type DataResponse,
  type Employee,
} from '@ed/shared';
import type { RequestHandler } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { requestContext } from '../../lib/request-context';
import { parseOrThrow } from '../../lib/validate';
import { CSV_BOM, csvHeader, toCsvRow } from './employee-csv';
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

  const listEvents: RequestHandler = async (req, res) => {
    const { id } = parseOrThrow(idParamSchema, req.params);
    res.json({ data: await service.listEvents(id) });
  };

  const create: RequestHandler = async (req, res) => {
    const input = parseOrThrow(employeeCreateSchema, req.body);
    const employee = await service.create(input, requestContext(req));
    res.status(201).location(`${req.baseUrl}/${employee.id}`).json(envelope(employee));
  };

  const update: RequestHandler = async (req, res) => {
    const { id } = parseOrThrow(idParamSchema, req.params);
    const input = parseOrThrow(employeeUpdateSchema, req.body);
    res.json(envelope(await service.update(id, input, requestContext(req))));
  };

  const deactivate: RequestHandler = async (req, res) => {
    const { id } = parseOrThrow(idParamSchema, req.params);
    res.json(envelope(await service.deactivate(id, requestContext(req))));
  };

  /**
   * Streams a CSV of every employee matching the list's filters, in the list's order.
   * Rows are read in keyset batches and written as they arrive, with backpressure, so
   * memory stays flat whatever the size. If the client goes away, reading stops.
   */
  const exportCsv: RequestHandler = async (req, res) => {
    const query = parseOrThrow(employeeExportQuerySchema, req.query);
    const batches = service.exportBatches(query);
    // Read the first batch before committing to 200, so a failure here is still a proper
    // error response rather than a truncated file.
    const first = await batches.next();

    res
      .status(200)
      .attachment(`employees-${todayIsoDate()}.csv`)
      .type('text/csv; charset=utf-8')
      .setHeader('Cache-Control', 'no-store');

    async function* csv() {
      try {
        yield CSV_BOM + csvHeader();
        for (let next = first; !next.done; next = await batches.next()) {
          yield next.value.map(toCsvRow).join('');
        }
      } finally {
        await batches.return(undefined); // stop reading if the download ends early
      }
    }

    try {
      await pipeline(Readable.from(csv()), res);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ERR_STREAM_PREMATURE_CLOSE') {
        req.log.info('CSV export cancelled by the client');
        return;
      }
      throw error; // the response has started: the error handler logs it and drops the connection
    }
  };

  return { list, getById, listEvents, create, update, deactivate, exportCsv };
}

const envelope = (employee: Employee): DataResponse<Employee> => ({ data: employee });
