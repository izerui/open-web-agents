import type { Grant, Subject } from "@/lib/modules/access/domain/grants";
import type { GrantRepo } from "@/lib/modules/access/ports";
import { UNGATED } from "@/lib/modules/agent/application/__tests__/ungated";
import type { StoragePort } from "@/lib/modules/artifacts/ports";
import { InMemoryRunRepo } from "@/lib/modules/run/adapters/in-memory-run-repo";
import { InMemorySessionRepo } from "@/lib/modules/session/adapters/in-memory-session-repo";
import { describe, expect, it, vi } from "vitest";
import { InMemoryAgentRepo } from "../../adapters/in-memory-agent-repo";
import { InMemoryAgentVersionRepo } from "../../adapters/in-memory-agent-version-repo";
import { catalogView } from "../../domain/__tests__/model-catalog";
import {
  DRAFT_FILE,
  type DesignDraft,
  draftOf,
  mcpBaselineOf,
  resourceRef,
} from "../../domain/design";
import { contentHash, snapshotOf } from "../../domain/release";
import { DESIGN_EXECUTOR_ID } from "../../domain/system-agent";
import type { Agent } from "../../ports";
import { AgentDesigner, type DesignTx, type DesignerDeps } from "../designer";
import { AgentReleases } from "../releases";

const owner: Subject = { userId: "owner" };
const target: Agent = {
  id: "target",
  ownerId: owner.userId,
  name: "Original",
  icon: "icon",
  webhookUrl: "https://hooks.example.test/result",
  config: { systemPrompt: "Original prompt", model: "sonnet", escapeHatch: { custom: true } },
};
const source: Agent = {
  id: "source",
  ownerId: owner.userId,
  name: "Resources",
  config: {
    systemPrompt: "Resources",
    model: "sonnet",
    skillPackages: [
      {
        name: "report",
        description: "Existing skill",
        files: { "SKILL.md": "# Report", "scripts/report.sh": "private-script" },
      },
    ],
    mcpServers: [
      {
        name: "search",
        type: "http",
        url: "https://example.test/mcp?token=secret-token",
        env: { KEY: "secret-env" },
      },
    ],
  },
};
const validDraft = (): DesignDraft => ({
  ...draftOf(),
  name: "New agent",
  systemPrompt: "New prompt",
});

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("missing test fixture");
  return value;
}

async function setup(opts: { target?: Agent; legacy?: boolean } = {}) {
  const agents = new InMemoryAgentRepo([source, ...(opts.target ? [opts.target] : [])]);
  const sessions = new InMemorySessionRepo();
  const runs = new InMemoryRunRepo();
  let grantsList: Grant[] = [];
  const grants: GrantRepo = {
    listForResource: async (_, id) => grantsList.filter((g) => g.resourceId === id),
    listForType: async () => grantsList,
    grant: async (g) => {
      grantsList.push(g);
      return g;
    },
    revoke: async (id) => {
      grantsList = grantsList.filter((g) => g.id !== id);
    },
    revokeAllForResource: async (_, id) => {
      grantsList = grantsList.filter((g) => g.resourceId !== id);
    },
  };
  const files = new Map<string, Buffer>();
  const storage: StoragePort = {
    tree: vi.fn(async () => []),
    preview: vi.fn(),
    read: vi.fn(async (_, path) => {
      const bytes = files.get(path);
      if (!bytes) throw new Error("ENOENT");
      return { bytes, mime: "application/json" };
    }),
    stream: vi.fn(async () => {
      throw new Error("not implemented in test");
    }),
    write: vi.fn(async (_, path, bytes) => {
      files.set(path, bytes);
    }),
  };
  const busy = vi.fn(async () => false);
  const enqueue = vi.fn<DesignTx["enqueue"]>(async () => {});
  const inSession: DesignerDeps["inSession"] = (id, fn) =>
    sessions.withWorkspaceLock(id, () => fn({ agents, sessions, runs, busy, enqueue }));
  const designer = new AgentDesigner({
    inSession,
    storage,
    allowStdioMcp: false,
    modelCatalogView: async () => catalogView(),
  });
  await sessions.create({
    id: "design",
    agentId: DESIGN_EXECUTOR_ID,
    ownerId: owner.userId,
    source: "design",
    workspaceDir: "/design-test",
    designTargetAgentId: opts.target?.id,
    designState: opts.legacy
      ? undefined
      : {
          baseHash: opts.target ? contentHash(snapshotOf(opts.target)) : null,
          resourceAgentIds: opts.target ? [opts.target.id] : [],
          draft: opts.target ? draftOf(opts.target) : validDraft(),
          mcpBaseline: opts.target ? mcpBaselineOf(opts.target) : undefined,
        },
  });
  const inspect = async () => {
    const view = await designer.inspect(owner, "design");
    if (view.legacy) throw new Error("expected initialized design");
    return view;
  };
  const edit = async (draft: DesignDraft, resourceAgentIds?: string[]) => {
    const view = await inspect();
    return designer.update(owner, "design", { revision: view.revision, draft, resourceAgentIds });
  };
  return { agents, sessions, runs, grants, storage, files, busy, enqueue, designer, inspect, edit };
}

