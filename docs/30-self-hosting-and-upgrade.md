# KnowTrace-Workflow 自托管、升级与本地 AI 网关

本文适用于开源版轻量编排 [`compose.lite.yaml`](../compose.lite.yaml)。它由 PostgreSQL、Redis、Go 认证服务和 Next.js 应用组成，适合个人或小团队在自己控制的机器上运行。

## 1. 安全默认值

- 仓库不提供默认管理员用户名或密码。首次安装必须由部署者通过环境变量提供。
- 注册默认关闭：`AUTH_REGISTRATION_ENABLED=false`。
- 应用默认只绑定 `127.0.0.1:3000`；认证服务默认只绑定 `127.0.0.1:8082`；PostgreSQL 默认只绑定 `127.0.0.1:15432`；Redis 不发布宿主机端口。
- 数据库、JWT、Redis 和管理员凭据没有可用的公开默认值，缺失时 Compose 配置校验失败。
- 生成的 `.env.self-host` 权限为 `600`，且已被 Git 忽略。不要把真实密码或 API Key 写入仓库、Issue 或聊天记录。

## 2. 首次安装

前置条件：Docker、Docker Compose、OpenSSL、`flock`、`gzip` 和 `sha256sum`。

```bash
KNOWTRACE_ADMIN_USERNAME='<choose-a-username>' \
KNOWTRACE_ADMIN_PASSWORD='<choose-a-strong-password>' \
./scripts/self-host.sh install

./scripts/self-host.sh status
curl -fsS http://127.0.0.1:3000/api/health/ready
curl -fsS http://127.0.0.1:8082/readyz
```

`install` 会生成随机数据库、JWT 和 Redis 密钥，构建应用与认证镜像，并按 PostgreSQL/Redis、认证服务、应用的顺序等待健康检查。管理员凭据只写入本地 `.env.self-host`。

日常操作：

```bash
./scripts/self-host.sh start
./scripts/self-host.sh stop
./scripts/self-host.sh status
./scripts/self-host.sh backup
```

备份包含业务库与认证库的逻辑导出、镜像清单和 `SHA256SUMS`。备份目录仍需同步到独立的加密存储；只把备份留在同一块磁盘上不构成灾难恢复。

## 3. 公网访问与邮箱登录

公网部署应把应用放在 HTTPS 反向代理之后，不要直接把回环绑定改成公网监听后裸露服务。启用 HTTPS 后，在 `.env.self-host` 中设置：

```dotenv
AUTH_COOKIE_SECURE=true
AUTH_PUBLIC_BASE_URL=https://knowtrace.example.org
```

邮箱注册、验证和找回密码需要 SMTP。轻量编排读取以下部署环境变量：

```dotenv
AUTH_SMTP_HOST=
AUTH_SMTP_PORT=587
AUTH_SMTP_USERNAME=
AUTH_SMTP_PASSWORD=
AUTH_SMTP_FROM=
AUTH_SMTP_TLS_MODE=starttls
AUTH_PUBLIC_BASE_URL=https://knowtrace.example.org
```

未配置 SMTP 时，系统应明确提示邮件未发送，不能把未验证邮箱当作已验证。生产环境启用前，应使用测试邮箱完整验证注册、验证邮件、邮箱登录、忘记密码和重置后旧会话失效。

## 4. AI 配置与本地网关

轻量编排默认 `AI_DEFAULT_PROVIDER=mock`，不会因为启动服务就自动把知识内容发送给外部模型。部署模式默认为本地模式：

```dotenv
KNOWTRACE_DEPLOYMENT_MODE=local
```

本地模式可使用本机 CC-Switch。云端模式会隐藏并拒绝 CC-Switch，只保留云端直连预设与自定义 API。

自定义 API 的 Base URL 只允许 HTTPS 公网地址，服务端会拒绝 localhost、私网和云元数据地址。因此，不要把 Ollama 的 `http://localhost:11434/v1` 填入自定义 API；这会被安全校验拒绝。

自托管部署者若要通过服务端环境变量接入本机 OpenAI 兼容网关，可在 `.env.self-host` 中显式配置，例如：

```dotenv
AI_DEFAULT_PROVIDER=deepseek
DEEPSEEK_BASE_URL=http://host.docker.internal:11434/v1
DEEPSEEK_MODEL=<local-model-name>
DEEPSEEK_API_KEY=<local-gateway-placeholder-or-key>
```

这条路径绕过浏览器自定义 API 的公网 URL 校验，只应由服务器部署者配置。启用前必须确认网关监听范围、鉴权和数据去向；不要把 Ollama 无鉴权暴露到公网。外部中转线路默认按不可信处理，敏感个人知识不应发送到未确认可信的线路。

## 5. 升级门禁

升级前依次完成：

1. 执行 `./scripts/self-host.sh backup`，并校验备份的 `SHA256SUMS`。
2. 给当前应用和认证镜像打上可识别的回滚标签。
3. 运行类型检查、测试和构建；涉及认证服务时同时运行 Go 测试。
4. 使用现有 `.env.self-host` 执行 Compose 配置校验，确认没有新增必填变量遗漏。
5. 只追加新的数据库迁移，不修改已经执行过的历史迁移。
6. 启动后同时检查应用与认证健康端点，再用测试账号验证登录和核心读写。

PostgreSQL 大版本升级不能直接复用旧数据卷启动新版本。应先做逻辑导出，在隔离环境导入并验证，再切换生产数据卷。

## 6. 回滚

仅应用镜像异常且数据库迁移向后兼容时，可回滚到带版本标签的应用镜像：

```bash
./scripts/self-host.sh rollback registry.example.org/knowtrace-app:v1.2.0
```

脚本会先备份数据库，拒绝 `latest`，并在新镜像启动失败时尝试恢复先前镜像。若升级包含破坏性数据库变更，镜像回滚不够，必须同时恢复升级前数据库备份，并在隔离环境先演练恢复。

## 7. 离线镜像包

先构建或拉取所需镜像，再导出：

```bash
./scripts/export-offline-images.sh ./dist/offline-images
```

导出目录包含镜像归档、镜像清单、`load-images.sh` 和 `SHA256SUMS`。在目标机器上先校验清单，再运行加载脚本。离线包不包含 `.env.self-host`、数据库数据、上传文件或任何部署密钥；这些内容必须通过独立的安全渠道迁移。
