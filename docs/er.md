# 数据库 ER 设计

MySQL 8，金额一律 `DECIMAL(19,4)`。Prisma schema：`api/prisma/schema.prisma`。

## 实体关系（核心）

```mermaid
erDiagram
  User ||--o| Client : profile
  User ||--o{ UserRole : has
  Role ||--o{ RolePermission : grants
  Permission ||--o{ RolePermission : used
  Client ||--o{ Order : places
  Client ||--o{ Invoice : billed
  Client ||--o{ Service : owns
  Client ||--o{ LedgerEntry : ledger
  Client ||--o| Affiliate : promo
  ProductGroup ||--o{ Product : contains
  Product ||--o{ ProductPricing : priced
  Product ||--o{ ProductConfigGroup : options
  Order ||--o{ OrderItem : lines
  Order ||--o| Invoice : billed_as
  OrderItem ||--o| Service : provisions
  Invoice ||--o{ InvoiceItem : lines
  Invoice ||--o{ Payment : paid_by
  Service ||--o{ ProvisionJob : jobs
  ServerGroup ||--o{ Server : nodes
  Affiliate ||--o{ AffiliateCommission : earns
```

## 表分组

| 分组 | 表 |
|------|-----|
| 身份 | users, refresh_tokens, oauth_accounts, verification_tokens, roles, permissions, role_permissions, user_roles |
| 客户 | clients, kyc_verifications |
| 目录 | product_groups, products, product_pricings, config_option_groups, config_options, config_option_values, config_option_pricings, product_config_groups, currencies, coupons, coupon_usages |
| 基建 | server_groups, servers, datacenters, sequences |
| 交易 | orders, order_items, invoices, invoice_items, payments, refunds, ledger_entries, payment_gateways, tax_rates |
| 服务 | services, service_actions, usage_records, provision_jobs, manual_queue |
| 工单 | ticket_departments, tickets, ticket_replies, ticket_attachments |
| 推广 | affiliates, affiliate_clicks, affiliate_commissions, affiliate_withdrawals |
| 系统 | email_templates, notification_logs, in_app_notifications, audit_logs, system_settings, cron_runs, idempotency_records |

## 关键约束（资金安全）

- `payments.idempotency_key` UNIQUE
- `payments (gateway, gateway_txn_id)` UNIQUE
- `ledger_entries.idempotency_key` UNIQUE
- `provision_jobs.idempotency_key` UNIQUE
- `clients.balance` 仅允许与 `ledger_entries` 在同一事务中更新

## 编号序列

`sequences` 表：`order` / `invoice` / `payment` / `client` / `service` / `ticket`，事务内 `UPDATE ... SET value = value + 1`。
