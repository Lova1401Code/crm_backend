import { Test } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PasswordHasherService } from '../../infrastructure/security/password-hasher.service';
import { TokenService } from '../../infrastructure/security/token.service';
import { createPrismaMock } from '../../common/testing/prisma-mock';
import { UnauthorizedError, ValidationError, NotFoundError } from '../../common/domain/domain-error';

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

describe('AuthService', () => {
  let service: AuthService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let hasher: { compare: jest.Mock; hash: jest.Mock };
  let tokens: { encode: jest.Mock; decode: jest.Mock };

  beforeEach(async () => {
    prisma = createPrismaMock();
    hasher = { compare: jest.fn(), hash: jest.fn() };
    tokens = { encode: jest.fn().mockReturnValue('jwt-token'), decode: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: PasswordHasherService, useValue: hasher },
        { provide: TokenService, useValue: tokens },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  describe('login', () => {
    it('logs in with valid credentials', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());
      hasher.compare.mockReturnValue(true);

      const result = await service.login('admin@crm.com', 'admin123');
      expect(result.token).toBe('jwt-token');
      expect(result.user.email).toBe('admin@crm.com');
      expect(result.user).not.toHaveProperty('password');
    });

    it('throws ValidationError when email or password missing', async () => {
      await expect(service.login('', '')).rejects.toThrow(ValidationError);
    });

    it('throws UnauthorizedError with wrong password', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());
      hasher.compare.mockReturnValue(false);
      await expect(service.login('admin@crm.com', 'wrongpass')).rejects.toThrow(UnauthorizedError);
    });

    it('throws UnauthorizedError with unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.login('unknown@test.com', 'pass')).rejects.toThrow(UnauthorizedError);
    });

    it('throws UnauthorizedError when account is disabled', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser({ status: 'DISABLED' }));
      hasher.compare.mockReturnValue(true);
      await expect(service.login('david@crm.com', 'david123')).rejects.toThrow(UnauthorizedError);
    });
  });

  describe('getProfile', () => {
    it('returns public user by id', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());
      const profile = await service.getProfile('u-admin-1');
      expect(profile.email).toBe('admin@crm.com');
      expect(profile).not.toHaveProperty('password');
    });

    it('throws NotFoundError for unknown id', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.getProfile('unknown')).rejects.toThrow(NotFoundError);
    });
  });
});
