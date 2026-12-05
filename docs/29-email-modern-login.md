# 邮箱现代化登录

## 已实现范围

- 邮箱是主要账号标识；新注册邮箱必填，支持邮箱 + 密码登录。
- 现有用户名 + 密码继续兼容；登录标识同时匹配不同账号时拒绝登录。
- 注册、添加或修改邮箱后发送验证邮件。验证链接 24 小时有效、单次使用，重发会使旧链接失效。
- 未验证用户仍可登录核心功能，但未验证邮箱不能用于找回密码。
- 忘记密码只向已验证邮箱发送重置链接；链接 1 小时有效、单次使用，重置后全部旧会话失效。
- 账户中心显示未添加、待验证、已验证状态，支持添加、修改和重发验证邮件。
- Passkey、Google/GitHub 登录不在本轮范围。

## 必需环境变量

认证服务 `services/go-user-system` 读取：

```text
SMTP_HOST=
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM=
SMTP_TLS_MODE=starttls
AUTH_PUBLIC_BASE_URL=https://your-knowtrace-domain.example
```

`SMTP_TLS_MODE` 支持 `starttls`、`tls`、`none`。`AUTH_PUBLIC_BASE_URL` 是用户打开 KnowTrace 的公开地址，不是认证服务地址。真实 SMTP 密码只填部署平台 Secret，不写入仓库或聊天。

根 Compose 使用带 `AUTH_` 前缀的对应变量：`AUTH_SMTP_HOST`、`AUTH_SMTP_PORT`、`AUTH_SMTP_USERNAME`、`AUTH_SMTP_PASSWORD`、`AUTH_SMTP_FROM`、`AUTH_SMTP_TLS_MODE`，以及 `AUTH_PUBLIC_BASE_URL`。

未配置 SMTP 时，注册和邮箱修改仍保存账号/邮箱，但界面明确显示验证邮件未发送；忘记密码接口返回邮件服务未配置，不伪造发送成功。

## 生产部署顺序

1. 备份认证数据库。
2. 先对生产认证 PostgreSQL 执行 `services/go-user-system/migrations/00007_add_email_auth.sql`，或用新版认证镜像运行 `migrate up`。不要先部署新版认证代码再补 migration；新代码查询 `users.email`，缺列会影响登录和当前用户查询。
3. 在 Render 认证服务配置 SMTP 与 `AUTH_PUBLIC_BASE_URL` Secret/环境变量。
4. 部署内嵌 `services/go-user-system` 认证服务，确认 `/readyz` 为 200，并用旧用户名账号验证仍可登录。
5. 再部署 KnowTrace 前端。前端注册页要求邮箱；若前端先于认证后端上线，旧后端会忽略邮箱，形成假保存。
6. 用测试邮箱完成注册、验证、邮箱登录、忘记密码、重置后旧会话失效的端到端检查。

## 回滚边界

- 前端可先回滚；已写入的邮箱和 token 数据保留不会影响旧用户名登录。
- 认证服务回滚到旧版前，不要删除 `email`、`email_verified_at` 或 `auth_email_tokens`，否则再次升级会丢失验证状态。
- migration 的 Down 只用于确认不再需要邮箱数据时的人工回滚，不应作为常规部署回滚步骤。
