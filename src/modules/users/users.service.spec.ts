import { Test } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PasswordHasherService } from '../../infrastructure/security/password-hasher.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';
import { ConflictError, NotFoundError, ValidationError } from '../../common/domain/domain-error';

const date = new Date('2025-01-01T10:00:00.000Z');

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'u-admin-1',
    firstname: 'Alice',
    lastname: 'Admin',
    email: 'admin@crm.com',
    phone: '',
    role: 'ADMIN',
    status: 'ACTIVE',
    password: 'hashed',
    createdAt: date,
    updatedAt: date,
    ...overrides,
  };
}

describe('UsersService', () => {
  let service: UsersService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let hasher: { hash: jest.Mock; compare: jest.Mock };

  beforeEach(async () => {
    prisma = createPrismaMock();
    hasher = { hash: jest.fn().mockReturnValue('hashed-new'), compare: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: PasswordHasherService, useValue: hasher },
      ],
    }).compile();
    service = module.get(UsersService);
  });

  describe('findMany', () => {
    it('returns users without passwords', async () => {
      prisma.user.findMany.mockResolvedValue([makeUser()]);
      prisma.user.count.mockResolvedValue(1);

      const result = await service.findMany({ page: 1, limit: 10 });
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).not.toHaveProperty('password');
    });
  });

  describe('findOne', () => {
    it('returns user by id', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());
      const user = await service.findOne('u-admin-1');
      expect(user.email).toBe('admin@crm.com');
    });

    it('throws NotFoundError for unknown id', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.findOne('unknown')).rejects.toThrow(NotFoundError);
    });
  });

  describe('create', () => {
    it('creates a new user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue(makeUser({ id: 'u-new', email: 'new@test.com' }));

      const user = await service.create({
        firstname: 'New',
        lastname: 'User',
        email: 'new@test.com',
        password: 'pass123',
      } as any);

      expect(user.id).toBe('u-new');
      expect(hasher.hash).toHaveBeenCalledWith('pass123');
    });

    it('throws ConflictError when email already exists', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());
      await expect(service.create({
        firstname: 'Dup',
        lastname: 'User',
        email: 'admin@crm.com',
        password: 'pass',
      } as any)).rejects.toThrow(ConflictError);
    });
  });

  describe('update', () => {
    it('hashes password on update', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());
      prisma.user.update.mockResolvedValue(makeUser());

      const updated = await service.update('u-admin-1', { password: 'newpass' } as any);
      expect(hasher.hash).toHaveBeenCalledWith('newpass');
      expect(updated).not.toHaveProperty('password');
    });

    it('throws ConflictError when updating to existing email', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(makeUser({ id: 'u-comm-1', email: 'comm@crm.com' }))
        .mockResolvedValueOnce(makeUser({ id: 'u-admin-1', email: 'admin@crm.com' }));
      await expect(service.update('u-comm-1', { email: 'admin@crm.com' } as any))
        .rejects.toThrow(ConflictError);
    });
  });

  describe('remove', () => {
    it('throws ValidationError when trying to delete self', async () => {
      await expect(service.remove('u-admin-1', 'u-admin-1')).rejects.toThrow(ValidationError);
    });

    it('deletes a user', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser({ id: 'u-comm-3' }));
      prisma.user.delete.mockResolvedValue(makeUser({ id: 'u-comm-3' }));
      await service.remove('u-comm-3', 'u-admin-1');
      expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u-comm-3' } });
    });

    it('throws NotFoundError for unknown id', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.remove('unknown', 'u-admin-1')).rejects.toThrow(NotFoundError);
    });
  });
});
