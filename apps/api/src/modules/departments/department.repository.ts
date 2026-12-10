import type { Department } from '@ed/shared';
import type { PrismaClient } from '../../db/prisma';

export class DepartmentRepository {
  constructor(private readonly db: PrismaClient) {}

  findAll(): Promise<Department[]> {
    return this.db.department.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  findById(id: number): Promise<Department | null> {
    return this.db.department.findUnique({ where: { id }, select: { id: true, name: true } });
  }
}
