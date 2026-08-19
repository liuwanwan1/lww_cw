import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const PREFIX: Record<string, string> = {
  client: 'C',
  order: 'ORD',
  invoice: 'INV',
  payment: 'PAY',
  service: 'SVC',
  ticket: 'TKT',
};

@Injectable()
export class SequenceService {
  constructor(private readonly prisma: PrismaService) {}

  async next(name: string, tx?: Prisma.TransactionClient): Promise<string> {
    const db = tx ?? this.prisma;
    await db.sequence.upsert({
      where: { name },
      create: { name, value: 1 },
      update: { value: { increment: 1 } },
    });
    const row = await db.sequence.findUniqueOrThrow({ where: { name } });
    const prefix = PREFIX[name] || name.toUpperCase();
    const ym = new Date().toISOString().slice(0, 7).replace('-', '');
    return `${prefix}-${ym}-${String(row.value).padStart(6, '0')}`;
  }
}
