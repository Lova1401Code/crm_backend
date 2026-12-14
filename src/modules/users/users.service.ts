import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PasswordHasherService } from '../../infrastructure/security/password-hasher.service';
import { PublicUser } from '../auth/auth.service';
import {
  ConflictError, NotFoundError, ValidationError,
} from '../../common/domain/domain-error';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';
import { serializeUser } from '../../common/utils/serializers';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasherService,
  ) {}

  async findMany(opts: { page?: number; limit?: number; search?: string }) {
    const page = Math.max(1, opts.page || 1);
    const limit = Math.max(1, opts.limit || 10);
    const search = (opts.search || '').trim();
    const where: Prisma.UserWhereInput = search
      ? {
          OR: ['firstname', 'lastname', 'email', 'phone'].map((field) => ({
            [field]: { contains: search, mode: 'insensitive' },
          })),
        }
      : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items: items.map(serializeUser), total };
  }

  async findOne(id: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundError('Utilisateur introuvable');
    return serializeUser(user);
  }

  async create(dto: CreateUserDto): Promise<PublicUser> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictError('Email déjà utilisé');

    const user = await this.prisma.user.create({
      data: {
        firstname: dto.firstname,
        lastname: dto.lastname,
        email: dto.email,
        phone: dto.phone || '',
        role: dto.role || 'COMMERCIAL',
        status: 'ACTIVE',
        password: this.hasher.hash(dto.password),
      },
    });
    return serializeUser(user);
  }

  async update(id: string, dto: UpdateUserDto): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundError('Utilisateur introuvable');

    if (dto.email && dto.email !== user.email) {
      const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (existing) throw new ConflictError('Email déjà utilisé');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.firstname !== undefined && { firstname: dto.firstname }),
        ...(dto.lastname !== undefined && { lastname: dto.lastname }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.role !== undefined && { role: dto.role }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.password !== undefined && { password: this.hasher.hash(dto.password) }),
      },
    });
    return serializeUser(updated);
  }

  async remove(id: string, actorId: string): Promise<void> {
    if (id === actorId) throw new ValidationError('Impossible de se supprimer soi-même');
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundError('Utilisateur introuvable');
    await this.prisma.user.delete({ where: { id } });
  }
}
