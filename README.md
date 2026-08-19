# CloudWing Billing

面向 IDC、云服务器 / VPS、虚拟主机、域名、SSL 的企业级自动化销售与财务系统。

客户可自助完成：**选购配置 → 实时计价 → 下单支付 → 自动开通 → 续费 / 升降配 → 到期暂停与释放**。资金使用 `DECIMAL` + `decimal.js`，支付与开通全程幂等。

## 文档

| 阶段 | 文档 |
|------|------|
| 一、架构 / 脚手架 | [docs/architecture.md](docs/architecture.md) · [docs/er.md](docs/er.md) |
| 二～四、API | [docs/api.md](docs/api.md) |
| 部署 | [docs/deploy.md](docs/deploy.md) |

数据库 Schema：`api/prisma/schema.prisma`  
迁移脚本：`api/prisma/migrations/`

## 快速开始

```bash
docker compose up -d --build
```

- 控制台：http://localhost:8080
- 超管 `admin@cloudwing.local` / `Admin@123456`
- 客户 `client@cloudwing.local` / `Client@123456`（余额 500）

## 技术栈

- 前端：React 18 · TypeScript · Vite · Ant Design 5 · Tailwind · Zustand · TanStack Query · React Router v6 · RHF/Zod · ECharts · i18next
- 后端：NestJS · Prisma · MySQL 8 · Redis · BullMQ 兼容任务表 + Cron
- 支付插件：余额 / Mock / 支付宝 / 微信 / Stripe / PayPal / USDT
- 开通插件：Mock · Proxmox · SolusVM · cPanel · DirectAdmin

## 目录

```
api/     NestJS API
web/     客户中心 + 管理后台
docs/    架构 / ER / API / 部署
docker-compose.yml
```
