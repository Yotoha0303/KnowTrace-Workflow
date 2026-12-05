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

待本地准备完成后填写。
