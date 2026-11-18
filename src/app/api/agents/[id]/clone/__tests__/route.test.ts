import { Forbidden, Unauthorized } from "@/lib/modules/access/application/authorize";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  admin: false,
  apiKey: false,
  authenticated: true,
  userId: "cloner",
}));

const audited: unknown[] = [];
let transactionResult: unknown = null;
let transactionError: Error | null = null;
let knowledgeGetOverride: ((id: string) => unknown) | null = null;

const sourceAgent = {
  id: "source-agent",
  ownerId: "author",
  name: "Source",
  marketListed: true,
  publishedVersion: 2,
  marketVersion: 2,
  config: {
    systemPrompt: "Be helpful",
    model: "sonnet" as const,
    maxTurns: 15,
    skillPackages: [{ name: "demo", description: "d", files: { "SKILL.md": "# Demo" } }],
    mcpServers: [
      {
        type: "http" as const,
        name: "template-url",
        url: "https://{{BASE_URL}}/v1?token={{API_KEY}}",
      },
      {
        type: "http" as const,
        name: "mixed-secret-url",
        url: "https://{{BASE_URL}}/v1?token={{API_KEY}}&secret=hardcoded-author-key",
      },
      {
        type: "http" as const,
        name: "mixed-param-value",
        url: "https://{{BASE_URL}}/v1?token=author-secret-{{API_KEY}}",
      },
      { type: "http" as const, name: "pure-url", url: "{{BASE_URL}}" },
      {
        type: "stdio" as const,
        name: "tool",
        command: "node",
        args: ["-y", "run.js", "--api-key=sk-author-0123456789abcdef"],
        env: {
          KEY: "{{API_KEY}}",
          AUTH: "Bearer {{API_KEY}}",
          FAKE_BEARER: "AuthorSecret {{API_KEY}}",
          GITHUB_TOKEN: "ghp_AuthorToken0123456789abcdef",
          // 普通配置(不像密钥):原样随克隆带过去
          HOST: "db.internal:5432",
        },
      },
    ],
    starters: ["Hello"],
    inputSchema: { type: "object" },
    escapeHatch: { dangerouslyAllowBash: true },
    variables: [
      { name: "API_KEY", description: "密钥", required: true, secret: true },
      { name: "BASE_URL", description: "地址", required: true, secret: false },
    ],
  },
};

const publishedVersion = {
  agentId: "source-agent",
  version: 2,
  name: "Source Published",
  icon: "🤖",
  description: "A published agent",
  // 资料随配置冻结在版本里
  config: { ...sourceAgent.config, knowledge: ["doc1", "doc2"] },
  contentHash: "abc",
  createdBy: "author",
  createdAt: Date.now(),
};

const knowledgeDocs = [
  {
    id: "doc1",
    agentId: "source-agent",
    title: "Lesson 1",
    content: "Content of lesson 1",
    chars: 18,
    searchable: true,
    createdAt: 1000,
  },
  {
    id: "doc2",
    agentId: "source-agent",
    title: "Lesson 2",
    content: "Content of lesson 2",
    chars: 18,
    searchable: true,
    createdAt: 2000,
  },
];

vi.mock("@/lib/modules/agent/adapters/mysql-agent-repo", () => ({
  MysqlAgentRepo: vi.fn().mockImplementation(() => ({
    upsert: async (agent: unknown) => agent,
  })),
}));

vi.mock("@/lib/modules/knowledge/adapters/mysql-knowledge-repo", () => ({
  MysqlKnowledgeRepo: vi.fn().mockImplementation(() => ({
    create: async (doc: unknown) => doc,
  })),
}));

