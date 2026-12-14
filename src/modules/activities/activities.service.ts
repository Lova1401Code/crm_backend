import { Injectable } from '@nestjs/common';
import { Prisma, RelatedEntityType } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotFoundError } from '../../common/domain/domain-error';
import { enforceOwnership, forcedOwnerId } from '../../common/rbac/rbac';
import { CreateActivityDto } from './dto/activity.dto';
import { RequestUser } from '../../common/guards/jwt-auth.guard';
import { serializeActivity } from '../../common/utils/serializers';
import { pagination } from '../../common/utils/prisma-query';

@Injectable()
export class ActivitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(
    user: RequestUser,
    opts: {
      page?: number;
      limit?: number;
      search?: string;
      filters?: Record<string, unknown>;
    },
  ) {
    const search = (opts.search || '').trim();
    const where: Prisma.ActivityWhereInput = {};

    if (search) {
      where.OR = ['subject', 'description'].map((field) => ({
        [field]: { contains: search, mode: 'insensitive' },
      }));
    }
    const ownerFilter = opts.filters?.ownerId as string | undefined;
    if (user.role === 'ADMIN') {
      if (ownerFilter) where.ownerId = ownerFilter;
    } else {
      where.ownerId = user.id;
    }
    if (opts.filters?.relatedType) {
      where.relatedType = opts.filters.relatedType as Prisma.ActivityWhereInput['relatedType'];
    }
    if (opts.filters?.relatedId) where.relatedId = String(opts.filters.relatedId);

    const { skip, take } = pagination(opts.page, opts.limit);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.activity.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.activity.count({ where }),
    ]);

    return { items: items.map(serializeActivity), total };
  }

  async create(user: RequestUser, dto: CreateActivityDto) {
    await this.assertRelatedExists(dto.relatedType, dto.relatedId);
    const activity = await this.prisma.activity.create({
      data: {
        type: dto.type || 'EVENT',
        subject: dto.subject,
        description: dto.description || '',
        relatedType: dto.relatedType,
        relatedId: dto.relatedId,
        ownerId: forcedOwnerId(user, dto.ownerId),
        occurredAt: new Date(),
      },
    });
    return serializeActivity(activity);
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    const activity = await this.prisma.activity.findUnique({ where: { id } });
    if (!activity) throw new NotFoundError('Activité introuvable');
    enforceOwnership(user, activity.ownerId);
    await this.prisma.activity.delete({ where: { id } });
  }

  private async assertRelatedExists(type: RelatedEntityType, id: string): Promise<void> {
    const exists =
      type === 'CUSTOMER'
        ? await this.prisma.customer.findUnique({ where: { id }, select: { id: true } })
        : type === 'LEAD'
          ? await this.prisma.lead.findUnique({ where: { id }, select: { id: true } })
          : await this.prisma.deal.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new NotFoundError(`Entité liée ${type} ${id} introuvable`);
  }
}
