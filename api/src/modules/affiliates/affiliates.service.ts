import { BadRequestException, Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { money } from '../../common/money';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { LedgerService } from '../ledger/ledger.service';

@Injectable()
export class AffiliatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly ledger: LedgerService,
  ) {}

  async track(code: string, ip?: string, ua?: string, landing?: string) {
    const aff = await this.prisma.affiliate.findUnique({ where: { code } });
    if (!aff || aff.status !== 'ACTIVE') return { ok: false };
    await this.prisma.affiliateClick.create({
      data: { affiliateId: aff.id, ip, userAgent: ua, landing },
    });
    await this.prisma.affiliate.update({ where: { id: aff.id }, data: { visitors: { increment: 1 } } });
    return { ok: true, cookieDays: await this.settings.getNumber('affiliate.cookieDays') };
  }

  async mine(clientId: string) {
    let aff = await this.prisma.affiliate.findUnique({
      where: { clientId },
      include: { commissions: { take: 20, orderBy: { createdAt: 'desc' } }, withdrawals: { take: 20, orderBy: { createdAt: 'desc' } } },
    });
    if (!aff) {
      const rate = await this.settings.getNumber('affiliate.defaultRate');
      aff = await this.prisma.affiliate.create({
        data: { clientId, code: randomBytes(4).toString('hex'), commissionRate: rate },
        include: { commissions: true, withdrawals: true },
      });
    }
    return aff;
  }

  async withdraw(clientId: string, amount: string, method: string, account: string) {
    const aff = await this.mine(clientId);
    if (money(amount).greaterThan(aff.balance.toString())) throw new BadRequestException('INSUFFICIENT_COMMISSION');
    return this.prisma.$transaction(async (tx) => {
      await tx.affiliate.update({
        where: { id: aff.id },
        data: { balance: money(aff.balance.toString()).minus(money(amount)).toFixed(4) },
      });
      return tx.affiliateWithdrawal.create({
        data: { affiliateId: aff.id, amount, method, account },
      });
    });
  }

  async approveCommission(id: string) {
    const row = await this.prisma.affiliateCommission.findUniqueOrThrow({ where: { id } });
    if (row.status !== 'PENDING') throw new BadRequestException('COMMISSION_NOT_PENDING');
    await this.prisma.$transaction([
      this.prisma.affiliateCommission.update({
        where: { id },
        data: { status: 'APPROVED', settledAt: new Date() },
      }),
      this.prisma.affiliate.update({
        where: { id: row.affiliateId },
        data: {
          balance: { increment: row.amount },
          totalEarned: { increment: row.amount },
        },
      }),
    ]);
    return { ok: true };
  }

  async processWithdrawal(id: string, status: 'APPROVED' | 'REJECTED' | 'PAID', operatorId: string) {
    const w = await this.prisma.affiliateWithdrawal.findUniqueOrThrow({
      where: { id },
      include: { affiliate: true },
    });
    if (status === 'REJECTED') {
      await this.prisma.affiliate.update({
        where: { id: w.affiliateId },
        data: { balance: { increment: w.amount } },
      });
    }
    if (status === 'PAID') {
      await this.ledger.post({
        clientId: w.affiliate.clientId,
        type: 'COMMISSION',
        direction: 'IN',
        amount: w.amount.toString(),
        currency: 'CNY',
        description: '推广佣金提现至余额',
        idempotencyKey: `aff-wd:${id}`,
        operatorId,
      });
    }
    return this.prisma.affiliateWithdrawal.update({
      where: { id },
      data: { status, processedAt: new Date() },
    });
  }
}
