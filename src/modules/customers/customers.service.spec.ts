import { Test } from '@nestjs/testing';
import { CustomersService } from './customers.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';
import { NotFoundError, UnauthorizedError } from '../../common/domain/domain-error';

const admin = { id: 'u-admin-1', role: 'ADMIN' };
const commercial = { id: 'u-comm-1', role: 'COMMERCIAL' };

const date = new Date('2025-01-01T10:00:00.000Z');

function makeCustomer(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c-1',
    firstname: 'Luc',
    lastname: 'Martin',
    company: 'Acme',
    email: 'luc@acme.com',
    phone: '',
    address: '',
    city: 'Paris',
    country: 'France',
    tags: ['VIP'],
    ownerId: 'u-comm-1',
    createdAt: date,
    updatedAt: date,
    ...overrides,
  };
}

describe('CustomersService', () => {
  let service: CustomersService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(async () => {
    prisma = createPrismaMock();
    const module = await Test.createTestingModule({
      providers: [CustomersService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(CustomersService);
  });

  describe('findMany', () => {
    it('serializes dates and returns total', async () => {
      prisma.customer.findMany.mockResolvedValue([makeCustomer()]);
      prisma.customer.count.mockResolvedValue(1);

      const result = await service.findMany(admin, { page: 1, limit: 10 });

      expect(result.total).toBe(1);
      expect(result.items[0].createdAt).toBe(date.toISOString());
    });

    it('forces ownerId for a commercial user', async () => {
      prisma.customer.findMany.mockResolvedValue([]);
      prisma.customer.count.mockResolvedValue(0);

      await service.findMany(commercial, { page: 1, limit: 10, filters: { ownerId: 'u-comm-2' } });

      expect(prisma.customer.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ ownerId: commercial.id }) }),
      );
    });

    it('builds a tags has filter', async () => {
      prisma.customer.findMany.mockResolvedValue([]);
      prisma.customer.count.mockResolvedValue(0);

      await service.findMany(admin, { filters: { tags: 'VIP' } });

      expect(prisma.customer.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tags: { has: 'VIP' } }) }),
      );
    });
  });

  describe('findOne', () => {
    it('returns a customer', async () => {
      prisma.customer.findUnique.mockResolvedValue(makeCustomer());
      const found = await service.findOne(admin, 'c-1');
      expect(found.id).toBe('c-1');
    });

    it('throws NotFoundError for unknown id', async () => {
      prisma.customer.findUnique.mockResolvedValue(null);
      await expect(service.findOne(admin, 'unknown')).rejects.toThrow(NotFoundError);
    });

    it('throws UnauthorizedError when commercial accesses another owner', async () => {
      prisma.customer.findUnique.mockResolvedValue(makeCustomer({ ownerId: 'u-comm-2' }));
      await expect(service.findOne(commercial, 'c-1')).rejects.toThrow(UnauthorizedError);
    });
  });

  describe('create', () => {
    it('creates a customer and forces owner for commercial', async () => {
      prisma.customer.create.mockImplementation(async ({ data }: any) => makeCustomer(data));
      const customer = await service.create(commercial, {
        firstname: 'John',
        lastname: 'Doe',
      } as any);
      expect(customer.ownerId).toBe(commercial.id);
      expect(prisma.customer.create).toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('throws UnauthorizedError when commercial updates another owner', async () => {
      prisma.customer.findUnique.mockResolvedValue(makeCustomer({ ownerId: 'u-comm-2' }));
      await expect(service.update(commercial, 'c-1', { firstname: 'Hacked' } as any))
        .rejects.toThrow(UnauthorizedError);
    });

    it('updates fields', async () => {
      prisma.customer.findUnique.mockResolvedValue(makeCustomer());
      prisma.customer.update.mockResolvedValue(makeCustomer({ firstname: 'Updated' }));
      const updated = await service.update(admin, 'c-1', { firstname: 'Updated' } as any);
      expect(updated.firstname).toBe('Updated');
    });
  });

  describe('remove', () => {
    it('deletes a customer', async () => {
      prisma.customer.findUnique.mockResolvedValue(makeCustomer());
      prisma.customer.delete.mockResolvedValue(makeCustomer());
      await service.remove(admin, 'c-1');
      expect(prisma.customer.delete).toHaveBeenCalledWith({ where: { id: 'c-1' } });
    });

    it('throws NotFoundError for unknown id', async () => {
      prisma.customer.findUnique.mockResolvedValue(null);
      await expect(service.remove(admin, 'unknown')).rejects.toThrow(NotFoundError);
    });
  });
});
