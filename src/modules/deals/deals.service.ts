import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityLoggerService } from '../../common/services/activity-logger.service';
import { CustomersService } from '../customers/customers.service';
import { NotFoundError } from '../../common/domain/domain-error';
import { enforceOwnership, assertCanAssignOwner, forcedOwnerId } from '../../common/rbac/rbac';
import { CreateDealDto, UpdateDealDto } from './dto/deal.dto';
import { RequestUser } from '../../common/guards/jwt-auth.guard';
import { serializeDeal } from '../../common/utils/serializers';
import { createdAtRange, orderBy, pagination, toDate } from '../../common/utils/prisma-query';

const SORTABLE = ['title', 'amount', 'stage', 'expectedCloseDate', 'createdAt', 'updatedAt'];

@Injectable()
export class DealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: ActivityLoggerService,
    private readonly customers: CustomersService,
  ) {}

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
    const where: Prisma.DealWhereInput = {};

    if (search) {
      where.title = { contains: search, mode: 'insensitive' };
    }
    const ownerFilter = opts.filters?.ownerId as string | undefined;
    if (user.role === 'ADMIN') {
      if (ownerFilter) where.ownerId = ownerFilter;
    } else {
      where.ownerId = user.id;
    }
    if (opts.filters?.stage) where.stage = opts.filters.stage as Prisma.DealWhereInput['stage'];
    const range = createdAtRange(opts.dateFrom, opts.dateTo);
    if (range) where.createdAt = range;

    const { skip, take } = pagination(opts.page, opts.limit);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.deal.findMany({
        where,
        orderBy: orderBy(opts.sortBy, opts.sortOrder, SORTABLE, 'createdAt') as Prisma.DealOrderByWithRelationInput,
        skip,
        take,
      }),
      this.prisma.deal.count({ where }),
    ]);

    return { items: items.map(serializeDeal), total };
  }

  async findOne(user: RequestUser, id: string) {
    const deal = await this.prisma.deal.findUnique({ where: { id } });
    if (!deal) throw new NotFoundError('Affaire introuvable');
    enforceOwnership(user, deal.ownerId);
    return serializeDeal(deal);
  }

  async create(user: RequestUser, dto: CreateDealDto) {
    const customer = await this.customers.findOne(user, dto.customerId);
    assertCanAssignOwner(user, dto.ownerId);
    const ownerId = forcedOwnerId(user, dto.ownerId);

    const deal = await this.prisma.deal.create({
      data: {
        title: dto.title,
        customerId: customer.id,
        amount: dto.amount ?? 0,
        stage: dto.stage || 'PROSPECT',
        expectedCloseDate: toDate(dto.expectedCloseDate),
        notes: dto.notes || '',
        ownerId,
      },
    });

    await this.logger.log({
      subject: 'Affaire créée',
      relatedType: 'DEAL',
      relatedId: deal.id,
      ownerId,
    });
    return serializeDeal(deal);
  }

  async update(user: RequestUser, id: string, dto: UpdateDealDto) {
    const deal = await this.prisma.deal.findUnique({ where: { id } });
    if (!deal) throw new NotFoundError('Affaire introuvable');
    enforceOwnership(user, deal.ownerId);
    if (dto.ownerId !== undefined) assertCanAssignOwner(user, dto.ownerId);
    if (dto.customerId !== undefined && dto.customerId !== deal.customerId) {
      await this.customers.findOne(user, dto.customerId);
    }

    const prevStage = deal.stage;
    const updated = await this.prisma.deal.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.customerId !== undefined && { customerId: dto.customerId }),
        ...(dto.amount !== undefined && { amount: dto.amount }),
        ...(dto.stage !== undefined && { stage: dto.stage }),
        ...(dto.expectedCloseDate !== undefined && { expectedCloseDate: toDate(dto.expectedCloseDate) }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
        ...(dto.ownerId !== undefined && { ownerId: dto.ownerId }),
      },
    });

    if (dto.stage !== undefined && dto.stage !== prevStage) {
      await this.logger.log({
        subject: `Étape mise à jour : ${prevStage} → ${dto.stage}`,
        relatedType: 'DEAL',
        relatedId: updated.id,
        ownerId: updated.ownerId,
      });
      if (dto.stage === 'WON') {
        await this.logger.log({ subject: 'Affaire gagnée', relatedType: 'DEAL', relatedId: updated.id, ownerId: updated.ownerId });
      } else if (dto.stage === 'LOST') {
        await this.logger.log({ subject: 'Affaire perdue', relatedType: 'DEAL', relatedId: updated.id, ownerId: updated.ownerId });
      }
    }
    return serializeDeal(updated);
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    const deal = await this.prisma.deal.findUnique({ where: { id } });
    if (!deal) throw new NotFoundError('Affaire introuvable');
    enforceOwnership(user, deal.ownerId);
    await this.prisma.deal.delete({ where: { id } });
  }
}
