import { Prisma, PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  await prisma.currency.upsert({
    where: { code: 'CNY' },
    create: { code: 'CNY', name: '人民币', prefix: '¥', isDefault: true, rate: '1' },
    update: {},
  });
  await prisma.currency.upsert({
    where: { code: 'USD' },
    create: { code: 'USD', name: 'US Dollar', prefix: '$', rate: '7.20000000' },
    update: {},
  });

  const permCodes = [
    ['products.write', 'catalog'],
    ['orders.write', 'sales'],
    ['invoices.refund', 'finance'],
    ['clients.write', 'client'],
    ['clients.credit', 'finance'],
    ['services.write', 'ops'],
    ['servers.write', 'ops'],
    ['settings.write', 'system'],
  ];
  const perms: Array<{ id: string; code: string }> = [];
  for (const [code, groupName] of permCodes) {
    perms.push(
      await prisma.permission.upsert({
        where: { code },
        create: { code, groupName, description: code },
        update: {},
      }),
    );
  }

  const superAdmin = await prisma.role.upsert({
    where: { slug: 'super_admin' },
    create: { name: '超级管理员', slug: 'super_admin', isSystem: true, description: '全部权限' },
    update: {},
  });
  const finance = await prisma.role.upsert({
    where: { slug: 'finance' },
    create: { name: '财务', slug: 'finance', isSystem: true },
    update: {},
  });
  const support = await prisma.role.upsert({
    where: { slug: 'support' },
    create: { name: '客服', slug: 'support', isSystem: true },
    update: {},
  });
  const ops = await prisma.role.upsert({
    where: { slug: 'ops' },
    create: { name: '运维', slug: 'ops', isSystem: true },
    update: {},
  });
  void finance;
  void support;
  void ops;

  for (const p of perms) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: superAdmin.id, permissionId: p.id } },
      create: { roleId: superAdmin.id, permissionId: p.id },
      update: {},
    });
  }

  const adminPass = await hash('Admin@123456', 12);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@cloudwing.local' },
    create: {
      email: 'admin@cloudwing.local',
      passwordHash: adminPass,
      type: 'STAFF',
      displayName: '系统管理员',
      emailVerifiedAt: new Date(),
    },
    update: {},
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: superAdmin.id } },
    create: { userId: admin.id, roleId: superAdmin.id },
    update: {},
  });

  const clientPass = await hash('Client@123456', 12);
  const clientUser = await prisma.user.upsert({
    where: { email: 'client@cloudwing.local' },
    create: {
      email: 'client@cloudwing.local',
      passwordHash: clientPass,
      type: 'CLIENT',
      displayName: '演示客户',
      emailVerifiedAt: new Date(),
    },
    update: {},
  });
  const client = await prisma.client.upsert({
    where: { userId: clientUser.id },
    create: {
      userId: clientUser.id,
      clientNo: 'C-202608-000001',
      contactName: '演示客户',
      companyName: 'CloudWing Demo',
      balance: '500.0000',
      currency: 'CNY',
    },
    update: {},
  });
  await prisma.ledgerEntry.upsert({
    where: { idempotencyKey: 'seed-recharge' },
    create: {
      clientId: client.id,
      type: 'RECHARGE',
      direction: 'IN',
      amount: '500.0000',
      balanceAfter: '500.0000',
      currency: 'CNY',
      description: '演示账户初始余额',
      idempotencyKey: 'seed-recharge',
    },
    update: {},
  });

  const group = await prisma.productGroup.upsert({
    where: { slug: 'cloud-vps' },
    create: {
      name: '云服务器 VPS',
      slug: 'cloud-vps',
      headline: '高性能 KVM 云服务器',
      description: '适合网站、应用与开发测试',
      sortOrder: 1,
    },
    update: {},
  });

  const hostingGroup = await prisma.productGroup.upsert({
    where: { slug: 'web-hosting' },
    create: { name: '虚拟主机', slug: 'web-hosting', headline: 'cPanel 虚拟主机', sortOrder: 2 },
    update: {},
  });

  const optGroup = await prisma.configOptionGroup.create({
    data: {
      name: '机房与带宽',
      options: {
        create: [
          {
            name: '机房',
            type: 'DROPDOWN',
            required: true,
            sortOrder: 1,
            values: {
              create: [
                { label: '香港 CN2', value: 'HK', sortOrder: 1 },
                { label: '新加坡', value: 'SG', sortOrder: 2 },
                { label: '东京', value: 'JP', sortOrder: 3 },
              ],
            },
          },
          {
            name: '额外流量包(TB)',
            type: 'QUANTITY',
            required: false,
            qtyMin: 0,
            qtyMax: 10,
            sortOrder: 2,
            values: {
              create: [{ label: '1TB 流量', value: '1tb', sortOrder: 1 }],
            },
          },
        ],
      },
    },
    include: { options: { include: { values: true } } },
  }).catch(async () => {
    return prisma.configOptionGroup.findFirstOrThrow({ include: { options: { include: { values: true } } } });
  });

  const plans = [
    { name: 'Starter', slug: 'vps-starter', cpu: 1, ram: 1, disk: 20, bw: 1, monthly: '29.00', quarterly: '81.00', annually: '290.00' },
    { name: 'Professional', slug: 'vps-pro', cpu: 2, ram: 4, disk: 40, bw: 3, monthly: '59.00', quarterly: '165.00', annually: '590.00' },
    { name: 'Enterprise', slug: 'vps-ent', cpu: 4, ram: 8, disk: 80, bw: 5, monthly: '129.00', quarterly: '360.00', annually: '1290.00' },
  ];

  for (const p of plans) {
    const product = await prisma.product.upsert({
      where: { slug: p.slug },
      create: {
        groupId: group.id,
        name: p.name,
        slug: p.slug,
        type: 'VPS',
        module: 'mock',
        description: `${p.cpu} vCPU / ${p.ram} GB RAM / ${p.disk} GB NVMe / ${p.bw} TB 流量`,
        features: { cpu: p.cpu, ramGb: p.ram, diskGb: p.disk, bandwidthTb: p.bw, network: '1Gbps' },
        stock: 100,
        autoSetup: 'on_payment',
        pricings: {
          create: [
            { currency: 'CNY', cycle: 'MONTHLY', setupFee: '0', price: p.monthly },
            { currency: 'CNY', cycle: 'QUARTERLY', setupFee: '0', price: p.quarterly },
            { currency: 'CNY', cycle: 'ANNUALLY', setupFee: '0', price: p.annually },
            { currency: 'USD', cycle: 'MONTHLY', setupFee: '0', price: (Number(p.monthly) / 7.2).toFixed(2) },
          ],
        },
      },
      update: {},
    });
    await prisma.productConfigGroup.upsert({
      where: { productId_groupId: { productId: product.id, groupId: optGroup.id } },
      create: { productId: product.id, groupId: optGroup.id },
      update: {},
    });
  }

  const loc = optGroup.options.find((o) => o.name === '机房');
  const traf = optGroup.options.find((o) => o.name.includes('流量'));
  if (loc) {
    for (const v of loc.values) {
      const extra = v.value === 'JP' ? '10' : v.value === 'SG' ? '5' : '0';
      for (const cycle of ['MONTHLY', 'QUARTERLY', 'ANNUALLY'] as const) {
        const mul = cycle === 'MONTHLY' ? 1 : cycle === 'QUARTERLY' ? 3 : 12;
        await prisma.configOptionPricing.upsert({
          where: { valueId_currency_cycle: { valueId: v.id, currency: 'CNY', cycle } },
          create: { valueId: v.id, currency: 'CNY', cycle, price: (Number(extra) * mul).toFixed(4) },
          update: {},
        });
      }
    }
  }
  if (traf) {
    for (const v of traf.values) {
      for (const cycle of ['MONTHLY', 'QUARTERLY', 'ANNUALLY'] as const) {
        const mul = cycle === 'MONTHLY' ? 1 : cycle === 'QUARTERLY' ? 3 : 12;
        await prisma.configOptionPricing.upsert({
          where: { valueId_currency_cycle: { valueId: v.id, currency: 'CNY', cycle } },
          create: { valueId: v.id, currency: 'CNY', cycle, price: (15 * mul).toFixed(4) },
          update: {},
        });
      }
    }
  }

  await prisma.product.upsert({
    where: { slug: 'hosting-basic' },
    create: {
      groupId: hostingGroup.id,
      name: '基础虚拟主机',
      slug: 'hosting-basic',
      type: 'HOSTING',
      module: 'mock',
      description: '10GB SSD · 无限流量 · 免费 SSL',
      features: { diskGb: 10, unlimitedTraffic: true, ssl: true },
      pricings: {
        create: [
          { currency: 'CNY', cycle: 'MONTHLY', price: '19.00' },
          { currency: 'CNY', cycle: 'ANNUALLY', price: '190.00' },
        ],
      },
    },
    update: {},
  });

  await prisma.serverGroup.upsert({
    where: { id: 'seed-sg-1' },
    create: { id: 'seed-sg-1', name: '默认节点组' },
    update: {},
  }).catch(() => prisma.serverGroup.create({ data: { name: '默认节点组' } }));

  const sg = await prisma.serverGroup.findFirstOrThrow();
  await prisma.server.create({
    data: {
      groupId: sg.id,
      name: 'Mock Hypervisor',
      module: 'mock',
      hostname: 'mock.local',
      active: true,
    },
  }).catch(() => undefined);

  for (const g of [
    { name: 'mock', displayName: '演示支付', enabled: true, sortOrder: 1 },
    { name: 'balance', displayName: '余额支付', enabled: true, sortOrder: 2 },
    { name: 'alipay', displayName: '支付宝', enabled: false, sortOrder: 3 },
    { name: 'wechat', displayName: '微信支付', enabled: false, sortOrder: 4 },
    { name: 'stripe', displayName: 'Stripe', enabled: false, sortOrder: 5 },
    { name: 'paypal', displayName: 'PayPal', enabled: false, sortOrder: 6 },
    { name: 'usdt', displayName: 'USDT TRC20', enabled: false, sortOrder: 7 },
  ]) {
    await prisma.paymentGateway.upsert({
      where: { name: g.name },
      create: { ...g, currencies: ['CNY', 'USD'] },
      update: { enabled: g.enabled },
    });
  }

  await prisma.coupon.upsert({
    where: { code: 'WELCOME10' },
    create: { code: 'WELCOME10', type: 'PERCENT', value: '10', maxUses: 1000, oncePerClient: true },
    update: {},
  });

  await prisma.ticketDepartment.createMany({
    data: [
      { name: '销售部', email: 'sales@localhost' },
      { name: '技术支持', email: 'support@localhost' },
      { name: '财务部', email: 'billing@localhost' },
    ],
    skipDuplicates: true,
  });

  const templates: Array<{ code: string; locale: string; subject: string; body: string }> = [
    { code: 'auth.verify', locale: 'zh-CN', subject: '验证您的邮箱', body: '请点击链接完成验证：{{link}}' },
    { code: 'auth.reset', locale: 'zh-CN', subject: '重置密码', body: '重置链接：{{link}}' },
    { code: 'invoice.created', locale: 'zh-CN', subject: '新账单 {{invoiceNo}}', body: '您好 {{name}}，账单金额 {{total}}，请及时支付。' },
    { code: 'invoice.paid', locale: 'zh-CN', subject: '账单已支付 {{invoiceNo}}', body: '我们已收到款项 {{total}}，正在为您开通服务。' },
    { code: 'invoice.renew', locale: 'zh-CN', subject: '续费账单 {{invoiceNo}}', body: '产品 {{serviceNo}} 即将到期，请支付 {{total}}。' },
    { code: 'service.created', locale: 'zh-CN', subject: '服务已开通 {{serviceNo}}', body: 'IP: {{ip}}\n用户名: {{username}}\n密码: {{password}}' },
    { code: 'service.suspended', locale: 'zh-CN', subject: '服务已暂停 {{serviceNo}}', body: '因逾期未续费，服务已暂停，续费后将自动恢复。' },
    { code: 'service.overdue', locale: 'zh-CN', subject: '服务即将暂停 {{serviceNo}}', body: '您的服务已过期，请尽快续费以免暂停。' },
    { code: 'ops.alert', locale: 'zh-CN', subject: '运维告警 {{title}}', body: '{{detail}}' },
    { code: 'auth.verify', locale: 'en-US', subject: 'Verify your email', body: 'Verify: {{link}}' },
    { code: 'invoice.created', locale: 'en-US', subject: 'Invoice {{invoiceNo}}', body: 'Amount due {{total}}' },
  ];
  for (const t of templates) {
    await prisma.emailTemplate.upsert({
      where: { code_locale: { code: t.code, locale: t.locale } },
      create: t,
      update: { subject: t.subject, body: t.body },
    });
  }

  const settings: Array<[string, string, unknown]> = [
    ['billing.invoiceDaysBefore', 'billing', 7],
    ['billing.suspendAfterDays', 'billing', 3],
    ['billing.terminateAfterDays', 'billing', 14],
    ['billing.autoSuspend', 'billing', true],
    ['billing.autoTerminate', 'billing', true],
    ['billing.taxRate', 'billing', 0],
    ['billing.defaultCurrency', 'billing', 'CNY'],
    ['company.name', 'company', 'CloudWing'],
    ['affiliate.defaultRate', 'affiliate', 10],
  ];
  for (const [key, groupName, value] of settings) {
    await prisma.systemSetting.upsert({
      where: { key },
      create: { key, groupName, value: value as Prisma.InputJsonValue },
      update: { value: value as Prisma.InputJsonValue },
    });
  }

  await prisma.sequence.upsert({ where: { name: 'client' }, create: { name: 'client', value: 1 }, update: {} });
  await prisma.sequence.upsert({ where: { name: 'order' }, create: { name: 'order', value: 0 }, update: {} });
  await prisma.sequence.upsert({ where: { name: 'invoice' }, create: { name: 'invoice', value: 0 }, update: {} });
  await prisma.sequence.upsert({ where: { name: 'payment' }, create: { name: 'payment', value: 0 }, update: {} });
  await prisma.sequence.upsert({ where: { name: 'service' }, create: { name: 'service', value: 0 }, update: {} });
  await prisma.sequence.upsert({ where: { name: 'ticket' }, create: { name: 'ticket', value: 0 }, update: {} });

  console.log('Seed OK');
  console.log('Admin: admin@cloudwing.local / Admin@123456');
  console.log('Client: client@cloudwing.local / Client@123456');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
