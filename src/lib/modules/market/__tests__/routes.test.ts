import { GET as openapi } from "@/app/api/agents/[id]/openapi.json/route";
import { GET as getShare, POST as postShare } from "@/app/api/agents/[id]/share/route";
import { GET as versionDetail } from "@/app/api/agents/[id]/versions/[version]/route";
import { openAgent } from "@/app/api/agents/_lib/agent-access";
import { GET as listAgents, POST as saveAgent } from "@/app/api/agents/route";
import { POST as rotateKey } from "@/app/api/keys/[id]/rotate/route";
import { POST as issueKey } from "@/app/api/keys/route";
import { GET as detailMarket, PATCH as patchMarket } from "@/app/api/market/[id]/route";
import { GET as listMarket } from "@/app/api/market/route";
import { POST as createSession } from "@/app/api/sessions/route";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fixture, publishedAgent } from "./fixture";

let container: Awaited<ReturnType<typeof fixture>>;
vi.mock("@/lib/container", () => ({ getContainer: () => container }));
vi.mock("node:fs/promises", () => ({
  default: {
    mkdir: vi.fn(async () => {}),
  },
}));

function request(path: string, user = "customer", body?: unknown, key?: string) {
  return new Request(`http://test${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(user ? { "x-test-user": user } : {}),
      ...(key ? { "X-Api-Key": key } : {}),
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const context = () => ({ params: Promise.resolve({ id: publishedAgent.id }) });

async function setListing(listed = true, user = "admin") {
  return patchMarket(
    request("/api/market/market-agent", user, { listed, category: "research" }),
    context(),
  );
}

beforeEach(async () => {
  container = await fixture();
});

describe("market HTTP integration (memory repositories)", () => {
  it("requires login, restricts management to admins, and lists only published candidates", async () => {
    expect((await listMarket(request("/api/market", ""))).status).toBe(401);
    expect((await setListing(true, "owner")).status).toBe(403);
    expect((await listMarket(request("/api/market?manage=true"))).status).toBe(403);
    const candidates = await listMarket(request("/api/market?manage=true", "admin"));
    expect(candidates.status).toBe(200);
    expect((await candidates.json()).items).toHaveLength(1);
    expect((await setListing()).status).toBe(200);
    expect(container.audit.record).toHaveBeenCalledTimes(1);
    const listed = await listMarket(request("/api/market?category=research&q=Published"));
    expect((await listed.json()).items).toHaveLength(1);
    expect((await listMarket(request("/api/market?category=unknown"))).status).toBe(400);
  });

  it("market and ordinary use-only listing expose no draft, prompt, skill source or MCP", async () => {
    await setListing();
    for (const response of [
      await listMarket(request("/api/market")),
      await detailMarket(request("/api/market/market-agent"), context()),
      await listAgents(request("/api/agents")),
    ]) {
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(JSON.stringify(body)).not.toMatch(/private-|secret|Draft/);
      expect(JSON.stringify(body)).toContain("Public starter");
      expect(JSON.stringify(body)).not.toMatch(
        /systemPrompt|skillPackages|mcpServers|escapeHatch|ownerId/,
      );
    }
    const opened = await openAgent(request("/api/agents/market-agent"), publishedAgent.id, "read");
    expect(opened.ok).toBe(false);
    if (!opened.ok) expect(opened.res.status).toBe(404);
    expect(
      (
        await versionDetail(request("/api/agents/market-agent/versions/1"), {
          params: Promise.resolve({ id: publishedAgent.id, version: "1" }),
        })
      ).status,
    ).toBe(404);
    const contract = await openapi(request("/api/agents/market-agent/openapi.json"), context());
    expect(contract.status).toBe(200);
    expect(JSON.stringify(await contract.json())).not.toMatch(/private-|secret/);
  });

  it("creates published sessions for customers AND owners; unlisting blocks new customer sessions", async () => {
    await setListing();
    for (const user of ["customer", "owner", "admin"]) {
      const response = await createSession(
        request("/api/sessions", user, { agentId: publishedAgent.id, versionMode: "published" }),
      );
      expect(response.status).toBe(201);
      expect((await response.json()).session).toMatchObject({
        agentId: publishedAgent.id,
        agentVersion: 1,
        ownerId: user,
        source: "web",
      });
    }
    const history = await container.sessions.list();
    await setListing(false);
    expect(
      (await createSession(request("/api/sessions", "customer", { agentId: publishedAgent.id })))
        .status,
    ).toBe(403);
    expect(await container.sessions.list()).toEqual(history);
    expect((await detailMarket(request("/api/market/market-agent"), context())).status).toBe(404);
  });

  it("preserves writer draft trials while market usage explicitly pins the released version", async () => {
    await setListing();
    for (const versionMode of [undefined, "draft"]) {
      const response = await createSession(
        request("/api/sessions", "owner", {
          agentId: publishedAgent.id,
          versionMode,
        }),
      );
      expect(response.status).toBe(201);
      const session = (await response.json()).session;
      expect(session.agentVersion).toBeUndefined();
      const agent = await container.agents.get(publishedAgent.id);
      if (!agent) throw new Error("missing agent");
      expect((await container.releases.at(agent, session.agentVersion)).config.systemPrompt).toBe(
        "unpublished-secret",
      );
    }
    const ordinary = await createSession(
      request("/api/sessions", "customer", { agentId: publishedAgent.id }),
    );
    expect(ordinary.status).toBe(201);
    expect((await ordinary.json()).session.agentVersion).toBe(1);
  });

  it("market-only callers (web and API Key) are pinned to the reviewed market version, not newer releases", async () => {
    await setListing();
    const agent = await container.agents.get(publishedAgent.id);
    if (!agent) throw new Error("missing agent");
    // 作者上架后又发了 v2(没审核)
    await container.releases.publish(agent, "owner");
    expect((await container.agents.get(publishedAgent.id))?.publishedVersion).toBe(2);

    const pinned = async (user: string, body: object, key?: string) => {
      const response = await createSession(
        request("/api/sessions", user, { agentId: publishedAgent.id, ...body }, key),
      );
      expect(response.status).toBe(201);
      return (await response.json()).session.agentVersion;
    };
    // 市场用户:不论带不带 published,都锁在审核过的 v1
    expect(await pinned("customer", {})).toBe(1);
    expect(await pinned("customer", { versionMode: "published" })).toBe(1);
    // 作者走发布指针
    expect(await pinned("owner", { versionMode: "published" })).toBe(2);
    expect(await pinned("owner", { versionMode: "market" })).toBe(1);
    const contract = await openapi(
      request("/api/agents/market-agent/openapi.json", "customer"),
      context(),
    );
    const doc = await contract.json();
    expect(doc.info.version).toBe("v1");
    const input = doc.paths[`/api/agents/${publishedAgent.id}/invoke`].post.requestBody.content;
    expect(input["application/json"].schema.properties.version).toMatchObject({ const: 1 });
    // 市场用户的 API Key 同样只拿到 v1
    const issued = await (
      await issueKey(request("/api/keys", "customer", { agentId: publishedAgent.id, name: "M" }))
    ).json();
    expect(await pinned("", {}, issued.plaintext)).toBe(1);
    // 市场列表与详情展示的也是 v1
    const listed = (await (await listMarket(request("/api/market"))).json()).items;
    expect(listed.map((i: { publishedVersion: number }) => i.publishedVersion)).toEqual([1]);
  });

  it("denies draft mode to use-only/read-only callers and owner API keys", async () => {
    await setListing();
    const before = await container.sessions.list();
    const payload = { agentId: publishedAgent.id, versionMode: "draft" };
    expect((await createSession(request("/api/sessions", "customer", payload))).status).toBe(403);
    // 被分享了也一样:分享不授予读、改权限,跑不了草稿
    await container.grants.grant({
      id: "share",
      resourceId: publishedAgent.id,
      resourceType: "agent",
      principalType: "user",
      principalId: "customer",
      permission: "use",
    });
    expect((await createSession(request("/api/sessions", "customer", payload))).status).toBe(403);
    const issued = await issueKey(request("/api/keys", "owner", { agentId: publishedAgent.id }));
    const key = (await issued.json()).plaintext;
    expect((await createSession(request("/api/sessions", "", payload, key))).status).toBe(403);
    expect(await container.sessions.list()).toEqual(before);
    const apiSession = await createSession(
      request("/api/sessions", "", { agentId: publishedAgent.id }, key),
    );
    expect(apiSession.status).toBe(201);
    expect((await apiSession.json()).session.agentVersion).toBe(1);
  });

  it("rejects unknown modes and explicit published mode on unpublished agents", async () => {
    expect(
      (
        await createSession(
          request("/api/sessions", "owner", {
            agentId: publishedAgent.id,
            versionMode: "latest",
          }),
        )
      ).status,
    ).toBe(400);
    await container.agents.upsert({ ...publishedAgent, id: "unpublished" });
    const response = await createSession(
      request("/api/sessions", "owner", {
        agentId: "unpublished",
        versionMode: "published",
      }),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("not_published");
    expect(await container.sessions.list()).toEqual([]);
  });

  it("allows bound integration Key issuance/rotation without granting definition access", async () => {
    await setListing();
    const response = await issueKey(
      request("/api/keys", "customer", { agentId: publishedAgent.id, name: "Market" }),
    );
    expect(response.status).toBe(201);
    const issued = await response.json();
    const principal = await container.auth.requireApiKey(
      request("/", "", undefined, issued.plaintext),
    );
    await container.auth.assertCanInvoke(principal, publishedAgent.id);
    const byKey = await listAgents(request("/api/agents", "", undefined, issued.plaintext));
    expect((await byKey.json()).agents).toHaveLength(1);
    const manage = await patchMarket(
      request(
        "/api/market/market-agent",
        "",
        { listed: false, category: "research" },
        issued.plaintext,
      ),
      context(),
    );
    expect(manage.status).toBe(403);
    const rotated = await rotateKey(request("/api/keys/rotate", "customer", {}), {
      params: Promise.resolve({ id: issued.key.id }),
    });
    expect(rotated.status).toBe(201);
    // 签发与轮换都存下尾号,列表靠它对上明文
    expect(issued.key.keyHint).toBe(`owa_••••${issued.plaintext.slice(-4)}`);
    const fresh = await rotated.json();
    expect(fresh.key.keyHint).toBe(`owa_••••${fresh.plaintext.slice(-4)}`);
    await setListing(false);
    await expect(
      container.auth.assertCanInvoke(principal, publishedAgent.id),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (await issueKey(request("/api/keys", "customer", { agentId: publishedAgent.id }))).status,
    ).toBe(404);
    expect(
      (
        await rotateKey(request("/api/keys/rotate", "customer", {}), {
          params: Promise.resolve({ id: issued.key.id }),
        })
      ).status,
    ).toBe(403);
  });

  it("分享:只有所有者能管;上架后才能分享;不能公开;对方在列表里看到「分享给我」,看不到定义", async () => {
    const share = (user: string, body: unknown) =>
      postShare(request(`/api/agents/${publishedAgent.id}/share`, user, body), context());
    // 没上架:不能分享
    const notListed = await share("owner", { target: "customer@example.test" });
    expect(notListed.status).toBe(409);
    expect((await notListed.json()).code).toBe("not_listed");
    await setListing();
    // 不再支持公开;别人管不了分享
    expect((await share("owner", { target: "public" })).status).toBe(400);
    expect((await share("customer", { target: "owner@example.test" })).status).toBe(404);
    expect(
      (await getShare(request(`/api/agents/${publishedAgent.id}/share`, "customer"), context()))
        .status,
    ).toBe(404);

    // 直接写一条分享(邮箱查账号要用户仓储,这里不装),看对方列表
    await container.grants.grant({
      id: "to-customer",
      resourceId: publishedAgent.id,
      resourceType: "agent",
      principalType: "user",
      principalId: "customer",
      permission: "use",
    });
    const listed = await (await listAgents(request("/api/agents", "customer"))).json();
    const item = listed.agents.find((a: { id: string }) => a.id === publishedAgent.id);
    expect(item).toMatchObject({ sharedWithMe: true, canRead: false, canWrite: false });
    expect(JSON.stringify(item)).not.toMatch(/private-|systemPrompt|skillPackages|mcpServers/);
    // 别人没被分享:同样能在市场里用,但不标「分享给我」
    const other = await (await listAgents(request("/api/agents", "stranger"))).json();
    expect(other.agents.find((a: { id: string }) => a.id === publishedAgent.id)?.sharedWithMe).toBe(
      false,
    );
    // 下架后分享随之失效,列表里也不再出现
    await setListing(false);
    await expect(
      container.auth.assertCanInvoke({ type: "web", userId: "customer" }, publishedAgent.id),
    ).rejects.toMatchObject({ status: 403 });
    const after = await (await listAgents(request("/api/agents", "customer"))).json();
    expect(after.agents.some((a: { id: string }) => a.id === publishedAgent.id)).toBe(false);
  });

  it("普通保存改不了上架状态", async () => {
    await setListing();
    const saved = await saveAgent(
      request("/api/agents", "owner", {
        id: publishedAgent.id,
        name: "Owner changed draft",
        config: { systemPrompt: "Changed", model: "sonnet" },
        marketListed: false,
        marketCategory: "content",
      }),
    );
    expect(saved.status).toBe(201);
    expect(await container.agents.get(publishedAgent.id)).toMatchObject({
      marketListed: true,
      marketCategory: "research",
    });
  });
});
