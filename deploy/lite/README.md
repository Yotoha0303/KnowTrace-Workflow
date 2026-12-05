# KnowTrace-Workflow 自托管轻量版

- 编排文件：[`compose.lite.yaml`](../../compose.lite.yaml)
- 运维入口：[`scripts/self-host.sh`](../../scripts/self-host.sh)
- 完整说明：[`docs/30-self-hosting-and-upgrade.md`](../../docs/30-self-hosting-and-upgrade.md)

轻量版由 PostgreSQL、Redis、Go 认证服务和 Next.js 应用组成。首次安装必须由部署者在环境中提供管理员用户名和密码；仓库不提供默认管理员凭据，注册默认关闭，应用默认只绑定回环地址。

```bash
KNOWTRACE_ADMIN_USERNAME='<choose-a-username>' \
KNOWTRACE_ADMIN_PASSWORD='<choose-a-strong-password>' \
./scripts/self-host.sh install
./scripts/self-host.sh status
```

不要把真实密码写入仓库、Issue 或聊天记录。公网访问应放在 HTTPS 反向代理之后，并按完整说明设置安全 Cookie 与公开访问地址。
