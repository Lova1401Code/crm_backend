import { Test } from '@nestjs/testing';
import { TasksService } from './tasks.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';
import { NotFoundError, UnauthorizedError } from '../../common/domain/domain-error';

const admin = { id: 'u-admin-1', role: 'ADMIN' };
const commercial = { id: 'u-comm-1', role: 'COMMERCIAL' };

const date = new Date('2025-01-01T10:00:00.000Z');

function makeTask(overrides: Record<string, unknown> = {}) {
  return {
    id: 't-1',
    title: 'Test Task',
    description: 'Do something',
    dueDate: date,
    priority: 'HIGH',
    status: 'OPEN',
    relatedType: null,
    relatedId: null,
    ownerId: 'u-comm-1',
    completedAt: null,
    createdAt: date,
    updatedAt: date,
    ...overrides,
  };
}

describe('TasksService', () => {
  let service: TasksService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    const module = await Test.createTestingModule({
      providers: [TasksService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(TasksService);
  });

  describe('findMany', () => {
    it('serializes dueDate as YYYY-MM-DD', async () => {
      prisma.task.findMany.mockResolvedValue([makeTask()]);
      prisma.task.count.mockResolvedValue(1);

      const result = await service.findMany(admin, { page: 1, limit: 10 });
      expect(result.items[0].dueDate).toBe('2025-01-01');
    });
  });

  describe('findOne', () => {
    it('throws NotFoundError for unknown id', async () => {
      prisma.task.findUnique.mockResolvedValue(null);
      await expect(service.findOne(admin, 'unknown')).rejects.toThrow(NotFoundError);
    });

    it('throws UnauthorizedError for another owner', async () => {
      prisma.task.findUnique.mockResolvedValue(makeTask({ ownerId: 'u-comm-2' }));
      await expect(service.findOne(commercial, 't-1')).rejects.toThrow(UnauthorizedError);
    });
  });

  describe('create', () => {
    it('creates an OPEN task with completedAt null', async () => {
      prisma.task.create.mockImplementation(async ({ data }: any) => makeTask(data));
      const task = await service.create(commercial, {
        title: 'Test Task',
        dueDate: '2025-12-31',
        priority: 'HIGH',
      } as any);
      expect(task.completedAt).toBeNull();
      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'OPEN' }) }),
      );
    });
  });

  describe('toggle', () => {
    it('toggles OPEN to DONE', async () => {
      prisma.task.findUnique.mockResolvedValue(makeTask());
      prisma.task.update.mockImplementation(async ({ data }: any) => makeTask(data));
      const toggled = await service.toggle(admin, 't-1');
      expect(toggled.status).toBe('DONE');
      expect(toggled.completedAt).not.toBeNull();
    });

    it('toggles DONE back to OPEN', async () => {
      prisma.task.findUnique.mockResolvedValue(makeTask({ status: 'DONE', completedAt: date }));
      prisma.task.update.mockImplementation(async ({ data }: any) => makeTask(data));
      const toggled = await service.toggle(admin, 't-1');
      expect(toggled.status).toBe('OPEN');
      expect(toggled.completedAt).toBeNull();
    });

    it('throws UnauthorizedError when commercial toggles another owner', async () => {
      prisma.task.findUnique.mockResolvedValue(makeTask({ ownerId: 'u-comm-2' }));
      await expect(service.toggle(commercial, 't-1')).rejects.toThrow(UnauthorizedError);
    });
  });

  describe('update', () => {
    it('updates task fields', async () => {
      prisma.task.findUnique.mockResolvedValue(makeTask());
      prisma.task.update.mockResolvedValue(makeTask({ title: 'Updated' }));
      const updated = await service.update(admin, 't-1', { title: 'Updated' } as any);
      expect(updated.title).toBe('Updated');
    });
  });

  describe('remove', () => {
    it('deletes a task', async () => {
      prisma.task.findUnique.mockResolvedValue(makeTask());
      prisma.task.delete.mockResolvedValue(makeTask());
      await service.remove(admin, 't-1');
      expect(prisma.task.delete).toHaveBeenCalledWith({ where: { id: 't-1' } });
    });
  });
});
