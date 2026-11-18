import {
  type Principal,
  agentAccessLevel,
  canInvokeAgent,
} from "@/lib/modules/access/domain/principal";
import { describe, expect, it } from "vitest";
import { fixture, publishedAgent } from "./fixture";

const admin: Principal = { type: "web", userId: "admin", role: "admin" };
const user: Principal = { type: "web", userId: "customer", role: "user" };
const subject = { userId: "customer", role: "user" as const };
const listing = { listed: true, category: "research" };

describe("market use-only catalog", () => {
  it("lists only published market resources and searches published text, never drafts", async () => {
    const h = await fixture();
    expect(await h.market.list(user, subject)).toEqual([]);
    await h.market.setListing(admin, publishedAgent.id, listing);
    expect(
      await h.market.list(user, subject, { search: "published", category: "research" }),
    ).toHaveLength(1);
    expect(await h.market.list(user, subject, { search: "Draft secret" })).toEqual([]);
    expect(await h.market.list(user, subject, { category: "content" })).toEqual([]);
    await expect(h.market.list(user, subject, { category: "made-up" })).rejects.toMatchObject({
      status: 400,
    });
  });

  it("exports a whitelist with contracts/starters/model and no definitions or credentials", async () => {
    const h = await fixture();
    await h.market.setListing(admin, publishedAgent.id, listing);
    const view = await h.market.detail(user, subject, publishedAgent.id);
    expect(view).toMatchObject({
      name: publishedAgent.name,
      publishedVersion: 1,
      canRead: false,
      config: {
        model: "sonnet",
        inputSchema: publishedAgent.config.inputSchema,
        outputSchema: publishedAgent.config.outputSchema,
        starters: ["Public starter"],
      },
    });
    for (const key of [
      "systemPrompt",
      "skillPackages",
      "mcpServers",
      "escapeHatch",
      "tools",
      "subagents",
    ]) {
      expect(view.config).not.toHaveProperty(key);
    }
    expect(view).not.toHaveProperty("ownerId");
    expect(view).not.toHaveProperty("webhookUrl");
    expect(JSON.stringify(view)).not.toMatch(/secret|private-|Draft/);
  });

  it("detail lists up to 3 recent versions (≤ market version) with date and note only", async () => {
    const h = await fixture();
    await h.market.setListing(admin, publishedAgent.id, listing);
    for (const note of ["第二版", "第三版", "第四版", "第五版"]) {
      const a = await h.agents.get(publishedAgent.id);
      if (!a) throw new Error("missing agent");
      await h.agents.upsert({ ...a, description: `${a.description} ${note}` });
      await h.releases.publish((await h.agents.get(publishedAgent.id)) as typeof a, "owner", note);
    }
    // 之后发的版本都没审核:市场仍只有上架时的 v1
    let view = await h.market.detail(user, subject, publishedAgent.id);
    expect(view.publishedVersion).toBe(1);
    expect(view.recentVersions.map((v) => v.version)).toEqual([1]);
    // 审核通过 v4:v5 还没审过,不算「对市场发布过的版本说明」
    await h.market.approveListing(admin, publishedAgent.id, { version: 4 });
    view = await h.market.detail(user, subject, publishedAgent.id);
    expect(view.recentVersions.map((v) => [v.version, v.note])).toEqual([
      [4, "第四版"],
      [3, "第三版"],
      [2, "第二版"],
    ]);
    for (const v of view.recentVersions) {
      expect(typeof v.createdAt).toBe("number");
      expect(Object.keys(v).sort()).toEqual(["createdAt", "note", "version"]);
    }
  });

  it("market users get the reviewed version: new publishes and rollbacks don't reach the market", async () => {
    const h = await fixture();
    await h.market.setListing(admin, publishedAgent.id, listing);
    const a = await h.agents.get(publishedAgent.id);
    if (!a) throw new Error("missing agent");
    await h.agents.upsert({ ...a, name: "Unreviewed v2", description: "unreviewed" });
    await h.releases.publish((await h.agents.get(publishedAgent.id)) as typeof a, "owner");

    const listed = await h.market.list(user, subject);
    expect(listed.map((i) => [i.name, i.publishedVersion, i.marketVersion])).toEqual([
      ["Published researcher", 1, 1],
    ]);
    const detail = await h.market.detail(user, subject, publishedAgent.id);
    expect(detail.name).toBe("Published researcher");
    expect(JSON.stringify(detail)).not.toContain("unreviewed");
    // 只凭市场使用权:调用判定为 market,跑的是市场版本
    expect(await h.auth.assertCanInvoke(user, publishedAgent.id)).toBe("market");

    // 管理员改类别不会顺手把市场换成未审核的 v2
    await h.market.setListing(admin, publishedAgent.id, { listed: true, category: "content" });
    expect((await h.agents.get(publishedAgent.id))?.marketVersion).toBe(1);
    // 审核通过后才换成 v2
    await h.market.approveListing(admin, publishedAgent.id, { version: 2 });
    expect((await h.market.detail(user, subject, publishedAgent.id)).name).toBe("Unreviewed v2");
    // 下架清空市场版本;再直接上架即管理员审过当前发布版
    await h.market.setListing(admin, publishedAgent.id, { listed: false, category: "content" });
    expect((await h.agents.get(publishedAgent.id))?.marketVersion).toBeUndefined();
  });

  it("grants invocation without granting read/write, including API keys", async () => {
    const h = await fixture();
    await h.market.setListing(admin, publishedAgent.id, listing);
    const a = await h.agents.get(publishedAgent.id);
    if (!a) throw new Error("missing agent");
    expect(canInvokeAgent(user, a, subject).allowed).toBe(true);
    expect(agentAccessLevel(user, a, subject)).toBe("none");
    const key: Principal = { type: "apiKey", keyId: "key", ownerId: subject.userId, agentId: a.id };
    expect(canInvokeAgent(key, a, subject).allowed).toBe(true);
    expect(agentAccessLevel(key, a, subject)).toBe("none");
    expect(canInvokeAgent({ ...key, agentId: "different" }, a, subject).allowed).toBe(false);
    await h.auth.assertCanInvoke(user, a.id);
  });

  it("unlisting stops new invocation (shares included) but keeps share records and history", async () => {
    const h = await fixture();
    await h.market.setListing(admin, publishedAgent.id, listing);
    await h.sessions.create({
      id: "history",
      agentId: publishedAgent.id,
      ownerId: subject.userId,
      workspaceDir: "/unused",
    });
    await h.market.setListing(admin, publishedAgent.id, { ...listing, listed: false });
    await expect(h.auth.assertCanInvoke(user, publishedAgent.id)).rejects.toMatchObject({
      status: 403,
    });
    await expect(h.market.detail(user, subject, publishedAgent.id)).rejects.toMatchObject({
      status: 404,
    });
    expect(await h.sessions.get("history")).not.toBeNull();
    await h.auth.assertSessionAccess(user, "history");
    // 分享记录随下架失效、但不删:重新上架后自动恢复
    const grant = await h.grants.grant({
      id: "share-to-customer",
      resourceId: publishedAgent.id,
      resourceType: "agent",
      principalType: "user",
      principalId: subject.userId,
      permission: "use",
    });
    await expect(h.auth.assertCanInvoke(user, publishedAgent.id)).rejects.toMatchObject({
      status: 403,
    });
    await h.market.setListing(admin, publishedAgent.id, listing);
    expect(await h.grants.listForType("agent")).toEqual([grant]);
    expect(await h.auth.assertCanInvoke(user, publishedAgent.id)).toBe("market");
    // 分享不授予读、改权限
    const a = await h.agents.get(publishedAgent.id);
    if (!a) throw new Error("missing agent");
    expect(agentAccessLevel(user, a, subject)).toBe("none");
  });

  it.each([
    { type: "web", userId: "owner", role: "user" },
    { type: "apiKey", keyId: "admin-key", ownerId: "admin" },
  ] as Principal[])("rejects non-admin or API-key listing management %#", async (principal) => {
    const h = await fixture();
    await expect(h.market.setListing(principal, publishedAgent.id, listing)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      h.market.list(principal, { userId: "admin", role: "admin" }, { manage: true }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("does not list an unpublished or private system executor even for admins", async () => {
    const h = await fixture();
    await h.agents.upsert({ ...publishedAgent, id: "unpublished" });
    await h.agents.upsert({ ...publishedAgent, id: "agent-architect" });
    await h.releases.publish({ ...publishedAgent, id: "agent-architect" }, "admin");
    await expect(h.market.setListing(admin, "unpublished", listing)).rejects.toMatchObject({
      code: "not_published",
    });
    await expect(h.market.setListing(admin, "agent-architect", listing)).rejects.toMatchObject({
      status: 404,
    });
    const candidates = await h.market.list(
      admin,
      { userId: "admin", role: "admin" },
      {
        manage: true,
      },
    );
    expect(candidates.map((a) => a.id)).toEqual([publishedAgent.id]);
    expect(await h.agents.setMarketListing("agent-architect", listing)).toBe(false);
  });

  it("ordinary upsert cannot set or clear market metadata, including on first insert", async () => {
    const h = await fixture();
    const fresh = await h.agents.upsert({
      ...publishedAgent,
      id: "new",
      marketListed: true,
      marketCategory: "content",
    });
    expect(fresh.marketListed).toBe(false);
    expect(fresh.marketCategory).toBeUndefined();
    await h.market.setListing(admin, publishedAgent.id, listing);
    const saved = await h.agents.upsert({
      ...publishedAgent,
      marketListed: false,
      marketCategory: "content",
    });
    expect(saved).toMatchObject({
      marketListed: true,
      marketCategory: "research",
      publishedVersion: 1,
    });
  });

  it.each([
    null,
    [],
    {},
    { listed: "true", category: "research" },
    { listed: true, category: "invalid" },
    { ...listing, ownerId: "attacker" },
  ])("rejects invalid management payload %#", async (raw) => {
    const h = await fixture();
    await expect(h.market.setListing(admin, publishedAgent.id, raw)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("missing published snapshots and deleted agents are never returned", async () => {
    const h = await fixture();
    await h.market.setListing(admin, publishedAgent.id, listing);
    // 市场版本指向一个不存在的快照
    await h.agents.setMarketListing(publishedAgent.id, { ...listing, version: 999 });
    expect(await h.market.list(user, subject)).toEqual([]);
    await expect(h.market.detail(user, subject, publishedAgent.id)).rejects.toMatchObject({
      status: 404,
    });
    await h.agents.softDelete(publishedAgent.id, Date.now());
    expect(
      await h.market.list(admin, { userId: "admin", role: "admin" }, { manage: true }),
    ).toEqual([]);
  });
});
