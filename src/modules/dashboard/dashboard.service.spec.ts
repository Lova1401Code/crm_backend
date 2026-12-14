import { Test } from '@nestjs/testing';
import { DashboardService } from './dashboard.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';

const date = new Date();

describe('DashboardService', () => {
  let service: DashboardService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    const module = await Test.createTestingModule({
      providers: [DashboardService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(DashboardService);
  });

  describe('getStats', () => {
    it('returns counts for all entities', async () => {
      prisma.customer.count.mockResolvedValue(18);
      prisma.user.count.mockResolvedValue(4);
      prisma.lead.count.mockResolvedValueOnce(22).mockResolvedValueOnce(5);

      const stats = await service.getStats();
      expect(stats.customersCount).toBe(18);
      expect(stats.leadsCount).toBe(22);
      expect(stats.usersCount).toBe(4);
      expect(stats.convertedLeadsCount).toBe(5);
    });
  });

  describe('getEvolution', () => {
    beforeEach(() => {
      prisma.lead.findMany.mockResolvedValue([
        { createdAt: date, status: 'NEW', source: 'Site web' },
        { createdAt: date, status: 'CONVERTED', source: 'Recommandation' },
      ]);
      prisma.customer.findMany.mockResolvedValue([{ createdAt: date }]);
    });

    it('returns 12 months of data', async () => {
      const evo = await service.getEvolution();
      expect(evo.evolution).toHaveLength(12);
      evo.evolution.forEach((m) => {
        expect(m).toHaveProperty('month');
        expect(m).toHaveProperty('label');
        expect(m).toHaveProperty('leads');
        expect(m).toHaveProperty('customers');
      });
    });

    it('returns leads grouped by status and source', async () => {
      const evo = await service.getEvolution();
      expect(evo.leadsByStatus.length).toBeGreaterThan(0);
      expect(evo.leadsBySource.length).toBeGreaterThan(0);
    });
  });

  describe('getPipeline', () => {
    beforeEach(() => {
      prisma.deal.findMany.mockResolvedValue([
        { stage: 'PROSPECT', amount: 5000 },
        { stage: 'WON', amount: 10000 },
        { stage: 'LOST', amount: 2000 },
      ]);
    });

    it('returns pipeline stats with 6 stages', async () => {
      const pipe = await service.getPipeline();
      expect(pipe).toHaveProperty('wonRevenue', 10000);
      expect(pipe).toHaveProperty('forecast');
      expect(pipe).toHaveProperty('openDeals');
      expect(pipe.dealsByStage).toHaveLength(6);
      expect(pipe.dealsByStage.map((d) => d.stage)).toEqual([
        'PROSPECT', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST',
      ]);
    });

    it('calculates a non-negative forecast', async () => {
      const pipe = await service.getPipeline();
      expect(pipe.forecast).toBeGreaterThanOrEqual(0);
    });
  });
});
