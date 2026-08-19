import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingCycle, Prisma } from '@prisma/client';
import { LineQuoteInput, quoteOrder, OptionQuote, CouponInput } from '../../common/pricing.engine';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

export type ConfigSelection = {
  optionId: string;
  valueId: string;
  qty?: number;
};

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async listGroups() {
    return this.prisma.productGroup.findMany({
      where: { hidden: false },
      orderBy: { sortOrder: 'asc' },
      include: {
        products: {
          where: { hidden: false, retired: false },
          orderBy: { sortOrder: 'asc' },
          include: { pricings: true },
        },
      },
    });
  }

  async getProduct(id: string) {
    const product = await this.prisma.product.findFirst({
      where: { OR: [{ id }, { slug: id }], hidden: false, retired: false },
      include: {
        group: true,
        pricings: true,
        configGroups: {
          include: {
            group: {
              include: {
                options: { include: { values: { include: { pricings: true } } } },
              },
            },
          },
        },
      },
    });
    if (!product) throw new NotFoundException('PRODUCT_NOT_FOUND');
    return product;
  }

  async resolveQuote(input: {
    items: Array<{
      productId: string;
      cycle: BillingCycle;
      qty?: number;
      config?: ConfigSelection[];
    }>;
    couponCode?: string;
    currency?: string;
    taxExempt?: boolean;
    isFirstPeriod?: boolean;
  }) {
    const currency = input.currency || (await this.settings.get<string>('billing.defaultCurrency')) || 'CNY';
    const taxRate = await this.settings.getNumber('billing.taxRate');
    const lines: LineQuoteInput[] = [];
    for (const item of input.items) {
      const product = await this.prisma.product.findUnique({
        where: { id: item.productId },
        include: {
          pricings: true,
          configGroups: {
            include: { group: { include: { options: { include: { values: { include: { pricings: true } } } } } } },
          },
        },
      });
      if (!product || product.hidden || product.retired) throw new BadRequestException('PRODUCT_UNAVAILABLE');
      const pricing = product.pricings.find((p) => p.currency === currency && p.cycle === item.cycle);
      if (!pricing) throw new BadRequestException(`PRICE_NOT_FOUND:${item.cycle}`);
      const options: OptionQuote[] = [];
      for (const sel of item.config || []) {
        const opt = product.configGroups
          .flatMap((g) => g.group.options)
          .find((o) => o.id === sel.optionId);
        if (!opt) throw new BadRequestException('OPTION_INVALID');
        const val = opt.values.find((v) => v.id === sel.valueId && !v.hidden);
        if (!val) throw new BadRequestException('OPTION_VALUE_INVALID');
        const op = val.pricings.find((p) => p.currency === currency && p.cycle === item.cycle);
        options.push({
          optionId: opt.id,
          valueId: val.id,
          label: val.label,
          qty: sel.qty || 1,
          setupFee: (op?.setupFee ?? new Prisma.Decimal(0)).toString(),
          price: (op?.price ?? new Prisma.Decimal(0)).toString(),
        });
      }
      lines.push({
        productId: product.id,
        productName: product.name,
        cycle: item.cycle,
        qty: item.qty || 1,
        setupFee: pricing.setupFee.toString(),
        price: pricing.price.toString(),
        options,
        taxable: product.taxable,
      });
    }
    let coupon: CouponInput | null = null;
    if (input.couponCode) {
      const c = await this.prisma.coupon.findUnique({ where: { code: input.couponCode.toUpperCase() } });
      if (!c || !c.active) throw new BadRequestException('COUPON_INVALID');
      const now = new Date();
      if (c.startAt && c.startAt > now) throw new BadRequestException('COUPON_NOT_STARTED');
      if (c.endAt && c.endAt < now) throw new BadRequestException('COUPON_EXPIRED');
      if (c.maxUses != null && c.usedCount >= c.maxUses) throw new BadRequestException('COUPON_EXHAUSTED');
      coupon = {
        type: c.type,
        value: c.value.toString(),
        minAmount: c.minAmount.toString(),
        cycles: (c.cycles as BillingCycle[] | null) || null,
        productIds: (c.productIds as string[] | null) || null,
      };
    }
    const quote = quoteOrder({
      lines,
      coupon,
      taxRate,
      taxExempt: input.taxExempt,
      isFirstPeriod: input.isFirstPeriod,
    });
    return { currency, quote, lines };
  }
}
