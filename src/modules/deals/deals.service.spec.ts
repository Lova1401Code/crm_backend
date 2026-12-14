import { Test } from '@nestjs/testing';
import { DealsService } from './deals.service';
import { CustomersService } from '../customers/customers.service';
import { ActivityLoggerService } from '../../common/services/activity-logger.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';
import { NotFoundError, UnauthorizedError } from '../../common/domain/domain-error';

const admin = { id: 'u-admin-1', role: 'ADMIN' };
const commercial = { id: 'u-comm-1', role: 'COMMERCIAL' };

const date = new Date('2025-01-01T10:00:00.000Z');

function makeDeal(overrides: Record<string, unknown> = {}) {
  return {
    id: 'd-1',
    title: 'Contrat Acme',
    customerId: 'c-1',
    amount: 5000,
    stage: 'PROSPECT',
    expectedCloseDate: date,
    notes: '',
    ownerId: 'u-comm-1',
    createdAt: date,
    updatedAt: date,
    ...overrides,
  };
}

describe('DealsService', () => {
  let service: DealsService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let customers: { findOne: jest.Mock };
  let logger: { log: jest.Mock };

  beforeEach(async () => {
    prisma = createPrismaMock();
    customers = { findOne: jest.fn() };
    logger = { log: jest.fn().mockResolvedValue(undefined) };
    const module = await Test.createTestingModule({
      providers: [
        DealsService,
        { provide: PrismaService, useValue: prisma },
        { provide: CustomersService, useValue: customers },
        { provide: ActivityLoggerService, useValue: logger },
      ],
    }).compile();
    service = module.get(DealsService);
  });

  describe('findMany', () => {
    it('serializes expectedCloseDate as YYYY-MM-DD', async () => {
      prisma.deal.findMany.mockResolvedValue([makeDeal()]);
      prisma.deal.count.mockResolvedValue(1);

      const result = await service.findMany(admin, { page: 1, limit: 10 });
      expect(result.items[0].expectedCloseDate).toBe('2025-01-01');
    });
  });

  describe('findOne', () => {
    it('throws NotFoundError for unknown id', async () => {
      prisma.deal.findUnique.mockResolvedValue(null);
      await expect(service.findOne(admin, 'unknown')).rejects.toThrow(NotFoundError);
    });
  });

  describe('create', () => {
    it('creates a deal linked to a customer', async () => {
      customers.findOne.mockResolvedValue({ id: 'c-1' });
      prisma.deal.create.mockResolvedValue(makeDeal());

      const deal = await service.create(admin, {
        title: 'Contrat Acme',
        customerId: 'c-1',
        amount: 5000,
      } as any);

      expect(deal.id).toBe('d-1');
      expect(prisma.deal.create).toHaveBeenCalled();
      expect(logger.log).toHaveBeenCalled();
    });

    it('propagates NotFoundError when customer does not exist', async () => {
      customers.findOne.mockRejectedValue(new NotFoundError('Client introuvable'));
      await expect(service.create(admin, {
        title: 'Deal',
        customerId: 'unknown',
      } as any)).rejects.toThrow(NotFoundError);
    });
  });

  describe('update', () => {
    it('updates the stage and logs the change', async () => {
      prisma.deal.findUnique.mockResolvedValue(makeDeal());
      prisma.deal.update.mockResolvedValue(makeDeal({ stage: 'WON' }));

      const updated = await service.update(admin, 'd-1', { stage: 'WON' } as any);
      expect(updated.stage).toBe('WON');
      expect(logger.log).toHaveBeenCalled();
    });

    it('throws UnauthorizedError when commercial updates another owner', async () => {
      prisma.deal.findUnique.mockResolvedValue(makeDeal({ ownerId: 'u-comm-2' }));
      await expect(service.update(commercial, 'd-1', { stage: 'WON' } as any))
        .rejects.toThrow(UnauthorizedError);
    });
  });

  describe('remove', () => {
    it('deletes a deal', async () => {
      prisma.deal.findUnique.mockResolvedValue(makeDeal());
      prisma.deal.delete.mockResolvedValue(makeDeal());
      await service.remove(admin, 'd-1');
      expect(prisma.deal.delete).toHaveBeenCalledWith({ where: { id: 'd-1' } });
    });
  });
});
