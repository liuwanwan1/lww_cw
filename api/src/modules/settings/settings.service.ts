import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const DEFAULTS: Record<string, { groupName: string; value: unknown }> = {
  'billing.invoiceDaysBefore': { groupName: 'billing', value: 7 },
  'billing.suspendAfterDays': { groupName: 'billing', value: 3 },
  'billing.terminateAfterDays': { groupName: 'billing', value: 14 },
  'billing.autoSuspend': { groupName: 'billing', value: true },
  'billing.autoTerminate': { groupName: 'billing', value: true },
  'billing.taxRate': { groupName: 'billing', value: 0 },
  'billing.defaultCurrency': { groupName: 'billing', value: 'CNY' },
  'billing.requireKycToOrder': { groupName: 'billing', value: false },
  'auth.requireEmailVerified': { groupName: 'auth', value: false },
  'company.name': { groupName: 'company', value: 'CloudWing' },
  'company.address': { groupName: 'company', value: '' },
  'affiliate.defaultRate': { groupName: 'affiliate', value: 10 },
  'affiliate.cookieDays': { groupName: 'affiliate', value: 90 },
};

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get<T = unknown>(key: string): Promise<T> {
    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    if (row) return row.value as T;
    return (DEFAULTS[key]?.value as T) ?? (null as T);
  }

  async getNumber(key: string): Promise<number> {
    return Number(await this.get(key));
  }

  async getBool(key: string): Promise<boolean> {
    return Boolean(await this.get(key));
  }

  async all() {
    const rows = await this.prisma.systemSetting.findMany();
    const map: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(DEFAULTS)) map[k] = v.value;
    for (const r of rows) map[r.key] = r.value;
    return map;
  }

  async set(key: string, value: unknown, groupName = 'general') {
    await this.prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue, groupName },
      update: { value: value as Prisma.InputJsonValue, groupName },
    });
  }
}
