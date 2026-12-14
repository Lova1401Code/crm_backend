import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

const DEAL_STAGE_PROBABILITY: Record<string, number> = {
  PROSPECT: 10, QUALIFIED: 25, PROPOSAL: 50, NEGOTIATION: 75, WON: 100, LOST: 0,
};

const MONTH_LABELS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats() {
    const [customersCount, leadsCount, usersCount, convertedLeadsCount] = await this.prisma.$transaction([
      this.prisma.customer.count(),
      this.prisma.lead.count(),
      this.prisma.user.count(),
      this.prisma.lead.count({ where: { status: 'CONVERTED' } }),
    ]);
    return { customersCount, leadsCount, usersCount, convertedLeadsCount };
  }

  async getEvolution() {
    const [leads, customers] = await this.prisma.$transaction([
      this.prisma.lead.findMany({ select: { createdAt: true, status: true, source: true } }),
      this.prisma.customer.findMany({ select: { createdAt: true } }),
    ]);

    const now = new Date();
    const months: { month: string; label: string; leads: number; customers: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = MONTH_LABELS[d.getUTCMonth()];
      const leadsCount = leads.filter((l) => l.createdAt.toISOString().slice(0, 7) === key).length;
      const customersCount = customers.filter((c) => c.createdAt.toISOString().slice(0, 7) === key).length;
      months.push({ month: key, label, leads: leadsCount, customers: customersCount });
    }

    const statusMap = new Map<string, number>();
    for (const l of leads) {
      statusMap.set(l.status, (statusMap.get(l.status) || 0) + 1);
    }
    const leadsByStatus = Array.from(statusMap.entries()).map(([status, count]) => ({ status, count }));

    const sourceMap = new Map<string, number>();
    for (const l of leads) {
      if (l.source) sourceMap.set(l.source, (sourceMap.get(l.source) || 0) + 1);
    }
    const leadsBySource = Array.from(sourceMap.entries()).map(([source, count]) => ({ source, count }));

    return { evolution: months, leadsByStatus, leadsBySource };
  }

  async getPipeline() {
    const deals = await this.prisma.deal.findMany({ select: { stage: true, amount: true } });
    const openDeals = deals.filter((d) => d.stage !== 'WON' && d.stage !== 'LOST');
    const wonDeals = deals.filter((d) => d.stage === 'WON');

    const wonRevenue = wonDeals.reduce((s, d) => s + d.amount, 0);
    const forecast = openDeals.reduce(
      (s, d) => s + (d.amount * (DEAL_STAGE_PROBABILITY[d.stage] || 0)) / 100,
      0,
    );

    const stageMap = new Map<string, { count: number; amount: number }>();
    for (const d of deals) {
      const cur = stageMap.get(d.stage) || { count: 0, amount: 0 };
      cur.count++;
      cur.amount += d.amount;
      stageMap.set(d.stage, cur);
    }
    const stages = ['PROSPECT', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];
    const dealsByStage = stages.map((stage) => {
      const s = stageMap.get(stage);
      return { stage, count: s?.count || 0, amount: s?.amount || 0 };
    });

    return { wonRevenue, forecast, openDeals: openDeals.length, dealsByStage };
  }
}
