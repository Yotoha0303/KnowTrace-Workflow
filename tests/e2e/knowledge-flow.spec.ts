import { expect, test } from "@playwright/test";

test("capture → AI review → accepted knowledge structure", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
      console.error("browser console:", message.text());
    }
  });
  page.on("pageerror", (error) => console.error("browser pageerror:", error.message));

  const suffix = Date.now().toString().slice(-6);
  const categoryName = `AI 实践 ${suffix}`;
  const title = `散碎知识整理 ${suffix}`;

  await page.goto("/");
  if (new URL(page.url()).pathname === "/login") {
    const username = process.env.AUTH_E2E_USERNAME;
    const password = process.env.AUTH_E2E_PASSWORD;
    if (!username || !password) {
      throw new Error(
        "authentication is enabled; provide AUTH_E2E_USERNAME and AUTH_E2E_PASSWORD",
      );
    }
    await page.getByLabel("邮箱或用户名", { exact: true }).fill(username);
    await page.getByLabel("密码", { exact: true }).fill(password);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.waitForLoadState("networkidle");
    consoleErrors.length = 0;
  }
  await expect(page.getByRole("heading", { name: "先留下，再慢慢想清楚。" })).toBeVisible();
  await expect(page.locator("[data-nextjs-dialog]")).toHaveCount(0);

  await page.getByLabel("新分类名称").fill(categoryName);
  await expect(page.getByLabel("创建分类")).toBeEnabled({ timeout: 5_000 });
  await page.getByLabel("创建分类").click();
  await expect(page.getByRole("link", { name: new RegExp(categoryName) })).toBeVisible();

  await page.getByText("补充信息（可选）", { exact: true }).click();
  await page.getByPlaceholder("标题可以稍后再补").fill(title);
  await page
    .getByPlaceholder(/输入关键词/)
    .fill("软件；AI接入管理知识库；输入不确定性，输出结构化和系统化的内容");
  await page.locator(".category-picker summary").click();
  await page.getByRole("button", { name: categoryName }).click();
  await page.getByRole("button", { name: "保存", exact: true }).click();

  await expect(page).toHaveURL(/\/captures\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: "整理这条记录" })).toBeVisible();
  await expect(page.getByLabel("处理方式")).toHaveValue("local");
  await expect(page.getByText("数据去向：本地处理，不发送到外部 AI。费用/额度：不产生外部模型费用。")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "AI 配置", exact: true })).toHaveAttribute("href", "/ai-settings");
  await expect(page.getByLabel("OpenAI API Key")).toHaveCount(0);
  await expect(page.getByText(/将整理已保存版本 v\d+/)).toBeVisible();

  // 「原文」正文框的范围限定定位。
  // 为什么不能直接用「原文」这个 label：页面上还有「原文来源摘录（必填）…」——
  // 它的可访问名同样含「原文」，于是按 label 定位在主张面板出现后会命中 2 个元素，
  // Playwright 的 strict mode 直接报错。这个漂移同样是**首次进 CI 才被发现**的。
  const contentField = page
    .locator("label.field")
    .filter({ has: page.locator('span:text-is("原文")') })
    .locator("textarea");
  const savedContent = `${await contentField.inputValue()}\n补充一段需要先保存的内容。`;
  await contentField.fill(savedContent);
  await expect(page.getByText("有未保存修改，AI 暂时不会分析这些内容。")).toBeVisible();
  await page.getByRole("button", { name: /先保存，再整理这条记录/ }).click();
  await expect(page.getByText(/检测到原始记录有未保存修改/)).toBeVisible();
  await expect(page.getByRole("button", { name: "保存修改" })).toBeFocused();
  await page.getByRole("button", { name: "保存修改" }).click();
  await expect(page.getByText("Source record · v2")).toBeVisible();
  await expect(page.locator(".form-saved")).toHaveText("已保存版本 v2");
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: "整理这条记录", exact: true })).toBeEnabled();

  await page.getByRole("button", { name: "整理这条记录", exact: true }).click();
  await expect(page.getByText("等待你的决定")).toBeVisible();
  await expect(page.getByText("这是本地规则生成的演示建议，不包含事实核验。")).toBeVisible();
  await expect(page.locator(".review-options label")).toHaveCount(1);
  await expect(page.locator(".content-suggestion-list label")).toHaveCount(1);
  await page.getByText("查看原文修改建议", { exact: true }).click();
  const comparison = page.locator(".content-comparison-block");
  await expect(comparison.getByRole("heading", { name: "AI 文本替换前后对比" })).toBeVisible();
  await expect(comparison.getByText("0 处替换")).toBeVisible();
  await expect(comparison.getByText("尚未选择文本替换")).toBeVisible();
  await page.locator(".content-suggestion-list input").check();
  await expect(comparison.getByText("1 处替换")).toBeVisible();
  await expect(comparison.getByText("应用当前所选建议")).toBeVisible();
  await expect(comparison.locator("article").nth(0).locator("pre")).toContainText("输入不确定性");
  await expect(comparison.locator("article").nth(1).locator("pre")).toContainText("将不确定输入整理为结构化、系统化内容");
  await page.screenshot({
    fullPage: true,
    path: "test-results/ai-text-comparison.png",
  });

  await page.getByRole("button", { name: /接受当前选择/ }).click();
  await expect(page.getByText("生成一份可审阅的整理建议")).toBeVisible();
  await expect(page.getByLabel("标题")).toHaveValue(title);
  await expect(contentField).toHaveValue(/将不确定输入整理为结构化、系统化内容/);
  await page.locator(".history-list summary").click();
  await expect(page.getByText(/修改后接受/)).toBeVisible();
  await expect(page.getByRole("button", { name: "整体回退这次整理" })).toBeVisible();
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: "整体回退这次整理" })).toBeEnabled();

  await page.getByRole("button", { name: "整体回退这次整理" }).click();
  await expect(page.getByText("恢复采纳前的标题、内容类型、原文和 AI 分类。")).toBeVisible();
  await page.getByRole("button", { name: "确认整体回退" }).click();
  await expect(contentField).toHaveValue(savedContent);
  await page.locator(".history-list summary").click();
  await expect(page.getByText("已整体回退")).toBeVisible();
  await expect(page.getByRole("button", { name: "整体回退这次整理" })).toHaveCount(0);

  await page.screenshot({ fullPage: true, path: "test-results/knowtrace-flow.png" });
  await page.getByRole("link", { name: /返回收集箱/ }).click();
  await expect(page).toHaveURL(/http:\/\/localhost:\d+\/$/);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByRole("heading", { name: title }).click();
  await expect(page).toHaveURL(/\/captures\/[0-9a-f-]+$/);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "永久删除" }).click();
  await expect(page).toHaveURL(/http:\/\/localhost:\d+\/$/);
  await expect(page.getByRole("heading", { name: title })).toHaveCount(0);

  await page.goto("/categories");
  const categoryRow = page.locator(".category-manage-row").filter({
    has: page.getByLabel(`${categoryName}的名称`),
  });
  page.once("dialog", (dialog) => dialog.accept());
  await categoryRow.getByRole("button", { name: "删除" }).click();
  await expect(categoryRow).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
