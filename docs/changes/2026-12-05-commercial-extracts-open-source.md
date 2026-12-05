# 商业版通用内容提取到开源版的本地准备

## 变动范围

- 新增 Semgrep anti-handcrafting 治理规则与 `make lint-governance`。
- 新增经逐条核对的 `.gitleaksignore` 相对路径指纹。
- 新增自托管、升级/回滚与本地 AI 网关说明，并接入文档索引。
- 新增通用自托管运维、离线镜像导出与脚本自检。
- 收紧 `compose.lite.yaml` 与轻量部署入口的默认安全边界。

## 依据

商业版快照中可复用的价值主要是治理、文档和运维方法；其许可证、销售定位、默认凭据、默认开放注册和旧端口不适合 Apache-2.0 开源版。当前开源版已有 `compose.lite.yaml`，因此不复制商业 Compose，而是在现有轻量编排上适配。

## 改动方案

1. 只保留通用治理、用户/升级文档、AI 网关说明、自托管备份/回滚和离线镜像方法。
2. 脚本只从部署环境读取管理员凭据；缺失时失败，不生成或恢复默认账号密码。
3. 轻量编排的数据库、JWT、Redis 和管理员凭据改为必填环境变量；注册默认关闭；应用默认只绑定回环地址。
4. 文档按当前端口、邮箱登录、云端/本地 AI 模式和自定义 API 安全边界重写，不沿用旧快照说法。

## 验收（可判定）

- `bash -n scripts/self-host.sh scripts/export-offline-images.sh scripts/test-self-host.sh deploy/lite/run-lite.sh`
- `bash scripts/test-self-host.sh` 覆盖备份成功、损坏备份拒绝、备份失败、非法回滚、缺失配置和离线导出清单。
- 使用占位环境变量执行 `docker compose -f compose.lite.yaml config -q`。
- 检查新增/修改 Markdown 的相对链接均存在。
- `git diff --check` 通过。
- 敏感信息扫描不发现新增真实密钥、默认管理员凭据、商业 EULA 或旧商业端口默认值。

## 回滚

本分支不合并 `main`、不 push。放弃准备成果时删除本地分支即可；若将来合并后需回滚，恢复合并前提交，并保留已生成的部署环境文件与数据库备份，不自动删除数据卷。

## 边界

- 不替换 Apache-2.0 `LICENSE`。
- 不带入企业商业版定位、销售话术、默认管理员凭据、敏感默认值、默认开放注册、商业端口或本地配置。
- 不修改生产 migration、SMTP 或线上部署。
- 不宣称离线包已在隔离机器完成真实恢复；合并前仍需隔离环境演练。

## 执行结果

本地准备已完成，未合并 `main`，未 push 提取分支。

### 保留并适配

- Semgrep anti-handcrafting 规则与 `make lint-governance`；缺少 Semgrep 时明确失败。
- `.gitleaksignore` 改为相对路径指纹，并逐条核对当前 CI/测试占位符。
- 用户、升级/回滚、备份和本地 AI 网关说明合并适配为 `docs/30-self-hosting-and-upgrade.md`，接入现有文档索引。
- 商业部署脚本的并发锁、原子备份、校验和与版本化回滚方法适配为 `scripts/self-host.sh`，目标改为现有 `compose.lite.yaml`。
- 离线镜像导出改为真实执行 `docker save`，生成镜像清单、加载脚本和 SHA-256 清单。
- 轻量编排改为凭据必填、注册默认关闭、应用默认回环绑定、Redis 密码必填，并提供稳定的应用/认证镜像变量。

### 明确排除

- 商业 EULA 与 Apache-2.0 `LICENSE` 替换。
- 企业商业版定位、销售话术和旧商业 Compose。
- 默认管理员凭据、敏感默认值、默认开放注册、旧商业端口和本地配置。
- 旧文档中的绝对路径、过时拓扑、默认凭据说明和未经当前代码验证的承诺。

### 验证结果

- 脚本语法检查通过。
- `bash scripts/test-self-host.sh` 通过，覆盖缺失管理员凭据拒绝、环境文件权限、备份与损坏拒绝、备份失败、非法回滚、缺失配置和离线导出清单。
- 使用占位环境变量的 `docker compose -f compose.lite.yaml config -q` 通过。
- 本次新增 Markdown 相对链接检查通过；`docs/README.md` 原有仓库外链接不在本次范围。
- `git diff --check` 与敏感标记扫描通过；`LICENSE` 仍为 Apache-2.0。
- 本机未安装 Semgrep，因此未实际运行 Semgrep 规则；Makefile 目标会在缺失时明确失败。

### 合并前待决定

- 是否把 `make lint-governance` 接入 CI，以及 CI 中 Semgrep 的安装/版本固定方式。
- 是否接受轻量编排从公开默认凭据切换为必填环境变量的兼容性变化。
- 在隔离机器上完成离线镜像加载、首次安装、备份恢复和回滚演练后再合并。
