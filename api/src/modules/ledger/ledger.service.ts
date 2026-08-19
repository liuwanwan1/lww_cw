import { BadRequestException, Injectable } from '@nestjs/common';
import { LedgerDirection, LedgerType, Prisma } from '@prisma/client';
import { add, money, sub, toDb } from '../../common/money';
import { PrismaService } from '../../prisma/prisma.service';

export type LedgerPostInput = {
  clientId: string;
  type: LedgerType;
  direction: LedgerDirection;
  amount: string;
  currency: string;
  description: string;
  idempotencyKey: string;
  referenceType?: string;
  referenceId?: string;
  operatorId?: string;
  allowCredit?: boolean;
};

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async post(input: LedgerPostInput, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    const existing = await db.ledgerEntry.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) return existing;

    const amount = money(input.amount);
    if (!amount.greaterThan(0)) throw new BadRequestException('AMOUNT_INVALID');

    const client = await db.client.findUniqueOrThrow({ where: { id: input.clientId } });
    const current = money(client.balance.toString());
    const next =
      input.direction === 'IN' ? add(current, amount) : sub(current, amount);

    if (input.direction === 'OUT' && next.lessThan(0) && !input.allowCredit) {
      const limit = money(client.creditLimit.toString());
      if (next.abs().greaterThan(limit)) {
        throw new BadRequestException('INSUFFICIENT_BALANCE');
      }
    }

    const entry = await db.ledgerEntry.create({
      data: {
        clientId: input.clientId,
        type: input.type,
        direction: input.direction,
        amount: toDb(amount),
        balanceAfter: toDb(next),
        currency: input.currency,
        description: input.description,
        idempotencyKey: input.idempotencyKey,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        operatorId: input.operatorId,
      },
    });
    await db.client.update({
      where: { id: input.clientId },
      data: { balance: toDb(next) },
    });
    return entry;
  }
}
