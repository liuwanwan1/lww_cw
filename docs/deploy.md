# 部署与本地开发

## 一键部署（Docker Compose）

```bash
cp .env.example .env
docker compose up -d --build
```

访问：

- 前台 / 后台：http://localhost:8080
- API：http://localhost:3000/api/v1/health
- Swagger：http://localhost:3000/api/docs

演示账号：

| 角色 | 邮箱 | 密码 |
|------|------|------|
| 超管 | admin@cloudwing.local | Admin@123456 |
| 客户 | client@cloudwing.local | Client@123456 |

客户演示余额 500 CNY。优惠券 `WELCOME10`（10%）。支付可选用「余额支付」或「演示支付」。

## 本地开发

需本机 MySQL 8 与 Redis 7，或只启动依赖：

```bash
docker compose up -d mysql redis
cp .env.example .env
# 将 DATABASE_URL / REDIS_HOST 指向 127.0.0.1
cd api && npm install && npx prisma migrate deploy && npx prisma db seed && npm run start:dev
cd web && npm install && npm run dev
```

前端 Vite 将 `/api` 代理到 `http://127.0.0.1:3000`。

## 生产注意

1. 替换 JWT 与 `APP_ENCRYPTION_KEY`（`openssl rand -hex 32`）。
2. `MOCK_PAY_ENABLED=false`，配置支付宝 / 微信 / Stripe / PayPal 环境变量。
3. 配置 SMTP 与 Telegram 告警。
4. 将 API 与 Worker 拆分前，Cron 与开通重试已在 API 进程内运行。
5. 密钥只放环境变量，不要写入数据库明文。
