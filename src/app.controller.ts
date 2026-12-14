import { Controller, Get } from '@nestjs/common';
import { PrismaService } from './infrastructure/prisma/prisma.service';

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  async health() {
    let db = 'ok';
    try {
      await this.prisma.$queryRawUnsafe('SELECT 1');
    } catch {
      db = 'unavailable';
    }
    return { status: 'ok', db, uptime: process.uptime() };
  }
}
