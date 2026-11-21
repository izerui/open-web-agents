// 浏览器测试前置:全新的库里还没有默认模型时建一套测试用的(见 e2e/seed-models.ts)。
// 只有给了测试库地址(OWA_E2E_DATABASE_URL)才做 —— 打别人的服务时不往里写东西。
import { seedModels } from "../e2e/seed-models";

export default async function globalSetup(): Promise<void> {
  if (!process.env.OWA_E2E_DATABASE_URL) return;
  const r = await seedModels();
  if (r === "seeded") console.log("[e2e-ui] 已建测试默认模型");
}
