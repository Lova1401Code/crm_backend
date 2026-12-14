import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ownerWhere } from '../../common/utils/prisma-query';
import { RequestUser } from '../../common/guards/jwt-auth.guard';

export interface NotificationItem {
  id: string;
  type: 'OVERDUE_TASK' | 'DUE_TODAY_TASK' | 'INACTIVE_LEAD' | 'STALE_DEAL';
  message: string;
  entityId: string;
  entityType: 'TASK' | 'LEAD' | 'DEAL';
  url: string;
  severity: 'high' | 'medium' | 'low';
}

const DAY = 24 * 60 * 60 * 1000;
const dayOnly = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getNotifications(user: RequestUser): Promise<NotificationItem[]> {
    const owner = ownerWhere(user);
    const today = new Date().toISOString().slice(0, 10);

    const [tasks, leads, deals, activities] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where: { ...owner, status: { not: 'DONE' } },
        select: { id: true, title: true, dueDate: true },
      }),
      this.prisma.lead.findMany({
        where: { ...owner, status: { not: 'CONVERTED' } },
        select: { id: true, firstname: true, lastname: true, createdAt: true },
      }),
      this.prisma.deal.findMany({
        where: { ...owner, stage: { notIn: ['WON', 'LOST'] }, expectedCloseDate: { not: null } },
        select: { id: true, title: true, expectedCloseDate: true },
      }),
      this.prisma.activity.findMany({
        where: { relatedType: 'LEAD' },
        select: { relatedId: true, occurredAt: true },
        orderBy: { occurredAt: 'desc' },
      }),
    ]);

    const notifications: NotificationItem[] = [];

    for (const t of tasks) {
      const due = dayOnly(t.dueDate);
      if (due < today) {
        notifications.push({
          id: `notif-task-overdue-${t.id}`,
          type: 'OVERDUE_TASK',
          message: `Tâche en retard : ${t.title}`,
          entityId: t.id,
          entityType: 'TASK',
          url: '/tasks',
          severity: 'high',
        });
      } else if (due === today) {
        notifications.push({
          id: `notif-task-today-${t.id}`,
          type: 'DUE_TODAY_TASK',
          message: `Tâche à faire aujourd'hui : ${t.title}`,
          entityId: t.id,
          entityType: 'TASK',
          url: '/tasks',
          severity: 'medium',
        });
      }
    }

    const lastActivityByLead = new Map<string, Date>();
    for (const a of activities) {
      if (!lastActivityByLead.has(a.relatedId)) {
        lastActivityByLead.set(a.relatedId, a.occurredAt);
      }
    }

    for (const l of leads) {
      const last = lastActivityByLead.get(l.id);
      if (!last) {
        const ageDays = (Date.now() - l.createdAt.getTime()) / DAY;
        if (ageDays > 7) {
          notifications.push({
            id: `notif-lead-inactive-${l.id}`,
            type: 'INACTIVE_LEAD',
            message: `Prospect sans activité : ${l.firstname} ${l.lastname}`,
            entityId: l.id,
            entityType: 'LEAD',
            url: `/leads/${l.id}`,
            severity: 'medium',
          });
        }
      } else {
        const daysSince = (Date.now() - last.getTime()) / DAY;
        if (daysSince > 14) {
          notifications.push({
            id: `notif-lead-stale-${l.id}`,
            type: 'INACTIVE_LEAD',
            message: `Prospect inactif depuis ${Math.floor(daysSince)}j : ${l.firstname} ${l.lastname}`,
            entityId: l.id,
            entityType: 'LEAD',
            url: `/leads/${l.id}`,
            severity: 'low',
          });
        }
      }
    }

    for (const d of deals) {
      if (!d.expectedCloseDate) continue;
      if (dayOnly(d.expectedCloseDate) < today) {
        notifications.push({
          id: `notif-deal-stale-${d.id}`,
          type: 'STALE_DEAL',
          message: `Affaire en retard : ${d.title}`,
          entityId: d.id,
          entityType: 'DEAL',
          url: '/deals',
          severity: 'high',
        });
      }
    }

    const severityOrder = { high: 0, medium: 1, low: 2 };
    notifications.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

    return notifications;
  }

  async getCount(user: RequestUser): Promise<number> {
    return (await this.getNotifications(user)).length;
  }
}
