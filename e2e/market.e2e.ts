import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, newUser, passDraftEval, serverUp } from "./client";

const databaseUrl = process.env.OWA_E2E_DATABASE_URL;
if (databaseUrl && new URL(databaseUrl).pathname !== "/owa_test") {
  throw new Error("Market E2E account setup requires the dedicated owa_test database");
}
if (!databaseUrl)
  console.warn("[skip] Market E2E requires OWA_E2E_DATABASE_URL pointing to owa_test");

describe.skipIf(!databaseUrl)("market end-to-end", () => {
  let admin: Client;
  let owner: Client;
  let customer: Client;
  let promotedId: string | undefined;
  const secret = "market-private-definition-83f2";
  const context = (id: string) => `/api/market/${id}`;
  const listing = { listed: true, category: "research" };

  beforeAll(async () => {
    if (!(await serverUp())) throw new Error("Market E2E requires a running test server");
    admin = await newUser("market-admin");
    owner = await newUser("market-owner");
    customer = await newUser("market-customer");
    const me = await admin.get<{ user: { id: string; role: string } }>("/api/auth");
    expect(me.status).toBe(200);
    if (me.body.user.role !== "admin") {
      if (!databaseUrl) throw new Error("missing test database");
      const mysql = await import("mysql2/promise");
      const db = await mysql.createConnection(databaseUrl);
      try {
        const [result] = await db.execute("UPDATE users SET role = 'admin' WHERE id = ?", [
          me.body.user.id,
        ]);
        promotedId = me.body.user.id;
        expect((result as { affectedRows: number }).affectedRows).toBe(1);
      } finally {
        await db.end();
      }
    }
    expect((await admin.get<{ user: { role: string } }>("/api/auth")).body.user.role).toBe("admin");
  });

  afterAll(async () => {
    if (!promotedId || !databaseUrl) return;
    const mysql = await import("mysql2/promise");
    const db = await mysql.createConnection(databaseUrl);
    try {
      await db.execute("UPDATE users SET role = 'user' WHERE id = ?", [promotedId]);
    } finally {
      await db.end();
    }
  });

  async function create(publish = true) {
    const response = await owner.post<{ agent: { id: string } }>("/api/agents", {
      name: "Published market research",
      description: "Research public information",
      config: {
        systemPrompt: secret,
        model: "sonnet",
        starters: ["Research a topic"],
        skillPackages: [
          {
            name: "report",
            description: "Report",
            files: { "SKILL.md": `# ${secret}`, "scripts/run.sh": secret },
          },
        ],
        mcpServers: [
          { name: "internal", type: "http", url: `https://mcp.example.com?key=${secret}` },
        ],
        inputSchema: { type: "object", properties: { query: { type: "string" } } },
        outputSchema: { type: "object", properties: { answer: { type: "string" } } },
      },
    });
    expect(response.status).toBe(201);
    const id = response.body.agent.id;
    if (publish) {
      await passDraftEval(owner, id, { query: "发布门槛" });
      expect((await owner.post(`/api/agents/${id}/versions`, {})).status).toBe(201);
    }
    return id;
  }

  async function listed() {
    const id = await create();
    expect((await admin.patch(context(id), listing)).status).toBe(200);
    return id;
  }

  it("only admins list published agents; executor and unpublished agents are refused", async () => {
    const id = await create();
    expect((await owner.patch(context(id), listing)).status).toBe(403);
    expect((await customer.get("/api/market?manage=true")).status).toBe(403);
    expect((await admin.patch(context(await create(false)), listing)).status).toBe(409);
    expect((await admin.patch(context("agent-architect"), listing)).status).toBe(404);
    expect((await admin.patch(context(id), listing)).status).toBe(200);
    const result = await customer.get<{ items: { id: string }[] }>(
      "/api/market?q=research&category=research",
    );
    expect(result.status).toBe(200);
    expect(result.body.items.some((item) => item.id === id)).toBe(true);
    expect(result.body.items.some((item) => item.id === "agent-architect")).toBe(false);
  });

  it("use-only responses contain public contracts but no definitions; config/version reads are denied", async () => {
    const id = await listed();
    const detail = await customer.get<{ agent: { config: Record<string, unknown> } }>(context(id));
    expect(detail.status).toBe(200);
    expect(detail.body.agent.config).toHaveProperty("inputSchema");
    expect(detail.body.agent.config).toHaveProperty("outputSchema");
    expect(detail.body.agent.config).not.toHaveProperty("systemPrompt");
    const agents = await customer.get<{
      agents: { id: string; config: Record<string, unknown> }[];
    }>("/api/agents");
    const item = agents.body.agents.find((entry) => entry.id === id);
    expect(item).toBeDefined();
    expect(JSON.stringify([detail.body, item])).not.toContain(secret);
    for (const field of ["systemPrompt", "skillPackages", "mcpServers", "escapeHatch"]) {
      expect(item?.config).not.toHaveProperty(field);
    }
    expect((await customer.get(`/api/agents/${id}/versions`)).status).toBe(404);
    expect((await customer.get(`/api/agents/${id}/versions/1`)).status).toBe(404);
    expect((await customer.get(`/api/agents/${id}/knowledge`)).status).toBe(404);
    expect(
      (
        await customer.post("/api/agents", {
          id,
          name: "Tampered",
          config: { systemPrompt: "tampered", model: "sonnet" },
        })
      ).status,
    ).toBe(404);
    expect((await customer.get(`/api/agents/${id}/openapi.json`)).status).toBe(200);
  });

  it("author market use pins published; author trial stays draft; customers and API keys cannot request drafts", async () => {
    const id = await listed();
    expect(
      (
        await owner.post("/api/agents", {
          id,
          name: "Unpublished draft",
          config: { systemPrompt: "New unpublished prompt", model: "sonnet" },
        })
      ).status,
    ).toBe(201);
    const market = await owner.post<{ session: { agentVersion?: number } }>("/api/sessions", {
      agentId: id,
      versionMode: "published",
    });
    expect(market.status).toBe(201);
    expect(market.body.session.agentVersion).toBe(1);
    for (const versionMode of [undefined, "draft"]) {
      const trial = await owner.post<{ session: { agentVersion?: number } }>("/api/sessions", {
        agentId: id,
        versionMode,
      });
      expect(trial.status).toBe(201);
      expect(trial.body.session.agentVersion).toBeUndefined();
    }
    const ordinary = await customer.post<{ session: { agentVersion?: number } }>("/api/sessions", {
      agentId: id,
    });
    expect(ordinary.status).toBe(201);
    expect(ordinary.body.session.agentVersion).toBe(1);
    expect(
      (await customer.post("/api/sessions", { agentId: id, versionMode: "draft" })).status,
    ).toBe(403);
    const key = await owner.post<{ plaintext: string }>("/api/keys", {
      agentId: id,
      name: "market-trial",
    });
    expect(key.status).toBe(201);
    expect(
      (
        await new Client("market-key").post(
          "/api/sessions",
          {
            agentId: id,
            versionMode: "draft",
          },
          { "X-Api-Key": key.body.plaintext },
        )
      ).status,
    ).toBe(403);
  });

  it("market users stay on the reviewed version until an update review is approved", async () => {
    const id = await listed();
    // 作者改名、过评测、发布 v2(没审核)
    expect(
      (
        await owner.post("/api/agents", {
          id,
          name: "Unreviewed v2",
          config: { systemPrompt: secret, model: "sonnet" },
        })
      ).status,
    ).toBe(201);
    await passDraftEval(owner, id, { query: "v2" });
    expect((await owner.post(`/api/agents/${id}/versions`, {})).status).toBe(201);

    const detail = await customer.get<{ agent: { name: string; publishedVersion: number } }>(
      context(id),
    );
    expect(detail.body.agent).toMatchObject({
      name: "Published market research",
      publishedVersion: 1,
    });
    const session = await customer.post<{ session: { agentVersion?: number } }>("/api/sessions", {
      agentId: id,
    });
    expect(session.body.session.agentVersion).toBe(1);
    // 市场用户的 Key:指定没审核的 v2 当作不存在;不指定按 v1 受理(余额不足等是后话,不会是 404)
    const key = await customer.post<{ plaintext: string }>("/api/keys", { agentId: id, name: "m" });
    expect(key.status).toBe(201);
    const caller = new Client("market-customer-key");
    const headers = { "X-Api-Key": key.body.plaintext };
    expect(
      (
        await caller.post(
          `/api/agents/${id}/invoke`,
          { input: { query: "x" }, version: 2 },
          headers,
        )
      ).status,
    ).toBe(404);
    expect(
      (await caller.post(`/api/agents/${id}/invoke`, { input: { query: "x" } }, headers)).status,
    ).not.toBe(404);
    // 克隆拿到的也是 v1
    const clone = await customer.post<{ agent: { id: string } }>(`/api/agents/${id}/clone`, {});
    expect(clone.status).toBe(201);
    const cloned = await customer.get<{ agents: { id: string; name: string }[] }>("/api/agents");
    expect(cloned.body.agents.find((a) => a.id === clone.body.agent.id)?.name).toBe(
      "Published market research（副本）",
    );

    // 提交更新审核 → 管理员通过 → 市场换成 v2
    const request = await owner.post<{ request: { id: string; version: number } }>(
      `/api/agents/${id}/listing-request`,
      {},
    );
    expect(request.status).toBe(201);
    expect(request.body.request.version).toBe(2);
    expect(
      (
        await admin.post(`/api/admin/market/requests/${request.body.request.id}`, {
          action: "approve",
        })
      ).status,
    ).toBe(200);
    expect((await customer.get<{ agent: { name: string } }>(context(id))).body.agent.name).toBe(
      "Unreviewed v2",
    );
    const after = await customer.post<{ session: { agentVersion?: number } }>("/api/sessions", {
      agentId: id,
    });
    expect(after.body.session.agentVersion).toBe(2);
  });

  it("unlisting stops new use (shares included) while retaining history and share records; relisting restores", async () => {
    const id = await create();
    // 没上架不能分享
    const early = await owner.post<{ code: string }>(`/api/agents/${id}/share`, {
      target: (await customer.get<{ user: { email: string } }>("/api/auth")).body.user.email,
    });
    expect(early.status).toBe(409);
    expect(early.body.code).toBe("not_listed");
    expect((await admin.patch(context(id), listing)).status).toBe(200);
    // 公开给所有账号已不存在;分享给具体账号可以
    expect((await owner.post(`/api/agents/${id}/share`, { target: "public" })).status).toBe(400);
    const share = await owner.post<{ grant: { id: string } }>(`/api/agents/${id}/share`, {
      target: (await customer.get<{ user: { email: string } }>("/api/auth")).body.user.email,
    });
    expect(share.status).toBe(201);
    // 分享接口只有所有者与管理员能用
    expect((await customer.get(`/api/agents/${id}/share`)).status).toBe(404);
    expect((await admin.get(`/api/agents/${id}/share`)).status).toBe(200);

    const session = await customer.post<{ session: { id: string } }>("/api/sessions", {
      agentId: id,
    });
    expect(session.status).toBe(201);
    expect((await admin.patch(context(id), { ...listing, listed: false })).status).toBe(200);
    expect((await customer.get(context(id))).status).toBe(404);
    // 被分享也不能再用:分享随下架失效
    expect((await customer.post("/api/sessions", { agentId: id })).status).toBe(403);
    const history = await customer.get<{ sessions: { id: string }[] }>("/api/sessions");
    expect(history.body.sessions.some((item) => item.id === session.body.session.id)).toBe(true);
    // 分享记录保留
    const grants = await owner.get<{ grants: { id: string }[] }>(`/api/agents/${id}/share`);
    expect(grants.body.grants.map((g) => g.id)).toContain(share.body.grant.id);
    // 下架期间不能新增分享
    expect(
      (
        await owner.post<{ code: string }>(`/api/agents/${id}/share`, {
          target: (await admin.get<{ user: { email: string } }>("/api/auth")).body.user.email,
        })
      ).status,
    ).toBe(409);

    // 重新上架:分享恢复,仍然看不到定义、不能跑草稿
    expect((await admin.patch(context(id), listing)).status).toBe(200);
    expect((await customer.post("/api/sessions", { agentId: id })).status).toBe(201);
    expect((await customer.get(`/api/agents/${id}/versions/1`)).status).toBe(404);
    expect(
      (await customer.post("/api/sessions", { agentId: id, versionMode: "draft" })).status,
    ).toBe(403);
  });

  it("作者可以撤回待审核的申请、自己下架(不用审核);下架会关掉待审的更新申请;别人不行", async () => {
    // 撤回上架申请
    const id = await create();
    const req1 = await owner.post<{ request: { id: string } }>(
      `/api/agents/${id}/listing-request`,
      {
        category: "research",
      },
    );
    expect(req1.status).toBe(201);
    expect((await customer.del(`/api/agents/${id}/listing-request`)).status).toBe(404);
    const w = await owner.del<{ request: { status: string; reason: string } }>(
      `/api/agents/${id}/listing-request?requestId=${req1.body.request.id}`,
    );
    expect(w.status).toBe(200);
    expect(w.body.request).toMatchObject({ status: "withdrawn", reason: "作者撤回" });
    expect(
      (
        await admin.post(`/api/admin/market/requests/${req1.body.request.id}`, {
          action: "approve",
        })
      ).status,
    ).toBe(409);
    const again = await owner.del<{ code: string }>(`/api/agents/${id}/listing-request`);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("no_pending");

    // 自己下架:先上架,再发新版并提交更新审核,然后下架
    expect((await admin.patch(context(id), listing)).status).toBe(200);
    expect((await customer.get(context(id))).status).toBe(200);
    expect((await customer.del(`/api/agents/${id}/listing`)).status).toBe(404);
    expect(
      (
        await owner.post("/api/agents", {
          id,
          name: "Published market research v2",
          config: { systemPrompt: secret, model: "sonnet" },
        })
      ).status,
    ).toBe(201);
    await passDraftEval(owner, id, { query: "v2" });
    expect((await owner.post(`/api/agents/${id}/versions`, {})).status).toBe(201);
    const req2 = await owner.post<{ request: { id: string } }>(
      `/api/agents/${id}/listing-request`,
      {},
    );
    expect(req2.status).toBe(201);
    expect((await owner.del(`/api/agents/${id}/listing`)).status).toBe(200);
    expect((await customer.get(context(id))).status).toBe(404);
    const latest = await owner.get<{ request: { id: string; status: string; reason: string } }>(
      `/api/agents/${id}/listing-request`,
    );
    expect(latest.body.request).toMatchObject({
      id: req2.body.request.id,
      status: "withdrawn",
      reason: "作者下架",
    });
    expect(
      (await owner.get<{ wasListed: boolean }>(`/api/agents/${id}/listing-request`)).body.wasListed,
    ).toBe(true);
    // 已下架再下架 → 409;审计里有记录
    expect((await owner.del(`/api/agents/${id}/listing`)).status).toBe(409);
    const audit = await owner.get<{ items: { action: string }[] }>("/api/audit?limit=50");
    const actions = audit.body.items.map((e) => e.action);
    expect(actions).toContain("market.unlist_self");
    expect(actions).toContain("market.listing_withdraw");
  });

  it("管理员「通过」与作者「撤回」同时发生:作者撤回成功的,智能体不会上架;申请状态与上架状态一致", async () => {
    for (let round = 0; round < 4; round++) {
      const id = await create();
      const req = await owner.post<{ request: { id: string } }>(
        `/api/agents/${id}/listing-request`,
        {
          category: "research",
        },
      );
      expect(req.status).toBe(201);
      const [approve, withdraw] = await Promise.all([
        admin.post(`/api/admin/market/requests/${req.body.request.id}`, { action: "approve" }),
        owner.del(`/api/agents/${id}/listing-request?requestId=${req.body.request.id}`),
      ]);
      // 恰好一方成功
      expect([approve.status, withdraw.status].sort()).toEqual([200, 409]);
      const latest = await owner.get<{ request: { status: string } }>(
        `/api/agents/${id}/listing-request`,
      );
      const listedNow = (await customer.get(context(id))).status === 200;
      if (withdraw.status === 200) {
        expect(latest.body.request.status).toBe("withdrawn");
        expect(listedNow).toBe(false);
      } else {
        expect(latest.body.request.status).toBe("approved");
        expect(listedNow).toBe(true);
      }
    }
  });
});
