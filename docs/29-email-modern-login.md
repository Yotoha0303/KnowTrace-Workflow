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

认证服务 `services/go-user-system` 支持四种发信方式。Render Free 会封 SMTP 的 25/465/587 出站端口，必须使用 Resend、SendGrid 或 Brevo 的 HTTPS API（443）；SMTP 只保留给付费 Render 或自托管环境。

Resend（生产需先验证自有域名；不要把 `onboarding@resend.dev` 当生产发件人，它只能用于给账号本人测试）：

```text
EMAIL_PROVIDER=resend
EMAIL_API_KEY=
EMAIL_FROM=KnowTrace <no-reply@your-verified-domain.example>
AUTH_PUBLIC_BASE_URL=https://your-knowtrace-domain.example
```

SendGrid（需 verified sender 或已验证域名）：

```text
EMAIL_PROVIDER=sendgrid
EMAIL_API_KEY=
EMAIL_FROM=KnowTrace <no-reply@your-verified-domain.example>
AUTH_PUBLIC_BASE_URL=https://your-knowtrace-domain.example
```

Brevo（需先在 Brevo 注册并验证发件人；使用已认证域名时，`EMAIL_FROM` 的域名必须与认证域名一致）：

```text
EMAIL_PROVIDER=brevo
EMAIL_API_KEY=<secret>
EMAIL_FROM=KnowTrace <no-reply@your-verified-domain.example>
AUTH_PUBLIC_BASE_URL=https://your-knowtrace-domain.example
```

付费 Render / 自托管 SMTP：

```text
EMAIL_PROVIDER=smtp
EMAIL_FROM=KnowTrace <no-reply@your-domain.example>
SMTP_HOST=
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM=
SMTP_TLS_MODE=starttls
AUTH_PUBLIC_BASE_URL=https://your-knowtrace-domain.example
```

兼容旧配置：未设置 `EMAIL_PROVIDER` 但设置了 `SMTP_*` 时按 SMTP 处理；`EMAIL_FROM` 优先于 `SMTP_FROM`。`SMTP_TLS_MODE` 支持 `starttls`、`tls`、`none`。`AUTH_PUBLIC_BASE_URL` 是用户打开 KnowTrace 的公开地址，不是认证服务地址。API key 和 SMTP 密码只填 Render Secret/环境变量，不写入仓库或聊天。

根 Compose 使用带 `AUTH_` 前缀的对应变量：`AUTH_EMAIL_PROVIDER`、`AUTH_EMAIL_API_KEY`、`AUTH_EMAIL_FROM`、`AUTH_SMTP_HOST`、`AUTH_SMTP_PORT`、`AUTH_SMTP_USERNAME`、`AUTH_SMTP_PASSWORD`、`AUTH_SMTP_FROM`、`AUTH_SMTP_TLS_MODE`，以及 `AUTH_PUBLIC_BASE_URL`。

完全未配置发信 provider 时，注册和邮箱修改仍保存账号/邮箱，但界面明确显示验证邮件未发送；忘记密码接口返回邮件服务未配置，不伪造发送成功。已指定 provider 但缺少必填项时，认证进程在配置校验阶段拒绝启动。

## 生产部署顺序

1. 备份认证数据库。
2. 先对生产认证 PostgreSQL 执行 `services/go-user-system/migrations/00007_add_email_auth.sql`，或用新版认证镜像运行 `migrate up`。不要先部署新版认证代码再补 migration；新代码查询 `users.email`，缺列会影响登录和当前用户查询。
3. 在 Render Free 认证服务配置 `EMAIL_PROVIDER=resend`、`sendgrid` 或 `brevo`，以及 `EMAIL_API_KEY`、`EMAIL_FROM` 与 `AUTH_PUBLIC_BASE_URL` Secret/环境变量；不要在 Free 上配置 SMTP 发信。
4. 部署内嵌 `services/go-user-system` 认证服务，确认 `/readyz` 为 200，并用旧用户名账号验证仍可登录。
5. 再部署 KnowTrace 前端。前端注册页要求邮箱；若前端先于认证后端上线，旧后端会忽略邮箱，形成假保存。
6. 用测试邮箱完成注册、验证、邮箱登录、忘记密码、重置后旧会话失效的端到端检查。

## 回滚边界

- 前端可先回滚；已写入的邮箱和 token 数据保留不会影响旧用户名登录。
- 认证服务回滚到旧版前，不要删除 `email`、`email_verified_at` 或 `auth_email_tokens`，否则再次升级会丢失验证状态。
- migration 的 Down 只用于确认不再需要邮箱数据时的人工回滚，不应作为常规部署回滚步骤。

