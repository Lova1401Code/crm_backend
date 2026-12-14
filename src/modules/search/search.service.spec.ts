import { Test } from '@nestjs/testing';
import { SearchService } from './search.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';

const admin = { id: 'u-admin-1', role: 'ADMIN' };
const commercial = { id: 'u-comm-1', role: 'COMMERCIAL' };

const date = new Date('2025-01-01T10:00:00.000Z');

describe('SearchService', () => {
  let service: SearchService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    const module = await Test.createTestingModule({
      providers: [SearchService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(SearchService);
  });

  it('returns empty for query shorter than 2 chars', async () => {
    expect(await service.search(admin, 'a')).toHaveLength(0);
    expect(await service.search(admin, '')).toHaveLength(0);
    expect(prisma.customer.findMany).not.toHaveBeenCalled();
  });

  it('maps results from all entity types', async () => {
    prisma.customer.findMany.mockResolvedValue([
      { id: 'c-1', firstname: 'Luc', lastname: 'Martin', company: 'Acme', email: '' },
    ]);
    prisma.lead.findMany.mockResolvedValue([
      { id: 'l-1', firstname: 'Pro', lastname: 'Spect', company: '', source: 'Site web' },
    ]);
    prisma.deal.findMany.mockResolvedValue([
      { id: 'd-1', title: 'Contrat Acme', amount: 5000, stage: 'WON' },
    ]);
    prisma.task.findMany.mockResolvedValue([
      { id: 't-1', title: 'Rappeler', dueDate: date },
    ]);

    const results = await service.search(admin, 'contrat');
    expect(results.map((r) => r.type)).toEqual(['CUSTOMER', 'LEAD', 'DEAL', 'TASK']);
    results.forEach((r) => {
      expect(r).toHaveProperty('url');
      expect(r).toHaveProperty('label');
      expect(r).toHaveProperty('subtitle');
    });
  });

  it('restricts results to own data for a commercial', async () => {
    prisma.customer.findMany.mockResolvedValue([]);
    prisma.lead.findMany.mockResolvedValue([]);
    prisma.deal.findMany.mockResolvedValue([]);
    prisma.task.findMany.mockResolvedValue([]);

    await service.search(commercial, 'test');

    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ ownerId: commercial.id }) }),
    );
  });

  it('limits results per type to 5', async () => {
    prisma.customer.findMany.mockResolvedValue([]);
    prisma.lead.findMany.mockResolvedValue([]);
    prisma.deal.findMany.mockResolvedValue([]);
    prisma.task.findMany.mockResolvedValue([]);

    await service.search(admin, 'test');

    for (const model of [prisma.customer, prisma.lead, prisma.deal, prisma.task]) {
      expect(model.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 5 }));
    }
  });
});
