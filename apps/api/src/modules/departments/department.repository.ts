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

  async exists(id: number): Promise<boolean> {
    const department = await this.db.department.findUnique({ where: { id }, select: { id: true } });
    return department !== null;
  }
}