## Issue #108：离线排查与交接

本节记录 Issue #108 的离线排查方法；生产部署提交与真实投递结果以部署记录和 Issue 更新为准。下面的次序是排查优先级，不代表已证实的生产发生概率。

| 次序 | 候选原因 | 已有证据与边界 | 可证伪检查 |
| --- | --- | --- | --- |
| 1 | Render 仍运行旧提交或构建了其他目录 | 本地含 Brevo 及失败日志；`/readyz` 仅检查数据库和认证状态存储，不检查邮件或提交 | 核对实际服务的仓库、Live 部署提交、Root Directory、Dockerfile Path、构建上下文；与准备发布的审核后提交对应 |
| 2 | 配置未进入当前认证进程 | 平台变量截图不能证明旧进程已重启；Lite 的三项 `EMAIL_*` 传递确实缺失，已补齐；直接 Render Docker 部署不使用 Lite Compose | 新进程应出现 `email configuration`，`email.provider=brevo`，`configured/api_key_present/from_present/public_base_url_present` 全为 true |
| 3 | Brevo 拒绝鉴权、IP、发件人或参数 | 用户观察到发送失败且 Transactional Logs 为 0；当前源码的注册 `failed` 表示邮件调用返回错误，但尚无生产 HTTP 状态证据 | 从同一次重发取得安全状态字段，再按下表区分；不能用 0 条邮件日志推出“没有发出 HTTP 请求” |
| 4 | DNS、TLS、连接或超时失败 | API 客户端默认 10 秒；仓库 HTTP 请求期限为 5 秒，调用继承上下文，可能先被外层取消；生产实际期限未知 | `category=network/timeout/canceled` 且 `http_status=0` 表示没有取得 HTTP 响应，不应归因于 sender 或 API key |
| 5 | 旧 SMTP 配置或 From 优先级 | 旧代码在 API 模式也解析无效 `SMTP_PORT`，导致启动失败；SMTP 构造器还会错误优先采用 `SMTP_FROM`。二者均已复现并修复 | 如果最新进程 ready 且 provider=brevo，这两项不足以解释该进程的逐次 Brevo 失败；From 优先级修复只改变 SMTP 冲突配置 |

已核对的请求契约：`POST /v3/smtp/email`，`api-key` 鉴权，JSON Content-Type/Accept，`sender.email/name`、`to[].email`、`subject`、`textContent`。Brevo 官方发送指南明确支持纯文本邮件，无需为了这次故障改成 HTML。provider 和 key 的首尾空白、provider 大小写、显示名称格式的 From 均有本地测试。显式 API provider 优先于旧 SMTP 变量，`EMAIL_FROM` 优先于 `SMTP_FROM`。

配置加载顺序为进程环境变量 → 环境覆盖 YAML → 默认值和校验。`godotenv.Load` 只补充缺失变量；本轮未读取真实 `.env`。API provider 要求 `AUTH_PUBLIC_BASE_URL` 为有效 HTTP(S) 地址，无凭据、查询或片段；它应是用户访问的 KnowTrace 前端地址。误填一个语法合法的认证服务地址会生成错误回跳地址，但本身不阻止 Brevo 接收请求。缺失或非法地址会导致新版服务启动校验失败。

修复后的失败日志保留 `email delivery failed`，将 `error` 改为安全字段组：

| 字段 | 含义 |
| --- | --- |
| `purpose` | 内部邮件用途 |
| `error.provider` | 已知 provider 名称 |
| `error.category` | `http`、`network`、`timeout`、`canceled` 等内部固定分类 |
| `error.http_status` | HTTP 状态码；没有响应时为 0 |
| `error.provider_code` | 白名单 Brevo 错误码，缺失或非白名单值为 `unknown` |

不记录 provider message、响应体、底层异常文本、地址、key、收件人、邮件正文或 token。SMTP/未知实现的任意错误仅记录 `category=unknown`。非 2xx 状态不会被当成成功，重定向被拒绝，避免 `api-key` 被转发或跳转页被误认成邮件发送成功。成功的 API 接收仍不代表最终投递成功。

