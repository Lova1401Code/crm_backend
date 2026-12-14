import { Test } from '@nestjs/testing';
import { LeadsService } from './leads.service';
import { LeadScoringService } from './lead-scoring.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';
import { NotFoundError, UnauthorizedError, ConflictError } from '../../common/domain/domain-error';

const admin = { id: 'u-admin-1', role: 'ADMIN' };
const commercial = { id: 'u-comm-1', role: 'COMMERCIAL' };

const date = new Date('2025-01-01T10:00:00.000Z');

function makeLead(overrides: Record<string, unknown> = {}) {
  return {
    id: 'l-1',
    firstname: 'Luc',
    lastname: 'Martin',
    company: 'Acme',
    email: 'luc@acme.com',
    phone: '',
    source: 'Site web',
    status: 'NEW',
    tags: [],
    ownerId: 'u-comm-1',
    createdAt: date,
    updatedAt: date,
    ...overrides,
  };
}

describe('LeadsService', () => {
  let service: LeadsService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    const module = await Test.createTestingModule({
      providers: [
        LeadsService,
        LeadScoringService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(LeadsService);
  });

  describe('findOne', () => {
    it('returns a lead with a score', async () => {
      prisma.lead.findUnique.mockResolvedValue(makeLead());
      prisma.activity.count.mockResolvedValue(2);

      const found = await service.findOne(admin, 'l-1');
      expect(found.id).toBe('l-1');
      expect(found.score).toBeGreaterThanOrEqual(0);
      expect(found.score).toBeLessThanOrEqual(100);
    });

    it('throws NotFoundError for unknown id', async () => {
      prisma.lead.findUnique.mockResolvedValue(null);
      await expect(service.findOne(admin, 'unknown')).rejects.toThrow(NotFoundError);
    });

    it('throws UnauthorizedError for another owner', async () => {
      prisma.lead.findUnique.mockResolvedValue(makeLead({ ownerId: 'u-comm-2' }));
      await expect(service.findOne(commercial, 'l-1')).rejects.toThrow(UnauthorizedError);
    });
  });

  describe('create', () => {
    it('creates a lead with tags', async () => {
      prisma.lead.create.mockImplementation(async ({ data }: any) => makeLead(data));
      const lead = await service.create(admin, {
        firstname: 'John',
        lastname: 'Prospect',
        tags: ['Hot'],
      } as any);
      expect(lead.tags).toEqual(['Hot']);
    });
  });

  describe('update', () => {
    it('throws UnauthorizedError when commercial updates another owner', async () => {
      prisma.lead.findUnique.mockResolvedValue(makeLead({ ownerId: 'u-comm-2' }));
      await expect(service.update(commercial, 'l-1', { firstname: 'Hacked' } as any))
        .rejects.toThrow(UnauthorizedError);
    });
  });

  describe('convert', () => {
    it('throws ConflictError when lead is already converted', async () => {
      prisma.lead.findUnique.mockResolvedValue(makeLead({ status: 'CONVERTED' }));
      await expect(service.convert(admin, 'l-1')).rejects.toThrow(ConflictError);
    });

    it('converts a lead into a customer', async () => {
      prisma.lead.findUnique.mockResolvedValue(makeLead());
      prisma.customer.create.mockResolvedValue({
        id: 'c-new',
        firstname: 'Luc',
        lastname: 'Martin',
        company: 'Acme',
        email: 'luc@acme.com',
        phone: '',
        address: '',
        city: '',
        country: 'France',
        tags: [],
        ownerId: 'u-comm-1',
        createdAt: date,
        updatedAt: date,
      });
      prisma.lead.update.mockResolvedValue(makeLead({ status: 'CONVERTED' }));
      prisma.activity.createMany.mockResolvedValue({ count: 2 });

      const result = await service.convert(admin, 'l-1');
      expect(result.customer.id).toBe('c-new');
      expect(prisma.lead.update).toHaveBeenCalledWith({
        where: { id: 'l-1' },
        data: { status: 'CONVERTED' },
      });
    });

    it('throws NotFoundError for unknown lead', async () => {
      prisma.lead.findUnique.mockResolvedValue(null);
      await expect(service.convert(admin, 'unknown')).rejects.toThrow(NotFoundError);
    });
  });
});

describe('LeadScoringService', () => {
  const scoring = new LeadScoringService();
  const base = makeLead() as any;

  it('gives a higher score for a recommandation source', () => {
    const reco = scoring.score({ ...base, source: 'Recommandation' }, 0);
    const social = scoring.score({ ...base, source: 'Réseaux sociaux' }, 0);
    expect(reco).toBeGreaterThan(social);
  });

  it('gives a bonus for the Hot tag', () => {
    const hot = scoring.score({ ...base, tags: ['Hot'] }, 0);
    const normal = scoring.score({ ...base, tags: [] }, 0);
    expect(hot).toBeGreaterThan(normal);
  });

  it('keeps the score between 0 and 100', () => {
    const score = scoring.score({ ...base, source: 'Recommandation', tags: ['Hot', 'Stratégique'] }, 10);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });
});
