import { Injectable } from '@nestjs/common';
import { Lead, Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { LeadScoringService } from './lead-scoring.service';
import { ConflictError, NotFoundError } from '../../common/domain/domain-error';
import { enforceOwnership, assertCanAssignOwner, forcedOwnerId } from '../../common/rbac/rbac';
import { CreateLeadDto, UpdateLeadDto } from './dto/lead.dto';
import { RequestUser } from '../../common/guards/jwt-auth.guard';
import { serializeCustomer, serializeLead } from '../../common/utils/serializers';
import { createdAtRange } from '../../common/utils/prisma-query';

const SORTABLE = ['firstname', 'lastname', 'company', 'email', 'source', 'status', 'createdAt', 'updatedAt'];

function compareValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoring: LeadScoringService,
  ) {}

  private async activitiesCountByLead(ids: string[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const grouped = await this.prisma.activity.groupBy({
      by: ['relatedId'],
      where: { relatedType: 'LEAD', relatedId: { in: ids } },
      _count: { _all: true },
    });
    return new Map(grouped.map((g) => [g.relatedId, g._count._all]));
  }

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
    const where: Prisma.LeadWhereInput = {};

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
    if (opts.filters?.status) where.status = opts.filters.status as Prisma.LeadWhereInput['status'];
    if (opts.filters?.source) where.source = String(opts.filters.source);
    const tag = opts.filters?.tags as string | undefined;
    if (tag) where.tags = { has: tag };
    const range = createdAtRange(opts.dateFrom, opts.dateTo);
    if (range) where.createdAt = range;

    const leads = await this.prisma.lead.findMany({ where });
    const counts = await this.activitiesCountByLead(leads.map((l) => l.id));
    const scored = leads.map((lead) => ({
      ...serializeLead(lead),
      score: this.scoring.score(lead, counts.get(lead.id) || 0),
    }));

    scored.sort((a, b) => {
      const dir = opts.sortOrder === 'asc' ? 1 : -1;
      if (opts.sortBy === 'score') return (a.score - b.score) * dir;
      const field = (SORTABLE.includes(opts.sortBy || '') ? opts.sortBy! : 'createdAt') as keyof typeof a;
      return compareValues(a[field], b[field]) * dir;
    });

    const total = scored.length;
    const page = Math.max(1, opts.page || 1);
    const limit = Math.max(1, opts.limit || 10);
    const items = scored.slice((page - 1) * limit, (page - 1) * limit + limit);
    return { items, total };
  }

  async findOne(user: RequestUser, id: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundError('Prospect introuvable');
    enforceOwnership(user, lead.ownerId);
    const count = await this.prisma.activity.count({
      where: { relatedType: 'LEAD', relatedId: id },
    });
    return { ...serializeLead(lead), score: this.scoring.score(lead, count) };
  }

  async create(user: RequestUser, dto: CreateLeadDto) {
    assertCanAssignOwner(user, dto.ownerId);
    const lead = await this.prisma.lead.create({
      data: {
        firstname: dto.firstname,
        lastname: dto.lastname,
        company: dto.company || '',
        email: dto.email || '',
        phone: dto.phone || '',
        source: dto.source || '',
        status: dto.status || 'NEW',
        tags: dto.tags || [],
        ownerId: forcedOwnerId(user, dto.ownerId),
      },
    });
    return serializeLead(lead);
  }

  async update(user: RequestUser, id: string, dto: UpdateLeadDto) {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundError('Prospect introuvable');
    enforceOwnership(user, lead.ownerId);
    if (dto.ownerId !== undefined) assertCanAssignOwner(user, dto.ownerId);

    const updated = await this.prisma.lead.update({
      where: { id },
      data: {
        ...(dto.firstname !== undefined && { firstname: dto.firstname }),
        ...(dto.lastname !== undefined && { lastname: dto.lastname }),
        ...(dto.company !== undefined && { company: dto.company }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.source !== undefined && { source: dto.source }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.tags !== undefined && { tags: dto.tags }),
        ...(dto.ownerId !== undefined && { ownerId: dto.ownerId }),
      },
    });
    return serializeLead(updated);
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundError('Prospect introuvable');
    enforceOwnership(user, lead.ownerId);
    await this.prisma.lead.delete({ where: { id } });
  }

  async convert(user: RequestUser, leadId: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id: leadId } });
    if (!lead) throw new NotFoundError('Prospect introuvable');
    enforceOwnership(user, lead.ownerId);
    if (lead.status === 'CONVERTED') {
      throw new ConflictError('Ce prospect est déjà converti');
    }

    const now = new Date();
    const customer = await this.prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          firstname: lead.firstname,
          lastname: lead.lastname,
          company: lead.company,
          email: lead.email,
          phone: lead.phone,
          address: '',
          city: '',
          country: 'France',
          tags: [],
          ownerId: lead.ownerId,
        },
      });
      await tx.lead.update({
        where: { id: leadId },
        data: { status: 'CONVERTED' },
      });
      await tx.activity.createMany({
        data: [
          {
            type: 'EVENT',
            subject: 'Prospect converti en client',
            description: '',
            relatedType: 'LEAD',
            relatedId: lead.id,
            ownerId: lead.ownerId,
            occurredAt: now,
          },
          {
            type: 'EVENT',
            subject: 'Nouveau client créé depuis un prospect',
            description: '',
            relatedType: 'CUSTOMER',
            relatedId: created.id,
            ownerId: created.ownerId,
            occurredAt: now,
          },
        ],
      });
      return created;
    });

    return { customer: serializeCustomer(customer) };
  }
}
