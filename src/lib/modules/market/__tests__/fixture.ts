import { Authorizer } from "@/lib/modules/access/application/authorize";
import type { Grant } from "@/lib/modules/access/domain/grants";
import type { GrantRepo } from "@/lib/modules/access/ports";
import { InMemoryAgentRepo } from "@/lib/modules/agent/adapters/in-memory-agent-repo";
import { InMemoryAgentVersionRepo } from "@/lib/modules/agent/adapters/in-memory-agent-version-repo";
import { UNGATED } from "@/lib/modules/agent/application/__tests__/ungated";
import { AgentReleases } from "@/lib/modules/agent/application/releases";
import { catalogView } from "@/lib/modules/agent/domain/__tests__/model-catalog";
import type { Agent } from "@/lib/modules/agent/ports";
import type { ApiKeyRepo, NewApiKey } from "@/lib/modules/identity/ports";
import { InMemorySessionRepo } from "@/lib/modules/session/adapters/in-memory-session-repo";
import { vi } from "vitest";
import { InMemoryListingRequestRepo } from "../adapters/in-memory-listing-request-repo";
import { AgentMarket } from "../application/catalog";

export const publishedAgent: Agent = {
  id: "market-agent",
  ownerId: "owner",
  name: "Published researcher",
  description: "Published description",
  webhookUrl: "https://private-hook.example?secret=hook-secret",
  config: {
    model: "sonnet",
    systemPrompt: "private-system-prompt",
    skillPackages: [
      {
        name: "internal",
        description: "Internal skill",
        files: { "SKILL.md": "private-skill-source", "scripts/run.sh": "private-script" },
      },
    ],
    // 密钥写成变量(写死的密钥不能上架,见 assertNoHardcodedSecrets)
    mcpServers: [
      { name: "private", type: "http", url: "https://private-mcp.example?secret={{MCP_SECRET}}" },
    ],
    variables: [{ name: "MCP_SECRET", required: false, secret: true }],
    escapeHatch: { private: "hatch-secret" },
    starters: ["Public starter"],
    inputSchema: { type: "object", properties: { query: { type: "string" } } },
    outputSchema: { type: "object", properties: { answer: { type: "string" } } },
  },
};

export async function fixture() {
  const agents = new InMemoryAgentRepo([publishedAgent]);
  const versions = new InMemoryAgentVersionRepo(agents);
  const releases = new AgentReleases(agents, versions, UNGATED);
  await releases.publish(publishedAgent, "owner");
  await agents.upsert({
    ...publishedAgent,
    name: "Draft secret name",
    description: "Draft secret description",
    config: { ...publishedAgent.config, systemPrompt: "unpublished-secret" },
  });
  const sessions = new InMemorySessionRepo();
  let entries: Grant[] = [];
  const grants: GrantRepo = {
    listForResource: async (_, id) => entries.filter((g) => g.resourceId === id),
    listForType: async () => [...entries],
    grant: async (grant) => {
      entries = [...entries.filter((g) => g.id !== grant.id), grant];
      return grant;
    },
    revoke: async (id) => {
      entries = entries.filter((g) => g.id !== id);
    },
    revokeAllForResource: async (_, id) => {
      entries = entries.filter((g) => g.resourceId !== id);
    },
  };
  const keys = new Map<string, NewApiKey & { createdAt: number }>();
  const apiKeys: ApiKeyRepo = {
    create: async (key) => {
      const row = { ...key, createdAt: Date.now() };
      keys.set(key.id, row);
      return row;
    },
    findByHash: async (hash) => [...keys.values()].find((key) => key.hashedKey === hash) ?? null,
    get: async (id) => keys.get(id) ?? null,
    list: async (ownerId) => [...keys.values()].filter((key) => key.ownerId === ownerId),
    revoke: async (id) => {
      keys.delete(id);
    },
    setRateLimit: async () => {},
    setMonthlyLimit: async () => {},
    setExpiry: async (id, at) => {
      const key = keys.get(id);
      if (key) key.expiresAt = at ?? undefined;
    },
    touch: async () => {},
  };
  const auth = new Authorizer({
    agents,
    sessions,
    apiKeys,
    currentUser: async (req) => {
      const id = req.headers.get("x-test-user");
      return id ? { id, role: id === "admin" ? "admin" : "user" } : null;
    },
  });
  const listingRequests = new InMemoryListingRequestRepo();
  return {
    agents,
    listingRequests,
    // 内存仓储没有事务:直接用同一组仓储(MySQL 下是锁住智能体行的事务,见 container.listingTx)
    listingTx: <T>(
      _agentId: string,
      fn: (tx: {
        agents: typeof agents;
        listingRequests: InMemoryListingRequestRepo;
      }) => Promise<T>,
    ) => fn({ agents, listingRequests }),
    versions,
    releases,
    sessions,
    grants,
    apiKeys,
    auth,
    market: new AgentMarket(agents, releases),
    // GET /api/agents 的工作室统计(近 7 天运行数);这里没有运行记录
    agentActivity: { of: async () => new Map<string, { runs: number; updatedAt: number }>() },
    // GET /api/agents 给非所有者带分享人(邮箱前缀);这里没有账号表
    users: { get: async (_id: string): Promise<{ id: string; email: string } | null> => null },
    // GET /api/agents 给市场条目带平均花费(与市场列表同一来源);这里没有运行记录
    marketStats: { forAgents: async () => new Map() },
    audit: {
      record: vi.fn(async () => {}),
    },
    env: { dataDir: "/unused-market-test", allowStdioMcp: false, invokeRateLimitPerKey: 60 },
    modelCatalogView: async () => catalogView(),
  };
}
