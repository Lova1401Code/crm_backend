import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RequestUser } from '../../common/guards/jwt-auth.guard';

export interface SearchResult {
  id: string;
  type: 'CUSTOMER' | 'LEAD' | 'DEAL' | 'TASK';
  label: string;
  subtitle: string;
  url: string;
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(user: RequestUser, query: string): Promise<SearchResult[]> {
    if (!query || query.trim().length < 2) return [];
    const q = query.trim();
    const owner = user.role === 'ADMIN' ? {} : { ownerId: user.id };

    const [customers, leads, deals, tasks] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where: {
          ...owner,
          OR: ['firstname', 'lastname', 'company', 'email'].map((field) => ({
            [field]: { contains: q, mode: 'insensitive' as const },
          })),
        },
        take: 5,
      }),
      this.prisma.lead.findMany({
        where: {
          ...owner,
          OR: ['firstname', 'lastname', 'company', 'email'].map((field) => ({
            [field]: { contains: q, mode: 'insensitive' as const },
          })),
        },
        take: 5,
      }),
      this.prisma.deal.findMany({
        where: { ...owner, title: { contains: q, mode: 'insensitive' } },
        take: 5,
      }),
      this.prisma.task.findMany({
        where: { ...owner, title: { contains: q, mode: 'insensitive' } },
        take: 5,
      }),
    ]);

    return [
      ...customers.map((c) => ({
        id: c.id,
        type: 'CUSTOMER' as const,
        label: `${c.firstname} ${c.lastname}`,
        subtitle: c.company || c.email || 'Client',
        url: `/customers/${c.id}`,
      })),
      ...leads.map((l) => ({
        id: l.id,
        type: 'LEAD' as const,
        label: `${l.firstname} ${l.lastname}`,
        subtitle: l.company || l.source || 'Prospect',
        url: `/leads/${l.id}`,
      })),
      ...deals.map((d) => ({
        id: d.id,
        type: 'DEAL' as const,
        label: d.title,
        subtitle: `${d.amount} € • ${d.stage}`,
        url: `/deals`,
      })),
      ...tasks.map((t) => ({
        id: t.id,
        type: 'TASK' as const,
        label: t.title,
        subtitle: t.dueDate.toISOString().slice(0, 10),
        url: `/tasks`,
      })),
    ];
  }
}
