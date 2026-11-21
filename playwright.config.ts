import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e-ui",
  globalSetup: "./e2e-ui/global-setup.ts",
  timeout: 60_000,
  // 页面要等接口返回才出现的断言:默认 5 秒在机器忙时不够(只影响失败多久报出来,不拖慢通过的用例)
  expect: { timeout: 15_000 },
  // 所有 worker 打同一个本地服务和同一个库:全核并行时互相抢,页面超时比测出的问题还多。
  // 默认 2 个;要改用 OWA_E2E_WORKERS
  workers: Number(process.env.OWA_E2E_WORKERS) || 2,
  retries: 0,
  use: {
    baseURL: process.env.OWA_E2E_BASE_URL ?? "http://localhost:5678",
    headless: true,
    channel: "chromium",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