vi.mock("@/lib/container", () => ({
  getContainer: () => ({
    agents: {
      get: async (id: string) => (id === "source-agent" ? { ...sourceAgent } : null),
    },
    releases: {
      get: async (agentId: string, version: number) =>
        agentId === "source-agent" && version === 2 ? { ...publishedVersion } : null,
    },
    knowledge: {
      getMany: async (ids: string[]) =>
        ids.flatMap((id) => {
          if (knowledgeGetOverride) return knowledgeGetOverride(id) ?? [];
          const doc = knowledgeDocs.find((d) => d.id === id);
          return doc
            ? [{ id, agentId: doc.agentId, title: doc.title, content: doc.content, createdAt: 1 }]
            : [];
        }),
      list: async (agentId: string) => ({
        docs: agentId === "source-agent" ? knowledgeDocs : [],
        usage: { docs: 2, chars: 36 },
        limits: { maxDocs: 20, maxCharsPerDoc: 200000 },
      }),
      get: async (id: string) => {
        if (knowledgeGetOverride) return knowledgeGetOverride(id);
        const doc = knowledgeDocs.find((d) => d.id === id);
        return doc
          ? {
              id: doc.id,
              agentId: doc.agentId,
              title: doc.title,
              content: doc.content,
              createdAt: doc.createdAt,
            }
          : null;
      },
    },
    db: {
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        if (transactionError) throw transactionError;
        const result = await fn({});
        transactionResult = result;
        return result;
      },
    },
    knowledgeWriterFactory: () => ({
      create: async (doc: unknown) => doc,
    }),
    audit: {
      record: async (entry: unknown) => {
        audited.push(entry);
      },
    },
    env: { allowStdioMcp: true },
    auth: {
      resolveWeb: async () => {
        if (!state.authenticated) throw new Unauthorized("login required");
        return state.apiKey
          ? { type: "apiKey" as const, ownerId: state.userId }
          : { type: "web" as const, userId: state.userId, role: state.admin ? "admin" : "user" };
      },
      assertCanManageAgents: (p: { type: string }) => {
        if (p.type !== "web") throw new Forbidden("api keys cannot manage agents");
      },
      subjectOf: async () => ({ userId: state.userId }),
    },
  }),
}));

import { POST } from "../route";

