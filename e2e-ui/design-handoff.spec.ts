import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { fundTestAccount, newAdmin } from "../e2e/client";
import { passDraftEval } from "./eval-gate";

test("从工作室继续设计，并核对作者与市场用户看到的待审版本", async ({
  context,
  browser,
  page,
  baseURL,
}, info) => {
  test.skip(!process.env.OWA_E2E_DATABASE_URL, "需要带模型配置的测试库");
  test.setTimeout(120000);
  const name = `报销审核-${randomUUID().slice(0, 8)}`;
  const customer = await browser.newContext({ baseURL });
  const { admin, restore } = await newAdmin("handoff");
  const api = context.request;
  try {
    for (const [role, ctx] of [
      ["owner", context],
      ["reader", customer],
    ] as const) {
      const r = await ctx.request.post("/api/auth", {
        data: {
          action: "register",
          email: `${role}-${name.slice(-8)}@example.test`,
          password: "e2e-password-123456",
        },
      });
      expect(r.ok()).toBeTruthy();
      await fundTestAccount((await r.json()).user.id, 10000n);
    }
    const rule = (limit: number) => `单笔超过 ${limit} 元需要主管审批。`;
    const created = await api.post("/api/agents", {
      data: {
        name,
        config: {
          model: "sonnet",
          systemPrompt: rule(10000),
          variables: [{ name: "EXPENSE_KEY", required: true, secret: true }],
        },
      },
    });
    expect(created.status()).toBe(201);
    const id = (await created.json()).agent.id;
    const base = `/api/agents/${id}`;
    const start = await api.post("/api/agents/design", { data: { agentId: id } });
    const sid = (await start.json()).sessionId;
    const design = `/api/agents/design/${sid}`;
    const v = await (await api.get(design)).json();
    expect(
      (
        await api.patch(design, {
          data: { revision: v.revision, draft: { ...v.draft, systemPrompt: rule(8000) } },
        })
      ).ok(),
    ).toBeTruthy();
    await page.goto("/agents");
    await page.getByRole("button", { name: `打开 ${name}`, exact: true }).click();
    const ruleChange = page
      .locator("div.border-b")
      .filter({ hasText: rule(8000) })
      .filter({ has: page.getByRole("button", { name: "应用到草稿", exact: true }) });
    await ruleChange.last().getByRole("button", { name: "应用到草稿", exact: true }).click();
    await expect(page.getByRole("button", { name: "试聊一条" })).toBeVisible();
    await page.close();
    const resumed = await context.newPage();
    await resumed.goto("/agents");
    await resumed.getByRole("button", { name: `打开 ${name}`, exact: true }).click();
    await resumed.getByRole("button", { name: "去试聊", exact: true }).click();
    await expect(resumed.getByPlaceholder(/用草稿问一句/)).toBeVisible();
    await passDraftEval(api, id);
    expect((await api.post(`${base}/versions`, { data: { note: rule(8000) } })).status()).toBe(201);
    expect(
      (await admin.patch(`/api/market/${id}`, { listed: true, category: "research" })).status,
    ).toBe(200);
    expect(
      (
        await api.post("/api/agents", {
          data: { id, name, config: { model: "sonnet", systemPrompt: rule(5000) } },
        })
      ).status(),
    ).toBe(201);
    await passDraftEval(api, id);
    expect((await api.post(`${base}/versions`, { data: { note: rule(5000) } })).status()).toBe(201);
    expect((await api.post(`${base}/listing-request`, { data: {} })).status()).toBe(201);
    const market = await customer.newPage();
    for (const width of [1440, 390]) {
      for (const p of [resumed, market]) await p.setViewportSize({ width, height: 900 });
      await resumed.goto(`/agents/${id}?stage=publish`);
      const pending = resumed.getByText("等待市场审核", { exact: true }).locator("..");
      await expect(pending).toContainText("v2");
      await expect(pending).toContainText(rule(5000));
      const active = resumed.getByText("市场正在使用", { exact: true }).locator("..");
      await expect(active).toContainText("v1");
      await expect(active).toContainText(rule(8000));
      await pending.scrollIntoViewIfNeeded();
      await resumed.screenshot({ path: info.outputPath(`owner-${width}.png`) });
      await market.goto(`/market/${id}`);
      await expect(market.getByText("已发布 v1", { exact: true })).toBeVisible();
      await expect(market.getByText(rule(5000), { exact: true })).toHaveCount(0);
      await market.screenshot({ path: info.outputPath(`market-${width}.png`) });
      for (const p of [resumed, market])
        expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        );
    }
    await market.getByRole("link", { name: "API 接入" }).click();
    await expect(market.getByText(/默认调用审核通过的市场版 v1/)).toBeVisible();
    await market.getByRole("button", { name: "填写变量" }).click();
    await market.getByPlaceholder("输入密钥").fill("receipt-test-value");
    await market.getByRole("button", { name: "保存", exact: true }).click();
    await market.reload();
    await expect(market.getByText(/EXPENSE_KEY（已隐藏）/)).toBeVisible();
    await market.getByRole("link", { name: "去 API Key 页签发" }).click();
    await expect(market.getByLabel("限定智能体")).toHaveValue(id);
    await market.getByLabel("用途备注").fill("报销系统对接");
    await market
      .getByRole("region", { name: "签发新 Key" })
      .getByRole("button", { name: "签发 Key", exact: true })
      .click();
    const back = market.getByRole("link", { name: `查看「${name}」的接入说明` });
    await expect(back).toBeVisible();
    await back.click();
    await expect(market.getByText(/默认调用审核通过的市场版 v1/)).toBeVisible();
  } finally {
    await customer.close();
    await restore();
  }
});
