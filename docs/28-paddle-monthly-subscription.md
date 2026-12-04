# Paddle 月订阅接入

## 当前边界

计费集成默认关闭。关闭或配置不完整时，账户中心显示“未启用”及非敏感提示，不展示可点击的支付入口。记录、搜索与数据导出不受订阅状态限制。代码集成不等于 Paddle 账号已审核、默认支付链接已获批准或已经能够收款。

Paddle Billing 作为 Merchant of Record。服务端仅把 Paddle 后台配置的月价 ID 发起交易；不在应用内设定或承诺金额。页面文案为“月订阅，价格与税费在结账页确认”。

## Paddle 后台准备

1. 完成 Paddle 商户注册与审核，核实中国大陆所有者的资格、结算与税务资料，以及当地合规要求。未获审核前不要启用生产配置。
2. 在 Paddle 创建产品及月度 recurring price，复制 price ID；完成并提交默认支付链接（default payment link）审批。具体价格、税费与退款政策由所有者确认并在 Paddle 后台设置。
3. 创建 webhook destination，URL 为 `https://<应用域名>/api/billing/paddle/webhook`；订阅 `subscription.created`、`subscription.updated` 及所有其他 `subscription.*` 生命周期事件。保存 destination 的 signing secret，仅写入服务端密钥管理。
4. 先用 sandbox API key、sandbox webhook secret 和 sandbox 月价完整走通结账、订阅更新、续费/取消和客户门户。沙盒与生产 key、price ID、secret 不可混用。

## 环境变量

```dotenv
BILLING_ENABLED=false
PADDLE_ENVIRONMENT=sandbox
PADDLE_API_KEY=
PADDLE_WEBHOOK_SECRET=
PADDLE_MONTHLY_PRICE_ID=
```

生产环境将 `PADDLE_ENVIRONMENT=production`，并填入生产环境各自的秘密与 Price ID；核对后才设 `BILLING_ENABLED=true`。缺少任一必填值或环境不受支持时，模块安全禁用。API key 与 webhook secret 仅服务端读取，不写入浏览器、日志或错误响应。

## Webhook 与权益

Webhook 使用原始请求体及 `Paddle-Signature`（`ts=...;h1=...`）做 HMAC-SHA256 验签，时间戳容差为 5 分钟。event ID 唯一去重；旧的 `occurred_at` 不覆盖新状态。只保存事件 ID、事件类型和时间，不保存完整 payload。 actor 必须来自同一订阅/客户的既有映射，或校验为 `go-user:<数字 ID>` 的 Paddle `custom_data.actor_id`；无法映射时只记录去重标记并忽略，不能猜测归属。

仅当 subscription 的 item 中包含 `PADDLE_MONTHLY_PRICE_ID` 时可能授予权益。`trialing`、`active`、`past_due` 有权益；`paused`、`canceled` 无权益。已安排的取消在 `effective_at` 前保留权益；`past_due` 在 Paddle 重试期间保留权益，状态转为 `paused` 或 `canceled` 后撤销。退款/争议目前没有独立退款判定或按比例折算，所有者需在 Paddle 后台与支持流程处理；退款不应被解释为自动恢复权益。取消通过 Paddle 客户门户进行，Webhook 同步最终状态。

## 账户区

登录用户在账户中心查看免费/月订阅状态、计费周期/取消生效日期及 past-due 提醒。服务端按当前账户生成交易，成功后跳转 Paddle 托管结账页。已关联 Paddle customer 的用户可打开一次性客户门户管理取消、付款方式和发票；门户链接不持久化或记录。没有 customer 时提示先完成订阅。核心记录、搜索和导出始终不锁在付费墙后。

## 上线前所有者待办

- 确认产品、月价、退款/取消政策及用户支持流程。
- 完成 Paddle 商户审核、默认支付链接审批、税务与结算信息核验。
- 配置独立沙盒和生产密钥、价格 ID、webhook secret，并完成沙盒端到端验收。
- 确认 webhook destination 可公网访问，订阅事件覆盖所有生命周期事件，并验证重试/恢复流程。
- 部署迁移 `0022_paddle_monthly_billing.sql` 后，在 Paddle 沙盒验证新订阅、重放/乱序事件、其他 price、取消和门户；再单独审批生产启用。
- 代码集成不构成账号审批或收款能力证明；未完成以上事项时保持默认禁用。
