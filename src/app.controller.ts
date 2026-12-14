import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './infrastructure/prisma/prisma.service';

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  async health() {
    let rows: { now: Date }[];
    try {
      rows = await this.prisma.$queryRaw<{ now: Date }[]>`SELECT now() as now`;
    } catch {
      throw new ServiceUnavailableException('Database unavailable');
    }
    return {
      status: 'ok',
      db: 'ok',
      dbTime: rows[0]?.now,
      timestamp: new Date().toISOString(),
    };
  }
}
