import { notifyAgentCatalogChanged } from "@/lib/agent-catalog";
import { fetchJson } from "@/lib/fetch-json";

/**
 * 克隆一个已上架的智能体到自己名下(与市场「克隆到我的智能体」同一个接口、同一套规则:
 * 只能克隆已上架的,克隆的是审核通过的市场版本与它那一版的资料)。成功后进入它的构建页。
 */
export async function cloneAgent(
  id: string,
): Promise<{ id: string; name: string; variablesToFill: { name: string }[] }> {
  const result = await fetchJson<{
    agent: { id: string; name: string };
    variablesToFill?: { name: string }[];
  }>(`/api/agents/${encodeURIComponent(id)}/clone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  notifyAgentCatalogChanged();
  return { ...result.agent, variablesToFill: result.variablesToFill ?? [] };
}
