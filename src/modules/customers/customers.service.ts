import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotFoundError } from '../../common/domain/domain-error';
import { enforceOwnership, assertCanAssignOwner, forcedOwnerId } from '../../common/rbac/rbac';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';
import { RequestUser } from '../../common/guards/jwt-auth.guard';
import { serializeCustomer } from '../../common/utils/serializers';
import { createdAtRange, orderBy, pagination } from '../../common/utils/prisma-query';

const SORTABLE = ['firstname', 'lastname', 'company', 'email', 'city', 'createdAt', 'updatedAt'];

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(
    user: RequestUser,
    opts: {
      page?: number;
      limit?: number;
      search?: string;
      filters?: Record<string, unknown>;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
      dateFrom?: string;
      dateTo?: string;
    },
  ) {
    const search = (opts.search || '').trim();
    const where: Prisma.CustomerWhereInput = {};

    if (search) {
      where.OR = ['firstname', 'lastname', 'email', 'phone', 'company'].map((field) => ({
        [field]: { contains: search, mode: 'insensitive' },
      }));
    }
    const ownerFilter = opts.filters?.ownerId as string | undefined;
    if (user.role === 'ADMIN') {
      if (ownerFilter) where.ownerId = ownerFilter;
    } else {
      where.ownerId = user.id;
    }
    const tag = opts.filters?.tags as string | undefined;
    if (tag) where.tags = { has: tag };
    const range = createdAtRange(opts.dateFrom, opts.dateTo);
    if (range) where.createdAt = range;

    const { skip, take } = pagination(opts.page, opts.limit);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy: orderBy(opts.sortBy, opts.sortOrder, SORTABLE, 'createdAt') as Prisma.CustomerOrderByWithRelationInput,
        skip,
        take,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return { items: items.map(serializeCustomer), total };
  }

  async findOne(user: RequestUser, id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundError('Client introuvable');
    enforceOwnership(user, customer.ownerId);
    return serializeCustomer(customer);
  }

  async create(user: RequestUser, dto: CreateCustomerDto) {
    assertCanAssignOwner(user, dto.ownerId);
    const customer = await this.prisma.customer.create({
      data: {
        firstname: dto.firstname,
        lastname: dto.lastname,
        company: dto.company || '',
        email: dto.email || '',
        phone: dto.phone || '',
        address: dto.address || '',
        city: dto.city || '',
        country: dto.country || 'France',
        tags: dto.tags || [],
        ownerId: forcedOwnerId(user, dto.ownerId),
      },
    });
    return serializeCustomer(customer);
  }

  async update(user: RequestUser, id: string, dto: UpdateCustomerDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundError('Client introuvable');
    enforceOwnership(user, customer.ownerId);
    if (dto.ownerId !== undefined) assertCanAssignOwner(user, dto.ownerId);

    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.firstname !== undefined && { firstname: dto.firstname }),
        ...(dto.lastname !== undefined && { lastname: dto.lastname }),
        ...(dto.company !== undefined && { company: dto.company }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.city !== undefined && { city: dto.city }),
        ...(dto.country !== undefined && { country: dto.country }),
        ...(dto.tags !== undefined && { tags: dto.tags }),
        ...(dto.ownerId !== undefined && { ownerId: dto.ownerId }),
      },
    });
    return serializeCustomer(updated);
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundError('Client introuvable');
    enforceOwnership(user, customer.ownerId);
    await this.prisma.customer.delete({ where: { id } });
  }
}