describe("AgentDesigner", () => {
  it("creates once, associates the design with its target and edits the same agent", async () => {
    const h = await setup();
    const first = await h.designer.apply(owner, "design", (await h.inspect()).previewToken);
    expect(first).toMatchObject({
      created: true,
      saved: { ownerId: owner.userId, name: "New agent" },
    });
    expect((await h.sessions.get("design"))?.designTargetAgentId).toBe(first.agent.id);
    expect((await h.inspect()).conflict).toBe(false);
    await h.edit({ ...(await h.inspect()).draft, systemPrompt: "Edited prompt" });
    const second = await h.designer.apply(owner, "design", (await h.inspect()).previewToken);
    expect(second).toMatchObject({ created: false, agent: first.agent });
    expect((await h.agents.get(first.agent.id))?.config.systemPrompt).toBe("Edited prompt");
    expect(await h.agents.list()).toHaveLength(2);
  });

  it("preserves ownership, webhook, icon, escape hatch and the released snapshot", async () => {
    const h = await setup({ target });
    const versions = new InMemoryAgentVersionRepo(h.agents);
    const releases = new AgentReleases(h.agents, versions, UNGATED);
    const published = await releases.publish(target, owner.userId);
    await h.edit({ ...draftOf(target), systemPrompt: "Unpublished edit" });
    const result = await h.designer.apply(owner, "design", (await h.inspect()).previewToken);
    expect(result.saved).toMatchObject({
      ownerId: target.ownerId,
      icon: target.icon,
      webhookUrl: target.webhookUrl,
      publishedVersion: 1,
      publishedHash: published.contentHash,
      config: { systemPrompt: "Unpublished edit", escapeHatch: target.config.escapeHatch },
    });
    expect(await releases.resolve(result.saved)).toMatchObject({
      version: 1,
      config: { systemPrompt: target.config.systemPrompt },
    });
    expect(await versions.get(target.id, 1)).toEqual(published);
  });

  it("requires reset for legacy sessions and reloads the current target", async () => {
    const h = await setup({ target, legacy: true });
    expect(await h.designer.inspect(owner, "design")).toMatchObject({ legacy: true });
    await expect(h.designer.apply(owner, "design", "token")).rejects.toMatchObject({
      code: "design_legacy",
    });
    await expect(h.designer.update(owner, "design", { draft: validDraft() })).rejects.toMatchObject(
      { code: "design_legacy" },
    );
    await expect(h.designer.enqueue(owner, "design", "run", "edit")).rejects.toMatchObject({
      code: "design_legacy",
    });
    await h.agents.upsert({ ...target, name: "Current" });
    expect(await h.designer.update(owner, "design", { reset: true })).toMatchObject({
      legacy: false,
      conflict: false,
      draft: { name: "Current" },
    });
  });

  it("rejects foreign, missing, deleted, ordinary and wrong-executor sessions", async () => {
    const h = await setup();
    for (const subject of [{ userId: "other" }, { userId: "admin", role: "admin" as const }]) {
      await expect(h.designer.inspect(subject, "design")).rejects.toMatchObject({ status: 404 });
      await expect(h.designer.update(subject, "design", { reset: true })).rejects.toMatchObject({
        status: 404,
      });
      await expect(h.designer.apply(subject, "design", "token")).rejects.toMatchObject({
        status: 404,
      });
      await expect(h.designer.enqueue(subject, "design", "run", "edit")).rejects.toMatchObject({
        status: 404,
      });
    }
    await expect(h.designer.inspect(owner, "missing")).rejects.toMatchObject({ status: 404 });
    for (const input of [
      { id: "ordinary", source: "web" as const, agentId: DESIGN_EXECUTOR_ID },
      { id: "wrong", source: "design" as const, agentId: "normal-agent" },
    ]) {
      await h.sessions.create({ ...input, ownerId: owner.userId, workspaceDir: "/unused" });
      await expect(h.designer.apply(owner, input.id, "token")).rejects.toMatchObject({
        status: 404,
      });
    }
    await h.sessions.update("design", { status: "deleted" });
    await expect(h.designer.inspect(owner, "design")).rejects.toMatchObject({ status: 404 });
  });

  it("recordOutcomes:按轮次存改动的处理结果,同一节覆盖;不改 revision / previewToken,预览里带回", async () => {
    const h = await setup({ target });
    const before = await h.inspect();
    expect(before.outcomes).toEqual({});
    await h.designer.recordOutcomes(owner, "design", {
      turnKey: "run-1",
      outcomes: [
        { section: "prompt", count: 2, applied: true },
        { section: "contract", count: 1, applied: false },
      ],
    });
    const out = await h.designer.recordOutcomes(owner, "design", {
      turnKey: "run-1",
      outcomes: [{ section: "prompt", count: 3, applied: false }],
    });
    expect(out["run-1"]).toEqual([
      { section: "contract", count: 1, applied: false },
      { section: "prompt", count: 3, applied: false },
    ]);
    const after = await h.inspect();
    expect(after.outcomes).toEqual(out);
    // 记录不算草稿变化:revision 与 previewToken 不变,正在进行的按节应用不会因此失败
    expect(after.revision).toBe(before.revision);
    expect(after.previewToken).toBe(before.previewToken);
    // 载入当前草稿、应用之后记录仍在
    await h.designer.update(owner, "design", { revision: after.revision, reset: true });
    expect((await h.inspect()).outcomes).toEqual(out);
  });

  it("workspaceOf:附件上传只给本人的设计会话工作目录", async () => {
    const h = await setup();
    expect(await h.designer.workspaceOf(owner, "design")).toEqual({
      sessionId: "design",
      workspaceDir: "/design-test",
    });
    for (const subject of [{ userId: "other" }, { userId: "admin", role: "admin" as const }]) {
      await expect(h.designer.workspaceOf(subject, "design")).rejects.toMatchObject({
        status: 404,
      });
    }
  });

  it("recordOutcomes:只有本人的设计会话;输入不合法 400", async () => {
    const h = await setup();
    const ok = { turnKey: "run-1", outcomes: [{ section: "prompt", count: 1, applied: true }] };
    await expect(
      h.designer.recordOutcomes({ userId: "other" }, "design", ok),
    ).rejects.toMatchObject({ status: 404 });
    for (const bad of [
      { turnKey: "", outcomes: ok.outcomes },
      { turnKey: "a/b", outcomes: ok.outcomes },
      { turnKey: "x".repeat(65), outcomes: ok.outcomes },
      { turnKey: "run-1", outcomes: [] },
      { turnKey: "run-1", outcomes: "no" },
      { turnKey: "run-1", outcomes: [{ section: "prompt", count: -1, applied: true }] },
      { turnKey: "run-1", outcomes: [{ section: "prompt", count: 1.5, applied: true }] },
      { turnKey: "run-1", outcomes: [{ section: "<b>", count: 1, applied: true }] },
      { turnKey: "run-1", outcomes: [{ section: "prompt", count: 1, applied: "yes" }] },
      { turnKey: "run-1", outcomes: Array.from({ length: 21 }, () => ok.outcomes[0]) },
    ]) {
      await expect(h.designer.recordOutcomes(owner, "design", bad)).rejects.toMatchObject({
        status: 400,
      });
    }
    expect((await h.inspect()).outcomes).toEqual({});
  });

  it("recordOutcomes:只保留最近 200 轮", async () => {
    const h = await setup();
    for (let i = 0; i < 205; i++) {
      await h.designer.recordOutcomes(owner, "design", {
        turnKey: `run-${i}`,
        outcomes: [{ section: "prompt", count: 1, applied: true }],
      });
    }
    const keys = Object.keys((await h.inspect()).outcomes ?? {});
    expect(keys).toHaveLength(200);
    expect(keys[0]).toBe("run-5");
    expect(keys.at(-1)).toBe("run-204");
  });

  it("rechecks target write access on every operation", async () => {
    const h = await setup({ target });
    const view = await h.inspect();
    await h.agents.upsert({ ...target, ownerId: "other" });
    await expect(h.designer.inspect(owner, "design")).rejects.toMatchObject({ status: 403 });
    await expect(
      h.designer.update(owner, "design", {
        revision: view.revision,
        reset: true,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(h.designer.apply(owner, "design", view.previewToken)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      h.designer.enqueue(owner, "design", "run", "edit", view.revision),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("requires current revision for edits, resets and enqueue; requires current preview for apply", async () => {
    const h = await setup();
    const old = await h.inspect();
    await h.edit({ ...old.draft, name: "Changed" });
    for (const revision of [undefined, old.revision]) {
      await expect(
        h.designer.update(owner, "design", {
          revision,
          reset: true,
        }),
      ).rejects.toMatchObject({ code: "design_changed" });
      await expect(
        h.designer.enqueue(owner, "design", "run", "edit", revision),
      ).rejects.toMatchObject({ code: "design_changed" });
    }
    for (const token of [undefined, old.previewToken]) {
      await expect(h.designer.apply(owner, "design", token)).rejects.toMatchObject({
        code: "preview_changed",
      });
    }
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(await h.agents.list()).toHaveLength(1);
  });

  it("detects target edits and can reset without overwriting the other editor", async () => {
    const h = await setup({ target });
    const old = await h.inspect();
    await h.agents.upsert({ ...target, name: "Other editor" });
    expect((await h.inspect()).conflict).toBe(true);
    await expect(h.designer.apply(owner, "design", old.previewToken)).rejects.toMatchObject({
      code: "target_changed",
    });
    expect((await h.agents.get(target.id))?.name).toBe("Other editor");
    expect(
      await h.designer.update(owner, "design", { revision: old.revision, reset: true }),
    ).toMatchObject({
      conflict: false,
      draft: { name: "Other editor" },
    });
  });

  it("设计进行中有人传了资料:不算目标被修改,保存时沿用目标当前的资料", async () => {
    const h = await setup({ target });
    await h.agents.setKnowledge(target.id, ["doc-1"]);
    const view = await h.inspect();
    expect(view.conflict).toBe(false);
    expect(view.changes.some((c) => c.path.includes("knowledge"))).toBe(false);
    await h.edit({ ...view.draft, systemPrompt: "Edited with docs" });
    const saved = await h.designer.apply(owner, "design", (await h.inspect()).previewToken);
    expect(saved.saved.config).toMatchObject({
      systemPrompt: "Edited with docs",
      knowledge: ["doc-1"],
    });
  });

  it("refuses writes while AI is pending/running without changing state or workspace", async () => {
    const h = await setup();
    const view = await h.inspect();
    const before = await h.sessions.get("design");
    h.busy.mockResolvedValue(true);
    await expect(
      h.designer.update(owner, "design", {
        revision: view.revision,
        reset: true,
      }),
    ).rejects.toMatchObject({ code: "design_busy" });
    await expect(h.designer.apply(owner, "design", view.previewToken)).rejects.toMatchObject({
      code: "design_busy",
    });
    await expect(
      h.designer.enqueue(owner, "design", "run", "edit", view.revision),
    ).rejects.toMatchObject({ code: "design_busy" });
    expect(await h.sessions.get("design")).toEqual(before);
    expect(h.storage.write).not.toHaveBeenCalled();
    expect(h.enqueue).not.toHaveBeenCalled();
  });

  it("accepts existing resources, redacts previews and preserves original resource bodies on save", async () => {
    const h = await setup();
    const draft = {
      ...validDraft(),
      skillRefs: [resourceRef(source.id, "skill", "report")],
      mcpRefs: [resourceRef(source.id, "mcp", "search")],
    };
    await h.edit(draft, [source.id]);
    const view = await h.inspect();
    expect(view.issues).toEqual([]);
    for (const secret of ["secret-token", "secret-env"]) {
      expect(JSON.stringify(view)).not.toContain(secret);
    }
    // Skill content IS visible in diff preview (user reviews before saving)
    expect(JSON.stringify(view)).toContain("private-script");
    const saved = await h.designer.apply(owner, "design", view.previewToken);
    expect(saved.saved.config.skillPackages).toEqual(source.config.skillPackages);
    expect(saved.saved.config.mcpServers).toEqual(source.config.mcpServers);
  });

  it("预览带上基线草稿 base:等于目标智能体当前内容的 draftOf,MCP 同样脱敏;新建时为空白基线", async () => {
    const targetWithMcp: Agent = {
      ...target,
      config: { ...target.config, mcpServers: source.config.mcpServers },
    };
    const h = await setup({ target: targetWithMcp });
    await h.edit({ ...draftOf(targetWithMcp), systemPrompt: "Edited prompt" });
    const view = await h.inspect();
    expect(view.base).toEqual(draftOf(targetWithMcp));
    expect(view.base.systemPrompt).toBe("Original prompt");
    expect(view.draft.systemPrompt).toBe("Edited prompt");
    for (const secret of ["secret-token", "secret-env"]) {
      expect(JSON.stringify(view.base)).not.toContain(secret);
    }
    const fresh = await setup();
    expect((await fresh.inspect()).base).toEqual(draftOf(undefined));
  });

  it("bindTarget:无目标的设计会话认领已建的智能体,草稿不变,之后差异相对该智能体、apply 改它", async () => {
    const h = await setup();
    await h.agents.upsert(target);
    const before = await h.inspect();
    const view = await h.designer.update(owner, "design", {
      revision: before.revision,
      bindTarget: target.id,
    });
    if (view.legacy) throw new Error("expected initialized design");
    expect(view.targetId).toBe(target.id);
    expect(view.conflict).toBe(false);
    expect(view.draft).toEqual(before.draft);
    expect(view.base).toEqual(draftOf(target));
    expect(view.resourceAgentIds).toContain(target.id);
    expect(view.changes).toContainEqual(
      expect.objectContaining({ kind: "changed", before: "Original prompt", after: "New prompt" }),
    );
    const session = await h.sessions.get("design");
    expect(session?.designTargetAgentId).toBe(target.id);
    expect(session?.title).toBe("设计:Original");
    expect((await h.inspect()).targetId).toBe(target.id);
    const saved = await h.designer.apply(owner, "design", (await h.inspect()).previewToken);
    expect(saved).toMatchObject({ created: false, agent: { id: target.id } });
    expect(saved.saved.config.systemPrompt).toBe("New prompt");
  });

  it("bindTarget:已有目标 409 design_bound;无写权限 403;revision 不对 409", async () => {
    const bound = await setup({ target });
    await expect(
      bound.designer.update(owner, "design", {
        revision: (await bound.inspect()).revision,
        bindTarget: source.id,
      }),
    ).rejects.toMatchObject({ status: 409, code: "design_bound" });

    const h = await setup();
    await h.agents.upsert({ ...target, ownerId: "someone-else" });
    const view = await h.inspect();
    await expect(
      h.designer.update(owner, "design", { revision: view.revision, bindTarget: target.id }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      h.designer.update(owner, "design", { revision: view.revision, bindTarget: "missing" }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      h.designer.update(owner, "design", { revision: "stale", bindTarget: source.id }),
    ).rejects.toMatchObject({ status: 409, code: "design_changed" });
    expect((await h.sessions.get("design"))?.designTargetAgentId).toBeUndefined();
  });

  it("bindTarget:旧设计(无设计状态)409 design_legacy", async () => {
    const h = await setup({ legacy: true });
    await expect(
      h.designer.update(owner, "design", { bindTarget: source.id }),
    ).rejects.toMatchObject({ status: 409, code: "design_legacy" });
  });

  it("modifying skill content saves the change while MCP secrets are restored from original", async () => {
    const targetWithResources: Agent = {
      ...target,
      config: {
        ...source.config,
        escapeHatch: target.config.escapeHatch,
      },
    };
    const h = await setup({ target: targetWithResources });

    const state = (await h.sessions.get("design"))?.designState;
    if (!state) throw new Error("no state");
    // Simulate AI modifying the skill content
    if (state.draft.skillPackages?.[0]) {
      state.draft.skillPackages[0] = {
        ...state.draft.skillPackages[0],
        files: { ...state.draft.skillPackages[0].files, "SKILL.md": "# Modified by AI" },
      };
    }
    await h.sessions.update("design", { designState: state });

    const view = await h.inspect();
    const saved = await h.designer.apply(owner, "design", view.previewToken);
    // Skill edit is preserved
    expect(saved.saved.config.skillPackages?.[0]?.files["SKILL.md"]).toBe("# Modified by AI");
    // MCP secrets are restored from original (not the redacted ***)
    expect(saved.saved.config.mcpServers?.[0]?.env?.KEY).toBe("secret-env");
    expect(saved.saved.config.mcpServers?.[0]?.url).toContain("secret");
  });

  it("changing MCP host preserves original auth params and does not leak in preview", async () => {
    const targetWithMcp: Agent = {
      ...target,
      config: {
        ...target.config,
        mcpServers: [
          {
            name: "api",
            type: "http",
            url: "https://old.example.com/mcp?token=real-secret&tenant=school",
            env: { KEY: "env-secret" },
          },
        ],
      },
    };
    const h = await setup({ target: targetWithMcp });

    const state = (await h.sessions.get("design"))?.designState;
    if (!state?.draft.mcpServers?.[0]) throw new Error("no mcp in draft");
    // AI changes host, keeps the redacted query params
    state.draft.mcpServers[0] = {
      ...state.draft.mcpServers[0],
      url: "https://new.example.com/mcp?***",
    };
    await h.sessions.update("design", { designState: state });

    const view = await h.inspect();
    // Preview should NOT contain the real secret
    expect(JSON.stringify(view)).not.toContain("real-secret");

    const saved = await h.designer.apply(owner, "design", view.previewToken);
    const savedUrl = saved.saved.config.mcpServers?.[0]?.url;
    // New host applied
    expect(savedUrl).toContain("new.example.com");
    // Original auth params restored
    expect(savedUrl).toContain("token=real-secret");
    expect(savedUrl).toContain("tenant=school");
    // Env secret also restored
    expect(saved.saved.config.mcpServers?.[0]?.env?.KEY).toBe("env-secret");
  });

  it("mcpForCheck:按名称取草稿里 MCP 的真实配置(预览脱敏,测试用还原后的),与保存后一致;不改草稿", async () => {
    const targetWithMcp: Agent = {
      ...target,
      config: {
        ...target.config,
        mcpServers: [
          {
            name: "api",
            type: "http",
            url: "https://old.example.com/mcp?token=real-secret",
            env: { KEY: "env-secret" },
          },
        ],
        variables: [{ name: "X", required: false, secret: true }],
      },
    };
    const h = await setup({ target: targetWithMcp });
    const state = (await h.sessions.get("design"))?.designState;
    if (!state?.draft.mcpServers?.[0]) throw new Error("no mcp in draft");
    // AI 改了主机,保留脱敏的查询串;另外勾选引用来源里的 search
    state.draft.mcpServers[0] = {
      ...state.draft.mcpServers[0],
      url: "https://new.example.com/mcp?***",
    };
    await h.sessions.update("design", { designState: state });
    const view = await h.edit(
      { ...(await h.inspect()).draft, mcpRefs: ['["source","mcp","search"]'] },
      ["target", "source"],
    );
    expect(JSON.stringify(view)).not.toContain("real-secret");
    const before = (await h.sessions.get("design"))?.designState;

    const inline = await h.designer.mcpForCheck(owner, "design", "api");
    expect(inline).toEqual({
      def: expect.objectContaining({
        url: "https://new.example.com/mcp?token=real-secret",
        env: { KEY: "env-secret" },
      }),
      variables: [{ name: "X", required: false, secret: true }],
      targetId: "target",
    });
    const ref = await h.designer.mcpForCheck(owner, "design", "search");
    expect(ref.def).toMatchObject({ url: "https://example.test/mcp?token=secret-token" });
    await expect(h.designer.mcpForCheck(owner, "design", "nope")).rejects.toMatchObject({
      status: 404,
      code: "mcp_not_found",
    });
    // 别人的设计会话:不存在
    await expect(
      h.designer.mcpForCheck({ userId: "other" }, "design", "api"),
    ).rejects.toMatchObject({
      status: 404,
    });
    expect((await h.sessions.get("design"))?.designState).toEqual(before);
    // 测试用的配置与保存后一致
    const saved = await h.designer.apply(owner, "design", (await h.inspect()).previewToken);
    expect(saved.saved.config.mcpServers?.find((m) => m.name === "api")).toEqual(inline.def);
  });

  it("variable template URL: only change path, original hidden params preserved", async () => {
    const targetVarUrl: Agent = {
      ...target,
      config: {
        ...target.config,
        mcpServers: [
          {
            name: "api",
            type: "http",
            url: "https://{{HOST}}/mcp?token={{KEY}}&tenant=school",
          },
        ],
        variables: [
          { name: "HOST", description: "", required: true, secret: false },
          { name: "KEY", description: "", required: true, secret: true },
        ],
      },
    };
    const h = await setup({ target: targetVarUrl });

    const state = (await h.sessions.get("design"))?.designState;
    if (!state?.draft.mcpServers?.[0]) throw new Error("no mcp");
    // AI changes path from /mcp to /v2/mcp, keeps everything else
    state.draft.mcpServers[0] = {
      ...state.draft.mcpServers[0],
      url: "https://{{HOST}}/v2/mcp?token={{KEY}}",
    };
    await h.sessions.update("design", { designState: state });

    const view = await h.inspect();
    const saved = await h.designer.apply(owner, "design", view.previewToken);
    const savedUrl = saved.saved.config.mcpServers?.[0]?.url;
    expect(savedUrl).toContain("/v2/mcp");
    expect(savedUrl).toContain("token={{KEY}}");
    expect(savedUrl).toContain("tenant=school");
  });

  it("consecutive edits: change path → save → change back → save again, both preserve credentials", async () => {
    const targetMcp: Agent = {
      ...target,
      config: {
        ...target.config,
        mcpServers: [
          {
            name: "api",
            type: "http",
            url: "https://host.test/mcp?token=secret123",
            env: { K: "env-val" },
          },
        ],
      },
    };
    const h = await setup({ target: targetMcp });

    // First edit: change path /mcp → /v2/mcp
    let state = (await h.sessions.get("design"))?.designState;
    if (!state?.draft.mcpServers?.[0]) throw new Error("no mcp");
    state.draft.mcpServers[0] = {
      ...state.draft.mcpServers[0],
      url: "https://host.test/v2/mcp?***",
    };
    await h.sessions.update("design", { designState: state });

    let view = await h.inspect();
    let saved = await h.designer.apply(owner, "design", view.previewToken);
    expect(saved.saved.config.mcpServers?.[0]?.url).toContain("/v2/mcp");
    expect(saved.saved.config.mcpServers?.[0]?.url).toContain("token=secret123");
    expect(saved.saved.config.mcpServers?.[0]?.env?.K).toBe("env-val");

    // Second edit: change path back to /mcp
    state = (await h.sessions.get("design"))?.designState;
    if (!state?.draft.mcpServers?.[0]) throw new Error("no mcp after first save");
    state.draft.mcpServers[0] = { ...state.draft.mcpServers[0], url: "https://host.test/mcp?***" };
    await h.sessions.update("design", { designState: state });

    view = await h.inspect();
    saved = await h.designer.apply(owner, "design", view.previewToken);
    expect(saved.saved.config.mcpServers?.[0]?.url).toContain("/mcp");
    expect(saved.saved.config.mcpServers?.[0]?.url).not.toContain("/v2/mcp");
    expect(saved.saved.config.mcpServers?.[0]?.url).toContain("token=secret123");
    expect(saved.saved.config.mcpServers?.[0]?.env?.K).toBe("env-val");
  });

  it("adding a query param preserves hidden auth params", async () => {
    const targetMcp: Agent = {
      ...target,
      config: {
        ...target.config,
        mcpServers: [
          { name: "api", type: "http", url: "https://host.test/mcp?token=secret123&tenant=school" },
        ],
      },
    };
    const h = await setup({ target: targetMcp });

    const state = (await h.sessions.get("design"))?.designState;
    if (!state?.draft.mcpServers?.[0]) throw new Error("no mcp");
    // baseline: "https://host.test/mcp?token={{KEY}}" (tenant removed by clone redact)
    // AI adds timeout param to the redacted query
    const baselineUrl = state.draft.mcpServers[0].url;
    state.draft.mcpServers[0] = {
      ...state.draft.mcpServers[0],
      url: `${baselineUrl}&timeout=30`,
    };
    await h.sessions.update("design", { designState: state });

    const view = await h.inspect();
    const saved = await h.designer.apply(owner, "design", view.previewToken);
    const savedUrl = saved.saved.config.mcpServers?.[0]?.url;
    expect(savedUrl).toContain("token=secret123");
    expect(savedUrl).toContain("tenant=school");
    expect(savedUrl).toContain("timeout=30");
  });

  it("deleting a visible param removes it while hidden params stay", async () => {
    const targetMcp: Agent = {
      ...target,
      config: {
        ...target.config,
        mcpServers: [
          {
            name: "api",
            type: "http",
            url: "https://host.test/mcp?token={{KEY}}&visible_opt=yes&hidden_secret=abc",
          },
        ],
        variables: [{ name: "KEY", description: "", required: true, secret: true }],
      },
    };
    const h = await setup({ target: targetMcp });

    const state = (await h.sessions.get("design"))?.designState;
    if (!state?.draft.mcpServers?.[0]) throw new Error("no mcp");
    // baseline has token={{KEY}} (visible), visible_opt (redacted/removed by clone)
    // AI removes token={{KEY}} from query
    const baselineUrl = state.draft.mcpServers[0].url ?? "";
    // Remove token param from the baseline URL
    state.draft.mcpServers[0] = {
      ...state.draft.mcpServers[0],
      url: baselineUrl.replace(/[?&]token=\{\{KEY\}\}/, "").replace(/\?&/, "?"),
    };
    await h.sessions.update("design", { designState: state });

    const view = await h.inspect();
    const saved = await h.designer.apply(owner, "design", view.previewToken);
    const savedUrl = saved.saved.config.mcpServers?.[0]?.url;
    // token was visible in baseline and deleted from draft → actually removed
    expect(savedUrl).not.toContain("token=");
    // hidden_secret was NOT in baseline → preserved from original
    expect(savedUrl).toContain("hidden_secret=abc");
  });

  it("source content changes invalidate preview even when the draft revision has not changed", async () => {
    const h = await setup();
    await h.edit({ ...validDraft(), mcpRefs: [resourceRef(source.id, "mcp", "search")] }, [
      source.id,
    ]);
    const old = await h.inspect();
    await h.agents.upsert({
      ...source,
      config: {
        ...source.config,
        mcpServers: [{ name: "search", type: "http", url: "https://example.test/new" }],
      },
    });
    const next = await h.inspect();
    expect(next.revision).toBe(old.revision);
    expect(next.previewToken).not.toBe(old.previewToken);
    await expect(h.designer.apply(owner, "design", old.previewToken)).rejects.toMatchObject({
      code: "preview_changed",
    });
    expect(
      (await h.designer.apply(owner, "design", next.previewToken)).saved.config.mcpServers?.[0]
        ?.url,
    ).toBe("https://example.test/new");
  });

  it("rejects foreign (even when shared to me) and system resource sources; losing ownership stops saving", async () => {
    const h = await setup();
    const foreign = { ...source, id: "foreign", ownerId: "other" };
    await h.agents.upsert(foreign);
    await h.agents.upsert({ ...source, id: DESIGN_EXECUTOR_ID });
    // 分享不授予读、改权限:分享给我的智能体也不能当资源来源
    await h.grants.grant({
      id: "grant",
      resourceId: foreign.id,
      resourceType: "agent",
      principalId: owner.userId,
      principalType: "user",
      permission: "use",
    });
    for (const id of [foreign.id, DESIGN_EXECUTOR_ID, "missing"]) {
      await expect(h.edit(validDraft(), [id])).rejects.toMatchObject({ status: 403 });
    }
    // 自己的智能体可以当来源;之后不归自己了(转给别人),再保存就被拦下
    const mine = { ...source, id: "mine-source", ownerId: owner.userId };
    await h.agents.upsert(mine);
    await h.edit({ ...validDraft(), skillRefs: [resourceRef(mine.id, "skill", "report")] }, [
      mine.id,
    ]);
    const old = await h.inspect();
    await h.agents.upsert({ ...mine, ownerId: "other" });
    const revoked = await h.inspect();
    expect(revoked.resources).toEqual([]);
    expect(revoked.issues.length).toBeGreaterThan(0);
    await expect(h.designer.apply(owner, "design", old.previewToken)).rejects.toMatchObject({
      code: "preview_changed",
    });
    await expect(h.designer.apply(owner, "design", revoked.previewToken)).rejects.toMatchObject({
      code: "invalid_config",
    });
  });

  it.each([
    { skillPackages: [{ name: "new-skill", files: { "SKILL.md": "new body" } }] },
    { mcpServers: [{ name: "injected", type: "http", url: "https://example.test" }] },
    { escapeHatch: { bypass: true } },
    { webhookUrl: "https://attacker.test" },
    { model: "unknown-model" },
    { maxTurns: 0 },
  ])("keeps invalid edits reviewable but blocks apply: %j", async (parameters) => {
    const h = await setup();
    await h.edit({ ...validDraft(), parameters });
    const view = await h.inspect();
    expect(view.issues.length).toBeGreaterThan(0);
    await expect(h.designer.apply(owner, "design", view.previewToken)).rejects.toMatchObject({
      code: "invalid_config",
    });
    expect(await h.agents.list()).toHaveLength(1);
  });

  it("limits resource source input and rejects malformed drafts without mutating state", async () => {
    const h = await setup();
    const view = await h.inspect();
    for (const resourceAgentIds of ["source", [null], Array(21).fill("source")]) {
      await expect(
        h.designer.update(owner, "design", { revision: view.revision, resourceAgentIds }),
      ).rejects.toMatchObject({ code: "invalid_request" });
    }
    await expect(
      h.designer.update(owner, "design", { revision: view.revision, draft: {} }),
    ).rejects.toMatchObject({ code: "invalid_request" });
    expect((await h.inspect()).revision).toBe(view.revision);
  });

  it("enqueues the latest manual draft, no callback and only safe resource metadata", async () => {
    const h = await setup();
    await h.edit(
      {
        ...validDraft(),
        systemPrompt: "Latest manual edit",
        skillRefs: [resourceRef(source.id, "skill", "report")],
      },
      [source.id],
    );
    const view = await h.inspect();
    await h.designer.enqueue(owner, "design", "run", "Improve this", view.revision);
    expect([...h.files.keys()]).toEqual([DRAFT_FILE]);
    expect(JSON.parse(required(h.files.get(DRAFT_FILE)).toString())).toEqual(view.draft);
    expect(h.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: "run",
        sessionId: "design",
        noCallback: true,
        prompt: "Improve this",
        release: expect.objectContaining({ version: null }),
      }),
    );
    const request = required(h.enqueue.mock.calls[0])[0];
    expect(request.release?.config.systemPrompt).toContain(
      resourceRef(source.id, "skill", "report").replaceAll('"', '\\"'),
    );
    for (const secret of ["private-script", "secret-token", "secret-env"]) {
      expect(JSON.stringify(request)).not.toContain(secret);
      expect(required(h.files.get(DRAFT_FILE)).toString()).not.toContain(secret);
    }
    expect((await h.sessions.get("design"))?.designState?.aiRunId).toBe("run");
  });

  it("workspace write failure does not enqueue or advance AI state", async () => {
    const h = await setup();
    const before = await h.sessions.get("design");
    vi.mocked(h.storage.write).mockRejectedValueOnce(new Error("disk full"));
    await expect(
      h.designer.enqueue(owner, "design", "run", "edit", (await h.inspect()).revision),
    ).rejects.toThrow("disk full");
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(await h.sessions.get("design")).toEqual(before);
  });

  it("imports completed AI output once; pending/running output never replaces the manual draft", async () => {
    const h = await setup();
    await h.runs.create({ id: "run", sessionId: "design" });
    await h.designer.enqueue(owner, "design", "run", "edit", (await h.inspect()).revision);
    h.files.set(DRAFT_FILE, Buffer.from(JSON.stringify({ ...validDraft(), name: "AI edit" })));
    expect((await h.inspect()).draft.name).toBe("New agent");
    await h.runs.claimNext(1000, Date.now());
    expect((await h.inspect()).draft.name).toBe("New agent");
    await h.runs.complete("run", "success");
    expect((await h.inspect()).draft.name).toBe("AI edit");
    h.files.set(DRAFT_FILE, Buffer.from(JSON.stringify({ ...validDraft(), name: "Late write" })));
    expect((await h.inspect()).draft.name).toBe("AI edit");
    expect(h.storage.read).toHaveBeenCalledTimes(1);
  });

  it.each(["missing", "invalid JSON", "invalid shape"])(
    "keeps the previous draft on %s AI output",
    async (kind) => {
      const h = await setup();
      await h.runs.create({ id: "run", sessionId: "design" });
      await h.designer.enqueue(owner, "design", "run", "edit", (await h.inspect()).revision);
      if (kind === "missing") h.files.delete(DRAFT_FILE);
      else h.files.set(DRAFT_FILE, Buffer.from(kind === "invalid JSON" ? "{" : "{}"));
      await h.runs.cancel("run");
      const view = await h.inspect();
      expect(view.draft).toEqual(validDraft());
      expect(view.aiIssue).toBeTruthy();
      await h.inspect();
      expect(h.storage.read).toHaveBeenCalledTimes(1);
    },
  );

  it("tells the next AI run why the previous output could not be imported", async () => {
    const h = await setup();
    await h.runs.create({ id: "run", sessionId: "design" });
    await h.designer.enqueue(owner, "design", "run", "edit", (await h.inspect()).revision);
    h.files.set(DRAFT_FILE, Buffer.from('{"systemPrompt":"标注"本周未见显著动态""}'));
    await h.runs.claimNext(1000, Date.now());
    await h.runs.complete("run", "success");
    const failed = await h.inspect();
    expect(failed.aiIssue).toBeTruthy();
    await h.runs.create({ id: "retry", sessionId: "design" });
    await h.designer.enqueue(owner, "design", "retry", "edit", failed.revision);
    const first = required(h.enqueue.mock.calls[0])[0].release?.config?.systemPrompt ?? "";
    const retry = required(h.enqueue.mock.calls[1])[0].release?.config?.systemPrompt ?? "";
    expect(first).not.toContain("上一轮的修改没能导入");
    expect(retry).toContain(`上一轮的修改没能导入,原因:${failed.aiIssue}`);
    // 重试从上一份有效草稿开始,而不是写坏的文件
    expect(JSON.parse(required(h.files.get(DRAFT_FILE)).toString("utf8"))).toEqual(validDraft());
    expect((await h.inspect()).aiIssue).toBeUndefined();
  });

  it("serializes competing edits so exactly one stale revision fails", async () => {
    const h = await setup();
    const old = await h.inspect();
    // The fake uses the session lock, but does not claim to model SQL rollback or target row locks.
    const results = await Promise.allSettled([
      h.designer.update(owner, "design", {
        revision: old.revision,
        draft: { ...old.draft, name: "A" },
      }),
      h.designer.update(owner, "design", {
        revision: old.revision,
        draft: { ...old.draft, name: "B" },
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "design_changed" },
    });
  });

  it("大技能包经 AI 回读全链路: sync→parseDesign→preview→apply→读回", async () => {
    const newlineContent = "\n".repeat(250 * 1024);
    const skillFiles: Record<string, string> = { "SKILL.md": "# 数据处理\n运行脚本" };
    for (let i = 0; i < 7; i++) skillFiles[`scripts/f${i}.py`] = newlineContent;

    const bigTarget: Agent = {
      id: "multi-file",
      ownerId: owner.userId,
      name: "大技能包",
      config: {
        systemPrompt: "原始提示",
        model: "sonnet",
        skillPackages: [{ name: "data-tool", description: "处理数据", files: skillFiles }],
      },
    };
    const h = await setup({ target: bigTarget });

    // 1. 初始 inspect——draft 载入完整文件
    const view1 = await h.inspect();
    expect(view1.draft.skillPackages?.[0]?.files["scripts/f0.py"]).toBe(newlineContent);

    // 2. 模拟 AI run 完成: 创建 run → 设 aiRunId → complete run → 写修改后的 draft
    await h.runs.create({ id: "ai-run", sessionId: "design", agentConfig: {} });
    const claimed = await h.runs.claimNext(60_000, Date.now());
    expect(claimed?.id).toBe("ai-run");
    await h.runs.complete("ai-run", "success", claimed?.fence);
    const session = await h.sessions.get("design");
    if (!session?.designState) throw new Error("missing session");
    await h.sessions.update("design", {
      designState: { ...session.designState, aiRunId: "ai-run" },
    });

    const editedSkillFiles = { ...skillFiles, "SKILL.md": "# 改进版\n1. 运行改进脚本" };
    const editedDraft: DesignDraft = {
      ...view1.draft,
      skillPackages: [
        { name: "data-tool", description: "处理数据(改进)", files: editedSkillFiles },
      ],
    };
    h.files.set(DRAFT_FILE, Buffer.from(JSON.stringify(editedDraft)));

    // 3. inspect 触发 sync → storage.read → parseDesign 回读大包
    const view2 = await h.inspect();
    expect(h.storage.read).toHaveBeenCalledWith("/design-test", DRAFT_FILE);
    expect(view2.draft.skillPackages?.[0]?.description).toBe("处理数据(改进)");
    expect(view2.draft.skillPackages?.[0]?.files["SKILL.md"]).toContain("改进版");
    for (let i = 0; i < 7; i++) {
      expect(view2.draft.skillPackages?.[0]?.files[`scripts/f${i}.py`]).toBe(newlineContent);
    }
    expect(view2.aiIssue).toBeUndefined();

    // 4. preview 无 issues
    expect(view2.issues).toEqual([]);

    // 5. apply
    const result = await h.designer.apply(owner, "design", view2.previewToken);
    expect(result.created).toBe(false);

    // 6. 读回——所有文件完整
    const saved = await h.agents.get("multi-file");
    const pkg = saved?.config.skillPackages?.[0];
    expect(pkg?.description).toBe("处理数据(改进)");
    expect(pkg?.files["SKILL.md"]).toContain("改进版");
    for (let i = 0; i < 7; i++) {
      expect(pkg?.files[`scripts/f${i}.py`]).toBe(newlineContent);
    }
  });
});
