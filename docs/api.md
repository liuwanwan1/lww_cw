# API 接口定义

Base URL: `/api/v1`  
认证：`Authorization: Bearer <accessToken>`  
幂等：写操作可带 `Idempotency-Key`。  
Swagger：`/api/docs`

金额字段均为 **字符串**（避免 JSON 浮点），例如 `"99.00"`。

## 第一阶段：健康与系统

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /health | 存活检查 |
| GET | /catalog/groups | 公开产品分组 |
| GET | /catalog/products | 公开产品列表 |
| GET | /catalog/products/:id | 产品详情+定价+可配置选项 |
| POST | /catalog/quote | 实时计价（无需登录） |

## 第二阶段：客户中心闭环

### 认证

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /auth/register | 注册（邮箱验证） |
| POST | /auth/login | 登录，可触发 TOTP 第二步 |
| POST | /auth/login/totp | TOTP 完成登录 |
| POST | /auth/refresh | 刷新令牌 |
| POST | /auth/logout | 吊销 refresh |
| POST | /auth/forgot-password | 发送重置邮件 |
| POST | /auth/reset-password | 重置密码 |
| POST | /auth/verify-email | 验证邮箱 |
| POST | /auth/resend-verification | 重发验证 |
| GET | /auth/oauth/:provider | 跳转 OAuth |
| GET | /auth/oauth/:provider/callback | OAuth 回调 |
| POST | /auth/totp/setup | 生成 TOTP 密钥/二维码 |
| POST | /auth/totp/enable | 启用 TOTP |
| POST | /auth/totp/disable | 关闭 TOTP |

### 客户

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /me | 当前用户+客户档案+余额 |
| PATCH | /me | 更新资料 |
| GET | /me/ledger | 账务流水 |
| POST | /me/kyc | 提交实名 |
| GET | /me/kyc | 实名状态 |
| GET | /me/notifications | 站内信 |
| POST | /me/notifications/:id/read | 已读 |

### 订单 / 账单 / 支付

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /client/orders | 下单并生成账单 |
| GET | /client/orders | 我的订单 |
| GET | /client/orders/:id | 订单详情 |
| POST | /client/orders/:id/cancel | 取消未支付订单 |
| GET | /client/invoices | 账单列表 |
| GET | /client/invoices/:id | 账单详情 |
| GET | /client/invoices/:id/pdf | PDF 发票 |
| POST | /client/invoices/:id/pay | 发起支付（余额/网关） |
| POST | /client/payments/mock/confirm | Demo 确认支付 |
| POST | /payments/callback/:gateway | 网关异步回调（公开，验签） |
| GET | /client/gateways | 可用支付方式 |
| POST | /client/coupons/preview | 预览优惠券 |

### 服务自助

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /client/services | 产品列表 |
| GET | /client/services/:id | 详情+用量 |
| POST | /client/services/:id/renew | 手动续费（出账） |
| POST | /client/services/:id/upgrade | 升降配差价计算并出账 |
| POST | /client/services/:id/power | reboot/start/shutdown |
| POST | /client/services/:id/reinstall | 重装系统 |
| POST | /client/services/:id/password | 重置密码 |
| PATCH | /client/services/:id/auto-renew | 开关自动续费 |

## 第三阶段：自动化与后台

后台接口前缀 `/admin`，需 STAFF + 对应 permission。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /admin/dashboard | 营收/订单/客户/续费率 |
| CRUD | /admin/product-groups | 分组 |
| CRUD | /admin/products | 产品、定价、库存、选项绑定 |
| CRUD | /admin/config-options | 可配置选项 |
| GET/PATCH | /admin/orders | 订单、人工重试开通 |
| GET/POST | /admin/invoices | 账单、退款、调账 |
| CRUD | /admin/clients | 客户、充值、信用额度 |
| GET | /admin/services | 服务干预（暂停/开通/终止） |
| CRUD | /admin/servers | 服务器与模块 |
| CRUD | /admin/gateways | 支付网关开关 |
| GET/PATCH | /admin/settings | 系统设置 |
| GET | /admin/cron | 任务运行记录 / 手动触发 |
| GET | /admin/audit | 审计日志 |
| CRUD | /admin/staff /roles | RBAC |
| GET/PATCH | /admin/kyc | 实名审核 |

## 第四阶段：工单 / 推广 / 报表

| 方法 | 路径 | 说明 |
|------|------|------|
| CRUD | /client/tickets | 工单+回复+附件 |
| GET | /client/affiliate | 推广概览 |
| GET | /r/:code | 推广点击记录并种 cookie |
| POST | /client/affiliate/withdraw | 提现申请 |
| GET | /admin/tickets | 后台工单 |
| GET | /admin/affiliates | 佣金审核、提现处理 |
| GET | /admin/reports/revenue | 收入报表 |
| GET | /admin/reports/renewal | 续费率 |

## 错误码约定

`400` 校验失败；`401` 未认证；`403` 无权限；`409` 幂等冲突/状态不允许；`422` 余额不足/库存不足/优惠券无效。