| 观察结果 | Lin 在平台核对的最小信息 |
| --- | --- |
| 没有新版启动摘要，或运行提交不匹配 | Render Live 提交、部署成功状态、实际源码仓库与构建路径；先确认版本再推断配置 |
| `configured=false`，或 provider 不是 `brevo` | 四项邮件变量是否设置在认证服务上，以及设置后是否已成功重启；只反馈变量存在性和 provider，不提供值 |
| HTTP 401，常见 `unauthorized` | 轮换后的 API key 是否用于当前部署；再检查 Brevo Authorized IPs 是否开启，Render 出站 IP 是否命中允许范围。401 本身不能区分 key 与 IP |
| HTTP 400，`invalid_parameter/missing_parameter` | `EMAIL_FROM` 对应 sender 的 Verified/Active 状态、域名 Authenticated 状态；若均正确，再由 Lin 本地查看 provider message 的类别是否指向 sender 或其他 payload 字段，仅反馈类别 |
| HTTP 403，`permission_denied` | Transactional 权限、账号限制和 Authorized IPs；不能单凭 403 断言发件人未验证 |
| HTTP 429 或 5xx | 限流/额度或服务端故障；避免反复点重发消耗验证邮件次数 |
| `network/timeout/canceled`，无 HTTP 状态 | Render 出站 HTTPS 及请求期限；只反馈失败类别和时间，不发送原始网络异常 |
| API 已接收但仍未收到 | 在相同 Brevo 账号和时间范围检查 Transactional Logs 中的 accepted/delivered/blocked 等结果，以及 sender 状态；不要提供验证链接或邮件正文 |

需要 Lin 提供的第一轮最小证据：Render Live 部署提交及成功状态；同一次重发的 `email delivery failed` HTTP 状态（旧版只摘录数字，新版加上述安全字段）；对应域名 Authenticated 和 sender Verified/Active 状态。只有需要进一步区分 401/403 时，补充 Authorized IPs 开关和“当前出口是否命中”的布尔结果，不需要发送 key 或完整 IP 清单。

内嵌 PostgreSQL 认证服务的 Dockerfile 必须以 `services/go-user-system` 为上下文；推荐 Render Root Directory 为该目录、Dockerfile Path 为 `./Dockerfile`、Docker Context 为 `.`。Dockerfile 会复制当前上下文源码并构建 `./cmd`，运行镜像含 CA 证书且不复制真实 `.env`。仓库根 Dockerfile 属于前端。独立 MySQL 目录的等价补丁仅供该版本验收，不能作为生产 PostgreSQL 服务的替代部署。

已有 `/version` 和 `server starting` 日志可查看 build commit，但 Dockerfile 的 `COMMIT` 默认值为 `unknown`，不能据此证明具体版本。只有构建时正确注入提交值，才可交叉验证运行提交；否则以 Render 实际 Live 部署及构建记录为准。`/readyz=200` 既不能证明最新提交，也不能证明邮件服务可用。

本轮验证：

- 两份代码的 `go test -race -count=1 ./config ./internal/mailer ./internal/service ./cmd ./router` 通过。运行于仅复制 Go 源码的临时目录，清空环境变量、禁用外网；HTTP 请求只到本地模拟服务或测试 Transport。没有连接真实数据库，数据库集成测试按其既有规则跳过。
- 新增回归涵盖配置覆盖、API 模式的 SMTP 隔离、From 优先级、401/400/403/429/500、安全错误码、网络/超时/取消、重定向和服务日志脱敏；原有正向 Brevo payload 测试增强了 HTTP 方法、Accept 和空白/大小写检查。
- 将新增用例应用到修复前源码，SMTP 干扰、From 优先级、重定向和服务日志脱敏均按预期失败。
- `python3 scripts/test-email-compose.py` 检查两份根 Compose；旧 Lite 文件作为负例返回非零。脚本使用 `/dev/null` 作为环境文件并禁用插值，不输出实际配置值或启动容器。
- 两个仓库的 `git diff --check` 通过；`make lint-governance` 因本机缺少 Semgrep 返回非零，未将治理检查标为通过。

这些是代码与回归证据，不构成生产邮件恢复证明。真实重发前须轮换已暴露的旧 key，并在部署成功后用受控测试邮箱核对 API 接收、Transactional Logs、收件及验证完成；真实重发还受现有每小时 5 次验证邮件限额约束。

已读取的公开参考：

- Brevo 发送指南：`https://developers.brevo.com/docs/send-a-transactional-email`
- Brevo 鉴权指南：`https://developers.brevo.com/docs/api-key-authentication`
- Brevo IP 限制说明：`https://developers.brevo.com/docs/ip-security`
- Render Docker 构建说明：`https://render.com/docs/docker`

发送指南明确支持 `textContent`；旧 SDK 的 HTML 必填注释不能单独作为改写 payload 的依据。IP 限制说明确认即使 key 有效，未授权出口也会被拒绝，但未承诺固定 HTTP 状态，因此不能只凭 401/403 判定 IP 根因。上述官方契约不能代替实际账号和部署证据。
