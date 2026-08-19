# 系统架构设计（第一阶段）

面向 IDC / 云服务器 / VPS / 虚拟主机 / 域名 / SSL 的企业级自动化销售与财务系统（CloudWing Billing）。设计对齐 WHMCS、魔方财务、Blesta 的成熟模型，同时按资金安全与幂等红线实现。

## 1. 目标与边界

系统覆盖完整闭环：

`注册认证 → 选购配置 → 实时计价 → 下单开票 → 在线支付 → 自动开通 → 续费/升降配 → 到期暂停/删除`

正常路径零人工；失败路径进入人工处理队列并告警。

## 2. 技术架构

```
┌─────────────────────────────────────────────────────────────────┐
│                         Nginx / Vite                            │
│              React 18 客户中心 + 管理后台（Antd 5）              │
└────────────────────────────┬────────────────────────────────────┘
                             │ REST /api/v1  JWT + Refresh
┌────────────────────────────▼────────────────────────────────────┐
│                      NestJS API（模块化）                        │
│  Auth / Catalog / Order / Invoice / Payment / Ledger            │
│  Service / Provision / Cron / Ticket / Affiliate / Report       │
└──────┬───────────────┬──────────────────┬───────────────────────┘
       │               │                  │
   MySQL 8         Redis 7            BullMQ Worker
  (事务账本)     (锁/缓存/限流)      (开通/通知/对账)
```

- **金额**：全部 `DECIMAL(19,4)` + `decimal.js`，禁止 IEEE 浮点参与计价。
- **一致性**：下单、入账、开通在数据库事务内完成可回滚部分；开通走异步任务，失败入 `manual_queue`。
- **幂等**：支付回调 `idempotencyKey` / `(gateway, gatewayTxnId)` 唯一；开通 `ProvisionJob.idempotencyKey` 唯一；账本 `LedgerEntry.idempotencyKey` 唯一。
- **认证**：Access JWT（15min）+ Refresh Token（7d，哈希入库）；密码 bcrypt；TOTP；OAuth。

## 3. 模块划分

| 模块 | 职责 |
|------|------|
| Auth | 注册登录、邮箱/手机验证、TOTP、OAuth、刷新令牌 |
| Clients / KYC | 客户档案、实名（OCR/人脸接口预留） |
| Products | 分组、可配置选项、多周期定价、库存 |
| Orders | 订单状态机、实时计价、优惠券 |
| Invoices / Payments | 账单、网关插件、回调验签、对账 |
| Ledger | 唯一资金流水，余额由流水驱动 |
| Services | 已开通产品、续费、升降配、电源/重装 |
| Provisioning | Server Module 插件 + 开通重试 |
| Cron | 续费账单、暂停、删除、告警 |
| Tickets / Affiliates | 工单、推广佣金 |
| Admin / Reports / Audit | 后台、报表、审计 |

## 4. 订单 / 账单 / 服务状态机

```
Order:   PENDING_PAYMENT → PAID → PROVISIONING → ACTIVE
                                              ↘ FAILED → 人工队列
Invoice: UNPAID → PAID（可 PARTIALLY_PAID / REFUNDED / CANCELLED）
Service: PENDING → ACTIVE ⇄ SUSPENDED → TERMINATED
```

支付成功后：写 Payment（成功）→ 更新 Invoice → Ledger DEBIT/PAYMENT → 创建 Service(PENDING) → 入队 ProvisionJob(CREATE)。开通成功后 Service=ACTIVE、Order=ACTIVE。

## 5. 计费模型

- **预付费周期**：月/季/半年/年/两年/三年/一次性/按小时。
- **可配置选项**：机房、带宽、附加 IP 等，按周期加价。
- **优惠券**：百分比/固定额，可限制产品与周期。
- **余额抵扣**：支付时优先或全部使用余额。
- **升降配**：按剩余周期比例折算差价，多退少补。
- **按量**：`UsageRecord` 表预留，Cron 可聚合未出账用量。

## 6. 自动化 Cron

| 任务 | 规则（系统设置可配） |
|------|----------------------|
| generateRenewalInvoices | 到期前 N 天生成续费账单并通知 |
| suspendOverdue | 逾期 X 天暂停并调用模块 SUSPEND |
| terminateOverdue | 逾期 Y 天终止并释放资源 |
| retryProvisioning | 失败任务指数退避重试，超限告警 |
| reconcilePayments | 扫描 PENDING 支付与网关对账 |
| settleCommissions | 推广佣金审核/入账 |
| invoiceReminders | 未支付账单提醒 |

## 7. 插件扩展点

- **支付网关**：`PaymentGatewayHandler`（支付宝、微信、Stripe、PayPal、USDT、余额、Mock）。
- **Server Module**：`ServerModule`（Mock、Proxmox、SolusVM、cPanel/DirectAdmin、云厂商 HTTP）。
- 密钥只从环境变量读取，数据库仅存非敏感配置。

## 8. 部署

Docker Compose：`mysql` + `redis` + `api` + `web`。API 启动执行 `prisma migrate deploy` 与 seed。
