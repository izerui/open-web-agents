// 端到端测试前置:平台还没配默认模型时,建一个测试提供者与测试模型,把 sonnet / opus / haiku / fable 都指向它。
//
// 【为什么要有】模型只能在「管理 → 模型与提供者」里配(见 7b80444,不再从环境变量收编),
// 而用例大多拿 model: "sonnet" 建智能体。全新的库里没有这些别名,建智能体直接 400「模型不存在」——
// 之前能过只是因为测试库里留着早年配过的默认模型;重置测试库或在 CI 的新库上跑就全挂。
// 已经配好且能用的不动;配了但用不了的(比如单元测试留下指向假模型的别名)覆盖掉。
// 只走管理接口,不直接写表,跟着校验规则走。
//
// 用法:OWA_E2E_BASE_URL=… OWA_E2E_DATABASE_URL=… npx tsx e2e/seed-models.ts
// (scripts/e2e.sh 起好服务后自动跑;浏览器测试由 e2e-ui/global-setup.ts 调用)

import { BASE, newAdmin } from "./client";

type Overview = {
  providers: {
    id: string;
    name: string;
    enabled: boolean;
    hasKey: boolean;
    endpoints: { llm?: { baseUrl?: string } };
  }[];
  aliases: {
    providerId: string;
    fable: string;
    opus: string;
    sonnet: string;
    haiku: string;
    version: number;
  } | null;
};
/** 本脚本建的测试提供者的名字前缀 */
const SEEDED = "端到端测试提供者";

type ModelRow = { id: string; kind: string; enabled: boolean; providerId?: string };

/** 现有的默认模型真的能用:别名都指向该提供者下已启用的文本模型,提供者启用、有文本端点和密钥 */
function usable(o: Overview, models: ModelRow[]): boolean {
  const a = o.aliases;
  if (!a) return false;
  const p = o.providers.find((x) => x.id === a.providerId);
  const baseUrl = p?.endpoints.llm?.baseUrl;
  if (!p?.enabled || !p.hasKey || !baseUrl) return false;
  // 之前建的测试提供者指向当时那个测试服务;换了端口就连不上(连接被拒会反复重试),重建一套
  if (p.name.startsWith(SEEDED) && new URL(baseUrl).origin !== new URL(BASE).origin) return false;
  return [a.fable, a.opus, a.sonnet, a.haiku].every((id) =>
    models.some((m) => m.id === id && m.kind === "llm" && m.enabled && m.providerId === p.id),
  );
}

export async function seedModels(): Promise<"seeded" | "existing"> {
  const { admin, restore } = await newAdmin("seed-models");
  try {
    // 只看「有没有记录」不够:单元测试会往同一个测试库写指向假模型的别名
    const overview = (await admin.get<Overview>("/api/admin/providers")).body;
    const models = (await admin.get<{ models: ModelRow[] }>("/api/admin/models")).body.models;
    if (usable(overview, models)) return "existing";
    const tag = Date.now().toString(36);
    const p = await admin.post<{ provider?: { id: string } }>("/api/admin/providers", {
      // 要有文本端点才算「已配置」:受理时才会正常绑定模型、走余额与额度检查(没有端点的话受理照常
      // 放行、执行时才失败,额度类用例就测不到)。
      // 端点指向测试服务自己的一个不存在的路径:请求立刻拿到 404,SDK 对 4xx 不重试,运行马上如实失败,
      // 也不会打到真实模型。(曾指向本机一个没人监听的端口:连接被拒 SDK 会反复重试,运行挂好几分钟,
      // 占住 worker 的并发,后面的运行全排队超时)
      definition: {
        name: `${SEEDED}-${tag}`,
        enabled: true,
        endpoints: {
          llm: { protocol: "anthropic", baseUrl: new URL("/__e2e_no_model", BASE).href },
        },
      },
      apiKey: `sk-e2e-${tag}`,
    });
    const providerId = p.body.provider?.id;
    if (!providerId) throw new Error(`建测试提供者失败(${p.status}):${JSON.stringify(p.body)}`);
    const m = await admin.post<{ model?: { id: string } }>("/api/admin/models", {
      definition: {
        name: `端到端测试模型-${tag}`,
        kind: "llm",
        modelId: `e2e-model-${tag}`,
        enabled: true,
        acceptsImages: true,
        providerId,
        markupBp: 1000,
        costRates: [
          { meter: "input_token", units: "1000000", microCredits: "2100000000" },
          { meter: "output_token", units: "1000000", microCredits: "10500000000" },
          { meter: "cache_read_token", units: "1000000", microCredits: "0" },
          { meter: "cache_write_token", units: "1000000", microCredits: "0" },
        ],
        rates: [],
      },
    });
    const modelId = m.body.model?.id;
    if (!modelId) throw new Error(`建测试模型失败(${m.status}):${JSON.stringify(m.body)}`);
    const a = await admin.put("/api/admin/model-aliases", {
      // 已有(但用不了)的别名按当前版本覆盖
      expectedVersion: overview.aliases?.version ?? null,
      providerId,
      fable: modelId,
      opus: modelId,
      sonnet: modelId,
      haiku: modelId,
    });
    if (a.status !== 200) {
      throw new Error(`设默认模型失败(${a.status}):${JSON.stringify(a.body)}`);
    }
    return "seeded";
  } finally {
    await restore();
  }
}

// 直接运行时执行(被 import 时不执行)
if (process.argv[1]?.endsWith("seed-models.ts")) {
  seedModels().then(
    (r) => console.log(r === "seeded" ? "[e2e] 已建测试默认模型" : "[e2e] 默认模型已配置,跳过"),
    (err) => {
      console.error(`[e2e] 建测试默认模型失败:${err instanceof Error ? err.message : err}`);
      process.exit(1);
    },
  );
}
