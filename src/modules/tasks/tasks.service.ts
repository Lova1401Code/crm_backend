import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotFoundError } from '../../common/domain/domain-error';
import { enforceOwnership, assertCanAssignOwner, forcedOwnerId } from '../../common/rbac/rbac';
import { CreateTaskDto, UpdateTaskDto } from './dto/task.dto';
import { RequestUser } from '../../common/guards/jwt-auth.guard';
import { serializeTask } from '../../common/utils/serializers';
import { createdAtRange, orderBy, pagination, toDate, toRequiredDate } from '../../common/utils/prisma-query';

const SORTABLE = ['title', 'dueDate', 'priority', 'status', 'createdAt', 'updatedAt'];

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(
    user: RequestUser,
    opts: {
      page?: number;
      limit?: number;
      search?: string;
      filters?: Record<string, unknown>;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
      dateFrom?: string;
      dateTo?: string;
    },
  ) {
    const search = (opts.search || '').trim();
    const where: Prisma.TaskWhereInput = {};

    if (search) {
      where.OR = ['title', 'description'].map((field) => ({
        [field]: { contains: search, mode: 'insensitive' },
      }));
    }
    const ownerFilter = opts.filters?.ownerId as string | undefined;
    if (user.role === 'ADMIN') {
      if (ownerFilter) where.ownerId = ownerFilter;
    } else {
      where.ownerId = user.id;
    }
    if (opts.filters?.status) where.status = opts.filters.status as Prisma.TaskWhereInput['status'];
    if (opts.filters?.priority) where.priority = opts.filters.priority as Prisma.TaskWhereInput['priority'];
    if (opts.filters?.relatedType) where.relatedType = opts.filters.relatedType as Prisma.TaskWhereInput['relatedType'];
    if (opts.filters?.relatedId) where.relatedId = String(opts.filters.relatedId);
    if (opts.filters?.dueDate) {
      const d = toDate(String(opts.filters.dueDate));
      if (d) {
        const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        const end = new Date(start);
        end.setUTCDate(end.getUTCDate() + 1);
        where.dueDate = { gte: start, lt: end };
      }
    }
    const range = createdAtRange(opts.dateFrom, opts.dateTo);
    if (range) where.createdAt = range;

    const { skip, take } = pagination(opts.page, opts.limit);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        orderBy: orderBy(opts.sortBy, opts.sortOrder, SORTABLE, 'createdAt') as Prisma.TaskOrderByWithRelationInput,
        skip,
        take,
      }),
      this.prisma.task.count({ where }),
    ]);

    return { items: items.map(serializeTask), total };
  }

  async findOne(user: RequestUser, id: string) {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundError('Tâche introuvable');
    enforceOwnership(user, task.ownerId);
    return serializeTask(task);
  }

  async create(user: RequestUser, dto: CreateTaskDto) {
    const status = dto.status || 'OPEN';
    const task = await this.prisma.task.create({
      data: {
        title: dto.title,
        description: dto.description || '',
        dueDate: toRequiredDate(dto.dueDate),
        priority: dto.priority || 'MEDIUM',
        status,
        relatedType: dto.relatedType ?? null,
        relatedId: dto.relatedId ?? null,
        ownerId: forcedOwnerId(user, dto.ownerId),
        completedAt: status === 'DONE' ? new Date() : null,
      },
    });
    return serializeTask(task);
  }

  async update(user: RequestUser, id: string, dto: UpdateTaskDto) {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundError('Tâche introuvable');
    enforceOwnership(user, task.ownerId);
    if (dto.ownerId !== undefined) assertCanAssignOwner(user, dto.ownerId);

    const updated = await this.prisma.task.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.dueDate !== undefined && { dueDate: toRequiredDate(dto.dueDate) }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.relatedType !== undefined && { relatedType: dto.relatedType }),
        ...(dto.relatedId !== undefined && { relatedId: dto.relatedId }),
        ...(dto.ownerId !== undefined && { ownerId: dto.ownerId }),
        ...(dto.status !== undefined && {
          completedAt: dto.status === 'DONE' ? task.completedAt ?? new Date() : null,
        }),
      },
    });
    return serializeTask(updated);
  }

  async toggle(user: RequestUser, id: string) {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundError('Tâche introuvable');
    enforceOwnership(user, task.ownerId);
    const isDone = task.status === 'DONE';
    const updated = await this.prisma.task.update({
      where: { id },
      data: {
        status: isDone ? 'OPEN' : 'DONE',
        completedAt: isDone ? null : new Date(),
      },
    });
    return serializeTask(updated);
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundError('Tâche introuvable');
    enforceOwnership(user, task.ownerId);
    await this.prisma.task.delete({ where: { id } });
  }
}
