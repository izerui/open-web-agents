import type { Subject } from "@/lib/modules/access/domain/grants";
import type { Principal } from "@/lib/modules/access/domain/principal";
import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryListingRequestRepo } from "../adapters/in-memory-listing-request-repo";
import { ListingRequests } from "../application/listing-requests";
import { fixture, publishedAgent } from "./fixture";
import { listingRequestContract } from "./listing-request-contract";

const web = (userId: string, role: "admin" | "user" = "user"): Principal => ({
  type: "web",
  userId,
  role,
});
const subj = (userId: string, role: "admin" | "user" = "user"): Subject => ({ userId, role });
const OWNER = [web("owner"), subj("owner")] as const;
const ADMIN = [web("admin", "admin"), subj("admin", "admin")] as const;

listingRequestContract("上架申请仓储(内存实现)", () => new InMemoryListingRequestRepo(), "mem");

describe("ListingRequests:申请与审核的规则", () => {
  let container: Awaited<ReturnType<typeof fixture>>;
  let service: ListingRequests;
  let clock = 1000;

  beforeEach(async () => {
    container = await fixture();
    clock = 1000;
    let n = 0;
    service = new ListingRequests({
      repo: new InMemoryListingRequestRepo(),
      releases: container.releases,
      market: container.market,
      now: () => ++clock,
      newId: () => `req-${++n}`,
    });
  });

  const agent = async (id = publishedAgent.id) => {
    const a = await container.agents.get(id);
    if (!a) throw new Error("missing agent");
    return a;
  };

  it("所有者申请:取当前发布版,带说明", async () => {
    const r = await service.submit(...OWNER, await agent(), { note: "  财务部在用  " });
    expect(r).toMatchObject({
      id: "req-1",
      agentId: publishedAgent.id,
      version: 1,
      requesterId: "owner",
      note: "财务部在用",
      status: "pending",
    });
    expect(await service.latest(...OWNER, await agent())).toMatchObject({ id: "req-1" });
  });

  it("管理员可以代为申请;别人(含可编辑的协作者)和 API Key 不行", async () => {
    await expect(service.submit(...ADMIN, await agent(), {})).resolves.toMatchObject({
      requesterId: "admin",
    });
    await expect(
      service.submit(web("writer"), subj("writer"), await agent(), {}),
    ).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      service.submit(
        { type: "apiKey", keyId: "k", ownerId: "owner" },
        subj("owner"),
        await agent(),
        {},
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      service.latest(web("writer"), subj("writer"), await agent()),
    ).rejects.toMatchObject({
      status: 403,
    });
  });

  it("未发布 → 409 not_published;已有待审 → 409 pending_exists;已上架 → 409 already_listed", async () => {
    await container.agents.upsert({ ...publishedAgent, id: "draft-only" });
    await expect(service.submit(...OWNER, await agent("draft-only"), {})).rejects.toMatchObject({
      status: 409,
      code: "not_published",
    });
    await service.submit(...OWNER, await agent(), {});
    await expect(service.submit(...OWNER, await agent(), {})).rejects.toMatchObject({
      status: 409,
      code: "pending_exists",
    });
    await container.agents.setMarketListing(publishedAgent.id, {
      listed: true,
      category: "general",
    });
    const fresh = new ListingRequests({
      repo: new InMemoryListingRequestRepo(),
      releases: container.releases,
      market: container.market,
    });
    await expect(fresh.submit(...OWNER, await agent(), {})).rejects.toMatchObject({
      status: 409,
      code: "already_listed",
    });
  });

  it("已上架后发了新版:可以提交更新审核;通过的是申请里的那一版,之后再发的不算", async () => {
    const first = await service.submit(...OWNER, await agent(), { category: "research" });
    await service.decide(ADMIN[0], first.id, { action: "approve" });
    expect(await agent()).toMatchObject({ marketListed: true, marketVersion: 1 });

    const publish = async (name: string) => {
      await container.agents.upsert({ ...(await agent()), name });
      await container.releases.publish(await agent(), "owner");
    };
    await publish("v2");
    // 发新版不改市场版本
    expect((await agent()).marketVersion).toBe(1);
    const update = await service.submit(...OWNER, await agent(), {});
    expect(update).toMatchObject({ version: 2, status: "pending" });

    // 审核期间作者又发了 v3:通过的仍是 v2,类别沿用市场上的
    await publish("v3");
    const decided = await service.decide(ADMIN[0], update.id, { action: "approve" });
    expect(decided).toMatchObject({ status: "approved", category: "research", version: 2 });
    expect(await agent()).toMatchObject({
      marketVersion: 2,
      marketCategory: "research",
      publishedVersion: 3,
    });

    // 驳回更新审核:市场版本不动
    const third = await service.submit(...OWNER, await agent(), {});
    await service.decide(ADMIN[0], third.id, { action: "reject", reason: "效果变差" });
    expect((await agent()).marketVersion).toBe(2);
  });

  it("MCP 里写死了密钥:不能申请上架(上架后所有使用者会共用它),改成变量后可以", async () => {
    const a = await agent();
    const leaky = {
      ...a,
      config: {
        ...a.config,
        mcpServers: [
          { name: "gh", type: "stdio" as const, command: "npx", env: { GITHUB_TOKEN: "ghp_x" } },
        ],
      },
    };
    await container.agents.upsert(leaky);
    await container.releases.publish((await agent()) as typeof a, "owner");
    await expect(service.submit(...OWNER, await agent(), {})).rejects.toMatchObject({
      status: 409,
      code: "hardcoded_secrets",
      message: expect.stringContaining("MCP「gh」的环境变量 GITHUB_TOKEN"),
    });
    // 改成每人自己填的变量,重新发布后就能申请
    await container.agents.upsert({
      ...leaky,
      config: {
        ...leaky.config,
        mcpServers: [
          { name: "gh", type: "stdio" as const, command: "npx", env: { GITHUB_TOKEN: "{{GH}}" } },
        ],
        variables: [{ name: "GH", required: true, secret: true }],
      },
    });
    await container.releases.publish((await agent()) as typeof a, "owner");
    await expect(service.submit(...OWNER, await agent(), {})).resolves.toMatchObject({
      status: "pending",
    });
  });

  it("说明必须是不超过 500 字的字符串", async () => {
    await expect(service.submit(...OWNER, await agent(), { note: 3 })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      service.submit(...OWNER, await agent(), { note: "长".repeat(501) }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(service.submit(...OWNER, await agent(), null)).resolves.toMatchObject({
      status: "pending",
    });
  });

  it("申请可带类别(须为市场类别);不带为空", async () => {
    const r = await service.submit(...OWNER, await agent(), { category: "research" });
    expect(r.requestedCategory).toBe("research");
    expect((await service.latest(...OWNER, await agent()))?.requestedCategory).toBe("research");
    await service.decide(ADMIN[0], r.id, { action: "reject", reason: "x" });
    for (const category of ["unknown", 3, ""]) {
      await expect(service.submit(...OWNER, await agent(), { category })).rejects.toMatchObject({
        status: 400,
        code: "invalid_category",
      });
    }
    const plain = await service.submit(...OWNER, await agent(), { category: null });
    expect(plain.requestedCategory).toBeUndefined();
  });

  it("通过时不传类别就用申请里的类别;传了以管理员选的为准", async () => {
    const r = await service.submit(...OWNER, await agent(), { category: "content" });
    const done = await service.decide(ADMIN[0], r.id, { action: "approve" });
    expect(done).toMatchObject({
      status: "approved",
      requestedCategory: "content",
      category: "content",
    });
    expect((await container.agents.get(publishedAgent.id))?.marketCategory).toBe("content");
  });

  it("通过:上架到指定类别并记下处理人;再处理一次 → 409 not_pending", async () => {
    const r = await service.submit(...OWNER, await agent(), {});
    const done = await service.decide(ADMIN[0], r.id, { action: "approve", category: "research" });
    expect(done).toMatchObject({
      status: "approved",
      category: "research",
      decidedBy: "admin",
    });
    expect(done.decidedAt).toBeGreaterThan(r.createdAt);
    expect(await container.agents.get(publishedAgent.id)).toMatchObject({
      marketListed: true,
      marketCategory: "research",
    });
    await expect(
      service.decide(ADMIN[0], r.id, { action: "reject", reason: "x" }),
    ).rejects.toMatchObject({ status: 409, code: "not_pending" });
  });

  it("驳回必须写理由;驳回不改上架状态", async () => {
    const r = await service.submit(...OWNER, await agent(), {});
    await expect(service.decide(ADMIN[0], r.id, { action: "reject" })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      service.decide(ADMIN[0], r.id, { action: "reject", reason: "   " }),
    ).rejects.toMatchObject({ status: 400 });
    const done = await service.decide(ADMIN[0], r.id, {
      action: "reject",
      reason: "说明里没写用途",
    });
    expect(done).toMatchObject({ status: "rejected", reason: "说明里没写用途" });
    expect((await container.agents.get(publishedAgent.id))?.marketListed).not.toBe(true);
  });

  it("通过时类别必须有效;动作未知 → 400;申请不存在 → 404", async () => {
    const r = await service.submit(...OWNER, await agent(), {});
    for (const body of [
      { action: "approve" },
      { action: "approve", category: "unknown" },
      { action: "maybe" },
      null,
    ]) {
      await expect(service.decide(ADMIN[0], r.id, body)).rejects.toMatchObject({ status: 400 });
    }
    await expect(
      service.decide(ADMIN[0], "missing", { action: "reject", reason: "x" }),
    ).rejects.toMatchObject({ status: 404 });
    expect((await service.latest(...OWNER, await agent()))?.status).toBe("pending");
  });

  it("只有管理员能看队列和处理", async () => {
    const r = await service.submit(...OWNER, await agent(), {});
    await expect(service.list(web("owner"))).rejects.toMatchObject({ status: 403 });
    await expect(
      service.decide(web("owner"), r.id, { action: "approve", category: "general" }),
    ).rejects.toMatchObject({ status: 403 });
    expect((await service.list(ADMIN[0], "pending")).map((x) => x.id)).toEqual([r.id]);
    expect(await service.list(ADMIN[0], "approved")).toEqual([]);
    await expect(service.list(ADMIN[0], "bogus")).rejects.toMatchObject({ status: 400 });
  });

  it("作者撤回待审核的申请:状态 withdrawn,之后可重新提交;别人不能撤;管理员不能再处理", async () => {
    const r = await service.submit(...OWNER, await agent(), {});
    await expect(
      service.withdraw(web("other"), subj("other"), await agent(), r.id),
    ).rejects.toMatchObject({ status: 403 });
    await expect(service.withdraw(...OWNER, await agent(), "older")).rejects.toMatchObject({
      status: 409,
    });
    const w = await service.withdraw(...OWNER, await agent(), r.id);
    expect(w).toMatchObject({
      id: r.id,
      status: "withdrawn",
      reason: "作者撤回",
      decidedBy: "owner",
    });
    await expect(
      service.decide(ADMIN[0], r.id, { action: "approve", category: "general" }),
    ).rejects.toMatchObject({ status: 409, code: "not_pending" });
    await expect(service.withdraw(...OWNER, await agent(), r.id)).rejects.toMatchObject({
      status: 409,
      code: "no_pending",
    });
    expect(await service.list(ADMIN[0], "pending")).toEqual([]);
    expect((await service.list(ADMIN[0], "withdrawn")).map((x) => x.id)).toEqual([r.id]);
    await expect(service.submit(...OWNER, await agent(), {})).resolves.toMatchObject({
      status: "pending",
    });
  });

  it("closePending:关掉待审核的申请(下架、删除时用);没有待审的返回 null", async () => {
    expect(await service.closePending(publishedAgent.id, "owner", "作者下架")).toBeNull();
    const r = await service.submit(...OWNER, await agent(), {});
    expect(await service.closePending(publishedAgent.id, "owner", "智能体已删除")).toMatchObject({
      id: r.id,
      status: "withdrawn",
      reason: "智能体已删除",
    });
  });
});

describe("AgentMarket.unlistOwn:作者自己下架", () => {
  it("所有者与管理员可以下架,不用审核;别人、API Key 不行;没上架 → 409", async () => {
    const container = await fixture();
    const agent = async () => {
      const a = await container.agents.get(publishedAgent.id);
      if (!a) throw new Error("missing agent");
      return a;
    };
    await expect(container.market.unlistOwn(...OWNER, await agent())).rejects.toMatchObject({
      status: 409,
      code: "not_listed",
    });
    await container.agents.setMarketListing(publishedAgent.id, {
      listed: true,
      category: "research",
    });
    await expect(
      container.market.unlistOwn(web("other"), subj("other"), await agent()),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      container.market.unlistOwn(
        { type: "apiKey", keyId: "k", ownerId: "owner" },
        subj("owner"),
        await agent(),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(container.market.unlistOwn(...OWNER, await agent())).resolves.toMatchObject({
      listed: false,
    });
    expect(await agent()).toMatchObject({ marketListed: false, marketVersion: undefined });
  });
});