const clone = (id = "source-agent", body: Record<string, unknown> = {}) =>
  POST(
    new Request(`http://test/api/agents/${id}/clone`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

describe("POST /api/agents/{id}/clone", () => {
  beforeEach(() => {
    state.admin = false;
    state.apiKey = false;
    state.authenticated = true;
    state.userId = "cloner";
    audited.length = 0;
    transactionResult = null;
    transactionError = null;
    knowledgeGetOverride = null;
  });

  it("clones a market-listed agent: MCP secrets become per-user variables to fill, other config intact, knowledge copied", async () => {
    const res = await clone();
    expect(res.status).toBe(201);
    const body = (await res.json()) as { agent: Record<string, unknown>; knowledgeCopied: number };
    expect(body.knowledgeCopied).toBe(2);
    expect(body.agent.ownerId).toBe("cloner");
    expect(body.agent.id).not.toBe("source-agent");
    expect(body.agent.name).toBe("Source Published（副本）");
    expect(body.agent.icon).toBe("🤖");
    expect(body.agent.description).toBe("A published agent");

    const config = (body.agent as { config: Record<string, unknown> }).config;
    expect(config.systemPrompt).toBe("Be helpful");
    expect(config.model).toBe("sonnet");
    expect(config.skillPackages).toEqual(sourceAgent.config.skillPackages);
    expect(config.starters).toEqual(["Hello"]);
    expect(config.escapeHatch).toBeUndefined();

    const mcpServers = config.mcpServers as {
      name: string;
      url?: string;
      env?: Record<string, string>;
    }[];

    // Template URL with only var ref params → preserved fully
    const templateUrl = mcpServers.find((m) => m.name === "template-url");
    expect(templateUrl?.url).toContain("{{BASE_URL}}");
    expect(templateUrl?.url).toContain("{{API_KEY}}");

    // 地址里写死的密钥参数 → 换成每人自己填的变量,原值不带过去
    const mixedSecretUrl = mcpServers.find((m) => m.name === "mixed-secret-url");
    expect(mixedSecretUrl?.url).toContain("token={{API_KEY}}");
    expect(mixedSecretUrl?.url).toContain("secret={{MIXED_SECRET_URL_SECRET}}");
    const mixedParamValue = mcpServers.find((m) => m.name === "mixed-param-value");
    expect(mixedParamValue?.url).toContain("{{BASE_URL}}");
    expect(mixedParamValue?.url).toContain("token={{MIXED_PARAM_VALUE_TOKEN}}");

    // Pure var ref URL preserved
    const pureUrl = mcpServers.find((m) => m.name === "pure-url");
    expect(pureUrl?.url).toBe("{{BASE_URL}}");

    const stdioMcp = mcpServers.find((m) => m.name === "tool") as {
      env?: Record<string, string>;
      args?: string[];
    };
    expect(stdioMcp?.env?.KEY).toBe("{{API_KEY}}");
    expect(stdioMcp?.env?.AUTH).toBe("Bearer {{API_KEY}}");
    expect(stdioMcp?.env?.FAKE_BEARER).toBe("{{TOOL_FAKE_BEARER}}");
    expect(stdioMcp?.env?.GITHUB_TOKEN).toBe("{{TOOL_GITHUB_TOKEN}}");
    // 普通配置与启动参数原样保留(曾经一律打码成 ***,克隆出来的工具启动不了)
    expect(stdioMcp?.env?.HOST).toBe("db.internal:5432");
    expect(stdioMcp?.args).toEqual(["-y", "run.js", "--api-key={{TOOL_API_KEY}}"]);

    // 作者的密钥一个都不带过去
    const text = JSON.stringify(body);
    for (const secret of [
      "hardcoded-author-key",
      "author-secret",
      "AuthorSecret",
      "ghp_AuthorToken",
      "sk-author",
    ]) {
      expect(text).not.toContain(secret);
    }
    // 转出来的是每人自己填的密钥变量;克隆结果告诉前端要填哪些
    const vars = config.variables as { name: string; secret: boolean; required: boolean }[];
    const created = vars.filter((v) => !["API_KEY", "BASE_URL"].includes(v.name));
    expect(created.every((v) => v.secret && v.required)).toBe(true);
    expect(created.map((v) => v.name).sort()).toEqual([
      "MIXED_PARAM_VALUE_TOKEN",
      "MIXED_SECRET_URL_SECRET",
      "TOOL_API_KEY",
      "TOOL_FAKE_BEARER",
      "TOOL_GITHUB_TOKEN",
    ]);
    const toFill = (body as unknown as { variablesToFill: { name: string }[] }).variablesToFill;
    expect(toFill.map((v) => v.name)).toEqual(expect.arrayContaining(created.map((v) => v.name)));

    expect(audited).toHaveLength(1);
    expect((audited[0] as { action: string }).action).toBe("agent.clone");
  });

  it("allows custom name and skipping knowledge copy", async () => {
    const res = await clone("source-agent", { name: "My Custom Agent", includeKnowledge: false });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { agent: { name: string }; knowledgeCopied: number };
    expect(body.agent.name).toBe("My Custom Agent");
    expect(body.knowledgeCopied).toBe(0);
  });

  it("rejects unauthenticated users", async () => {
    state.authenticated = false;
    expect((await clone()).status).toBe(401);
    expect(transactionResult).toBeNull();
  });

  it("rejects API key access", async () => {
    state.apiKey = true;
    expect((await clone()).status).toBe(403);
    expect(transactionResult).toBeNull();
  });

  it("rejects cloning a non-existent agent", async () => {
    expect((await clone("nonexistent")).status).toBe(403);
    expect(transactionResult).toBeNull();
  });

  it("rejects cloning a system agent", async () => {
    expect((await clone("agent-architect")).status).toBe(404);
    expect(transactionResult).toBeNull();
  });

  it("rejects cloning an agent not listed on market", async () => {
    sourceAgent.marketListed = false;
    try {
      const res = await clone();
      expect(res.status).toBe(403);
      expect(transactionResult).toBeNull();
    } finally {
      sourceAgent.marketListed = true;
    }
  });

  it("does not carry over publishedVersion, marketListed, seedHash, or webhookUrl", async () => {
    const res = await clone();
    expect(res.status).toBe(201);
    const agent = ((await res.json()) as { agent: Record<string, unknown> }).agent;
    expect(agent.publishedVersion).toBeUndefined();
    expect(agent.marketListed).toBeUndefined();
    expect(agent.seedHash).toBeUndefined();
    expect(agent.webhookUrl).toBeUndefined();
  });

  it("aborts before transaction when knowledge doc read fails", async () => {
    knowledgeGetOverride = (id: string) => {
      if (id === "doc2") return null;
      const doc = knowledgeDocs.find((d) => d.id === id);
      return doc
        ? {
            id: doc.id,
            agentId: doc.agentId,
            title: doc.title,
            content: doc.content,
            createdAt: doc.createdAt,
          }
        : null;
    };
    const res = await clone();
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: /Lesson 2/ });
    expect(transactionResult).toBeNull();
    expect(audited).toHaveLength(0);
  });
});
