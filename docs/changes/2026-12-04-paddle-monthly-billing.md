# Paddle 月订阅模块变更前记录

## 变动范围
服务端计费配置与 API、数据库 schema/0022 迁移、账户订阅界面、环境变量示例、单元测试、计费接入文档与索引。

## 依据
需求要求使用 Paddle Billing，默认禁用；无支付凭据，不调用外部服务，不影响记录、搜索与导出。

## 改动方案
实现服务端配置、Paddle transaction/portal client、webhook 原始体验签与事件去重及乱序保护、订阅权益判定、认证用户账户区和持久化最小字段。

## 验收（可判定）
- `pnpm test -- src/features/billing` 状态码 0，涵盖配置禁用、签名/过期、权益、价格、事件顺序。
- `pnpm typecheck`、`pnpm lint`、`pnpm build` 状态码 0；未配置时显示禁用说明。
- 数据库 migration 有唯一 webhook event ID 约束；客户端请求不可传价、actor 或金额。

## 回滚
移除计费路由、账户区块、服务层与环境变量，回退 `0022` 迁移前先确认无需保留的计费记录；本次不执行迁移。

## 边界
不执行部署、迁移、提交、外部 API 请求；不修改 `.claude/`、认证服务与现有业务流程；不新增依赖。
