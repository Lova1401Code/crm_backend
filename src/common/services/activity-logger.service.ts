import { Injectable } from '@nestjs/common';
import { ActivityType, RelatedEntityType } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

@Injectable()
export class ActivityLoggerService {
  constructor(private readonly prisma: PrismaService) {}

  async log(opts: {
    type?: ActivityType;
    subject: string;
    description?: string;
    relatedType: RelatedEntityType;
    relatedId: string;
    ownerId: string | null;
  }): Promise<void> {
    try {
      await this.prisma.activity.create({
        data: {
          type: opts.type || 'EVENT',
          subject: opts.subject,
          description: opts.description || '',
          relatedType: opts.relatedType,
          relatedId: opts.relatedId,
          ownerId: opts.ownerId,
          occurredAt: new Date(),
        },
      });
    } catch {
      // fire-and-forget : ne jamais bloquer l'action métier
    }
  }
}
