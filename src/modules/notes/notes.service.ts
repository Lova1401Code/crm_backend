import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotFoundError, UnauthorizedError } from '../../common/domain/domain-error';
import { CreateNoteDto, UpdateNoteDto } from './dto/note.dto';
import { RequestUser } from '../../common/guards/jwt-auth.guard';
import { serializeNote } from '../../common/utils/serializers';
import { pagination } from '../../common/utils/prisma-query';

@Injectable()
export class NotesService {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(opts: {
    page?: number;
    limit?: number;
    search?: string;
    filters?: Record<string, unknown>;
  }) {
    const search = (opts.search || '').trim();
    const where: Prisma.NoteWhereInput = {};

    if (search) {
      where.content = { contains: search, mode: 'insensitive' };
    }
    if (opts.filters?.relatedType) {
      where.relatedType = opts.filters.relatedType as Prisma.NoteWhereInput['relatedType'];
    }
    if (opts.filters?.relatedId) where.relatedId = String(opts.filters.relatedId);
    if (opts.filters?.authorId) where.authorId = String(opts.filters.authorId);

    const { skip, take } = pagination(opts.page, opts.limit);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.note.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.note.count({ where }),
    ]);

    return { items: items.map(serializeNote), total };
  }

  async create(user: RequestUser, dto: CreateNoteDto) {
    const note = await this.prisma.note.create({
      data: {
        content: dto.content,
        relatedType: dto.relatedType,
        relatedId: dto.relatedId,
        authorId: user.id,
      },
    });
    return serializeNote(note);
  }

  async update(user: RequestUser, id: string, dto: UpdateNoteDto) {
    const note = await this.prisma.note.findUnique({ where: { id } });
    if (!note) throw new NotFoundError('Note introuvable');
    if (user.role !== 'ADMIN' && note.authorId !== user.id) {
      throw new UnauthorizedError("Accès refusé : vous n'êtes pas l'auteur", true);
    }
    const updated = await this.prisma.note.update({
      where: { id },
      data: {
        ...(dto.content !== undefined && { content: dto.content }),
      },
    });
    return serializeNote(updated);
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    const note = await this.prisma.note.findUnique({ where: { id } });
    if (!note) throw new NotFoundError('Note introuvable');
    if (user.role !== 'ADMIN' && note.authorId !== user.id) {
      throw new UnauthorizedError("Accès refusé : vous n'êtes pas l'auteur", true);
    }
    await this.prisma.note.delete({ where: { id } });
  }
}
