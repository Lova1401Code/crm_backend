import { Test } from '@nestjs/testing';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';

const admin = { id: 'u-admin-1', role: 'ADMIN' };
const commercial = { id: 'u-comm-1', role: 'COMMERCIAL' };

const DAY = 24 * 60 * 60 * 1000;

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    prisma.task.findMany.mockResolvedValue([
      { id: 't-overdue', title: 'En retard', dueDate: new Date(Date.now() - 2 * DAY) },
      { id: 't-today', title: "Aujourd'hui", dueDate: new Date() },
    ]);
    prisma.lead.findMany.mockResolvedValue([
      { id: 'l-1', firstname: 'Luc', lastname: 'Martin', createdAt: new Date(Date.now() - 10 * DAY) },
    ]);
    prisma.deal.findMany.mockResolvedValue([
      { id: 'd-1', title: 'Affaire', expectedCloseDate: new Date(Date.now() - 2 * DAY) },
    ]);
    prisma.activity.findMany.mockResolvedValue([]);

    const module = await Test.createTestingModule({
      providers: [NotificationsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(NotificationsService);
  });

  it('returns an array with required fields', async () => {
    const notifications = await service.getNotifications(admin);
    expect(Array.isArray(notifications)).toBe(true);
    notifications.forEach((n) => {
      expect(n).toHaveProperty('id');
      expect(n).toHaveProperty('type');
      expect(n).toHaveProperty('message');
      expect(n).toHaveProperty('entityId');
      expect(n).toHaveProperty('entityType');
      expect(n).toHaveProperty('url');
      expect(n).toHaveProperty('severity');
    });
  });

  it('detects overdue and due-today tasks', async () => {
    const notifications = await service.getNotifications(admin);
    const taskNotifs = notifications.filter(
      (n) => n.type === 'OVERDUE_TASK' || n.type === 'DUE_TODAY_TASK',
    );
    expect(taskNotifs.length).toBeGreaterThanOrEqual(2);
  });

  it('detects inactive leads and stale deals', async () => {
    const notifications = await service.getNotifications(admin);
    expect(notifications.some((n) => n.type === 'INACTIVE_LEAD')).toBe(true);
    expect(notifications.some((n) => n.type === 'STALE_DEAL')).toBe(true);
  });

  it('sorts by severity (high first)', async () => {
    const notifications = await service.getNotifications(admin);
    const order: Record<string, number> = { high: 0, medium: 1, low: 2 };
    for (let i = 1; i < notifications.length; i++) {
      expect(order[notifications[i].severity]).toBeGreaterThanOrEqual(order[notifications[i - 1].severity]);
    }
  });

  it('count matches notifications length', async () => {
    const notifications = await service.getNotifications(admin);
    expect(await service.getCount(admin)).toBe(notifications.length);
  });

  it('restricts to own data for a commercial', async () => {
    await service.getNotifications(commercial);
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ ownerId: commercial.id }) }),
    );
  });
});
