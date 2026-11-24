import { randomUUID } from "node:crypto";
import { type Subject, hasResourceAccess } from "@/lib/modules/access/domain/grants";
import type { StoragePort } from "@/lib/modules/artifacts/ports";
import type { EnqueueRequest } from "@/lib/modules/run/application/enqueue";
import type { RunRepo } from "@/lib/modules/run/ports";
import type { Session, SessionRepo } from "@/lib/modules/session/ports";
import { BrandedError } from "@/lib/shared";
import { ARCHITECT_CONFIG } from "../domain/architect";
import { restoreMcpSecrets } from "../domain/config";
import {
  DRAFT_FILE,
  type DesignState,
  designHash,
  designResources,
  designRevision,
  designSnapshot,
  draftOf,
  mcpBaselineOf,
  mergeOutcomes,
  outcomesView,
  parseDesign,
  parseOutcomeInput,
  resolveDesign,
  stateForToken,
} from "../domain/design";
import { designBaseHash, snapshotOf } from "../domain/release";
import { diffSnapshots } from "../domain/snapshot-diff";
import { DESIGN_EXECUTOR_ID, isSystemAgent } from "../domain/system-agent";
import { type ModelCatalogView, validateAgentConfig } from "../domain/validate-config";
import type { Agent, AgentRepo, AgentSnapshot } from "../ports";

export class DesignError extends BrandedError {
  static readonly brand = Symbol.for("owa.error.DesignError");

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface DesignTx {
  agents: AgentRepo;
  sessions: SessionRepo;
  runs: Pick<RunRepo, "get">;

  busy(): Promise<boolean>;

  enqueue(request: EnqueueRequest): Promise<unknown>;
}

export interface DesignerDeps {
  /** 与 GC 共用会话行锁;设计写入、保存与入队都在这个事务中串行。 */
  inSession<T>(id: string, fn: (tx: DesignTx) => Promise<T>): Promise<T>;

  storage: StoragePort;
  allowStdioMcp: boolean;
  /** 模型目录视图:检查草稿里的模型是否存在、可用、子代理与主模型同一来源 */
  modelCatalogView?: () => Promise<ModelCatalogView>;
}

export class AgentDesigner {
  constructor(private readonly deps: DesignerDeps) {}

  private async target(tx: DesignTx, subject: Subject, id: string): Promise<Agent> {
    const agent = await tx.agents.get(id);
    if (!agent || isSystemAgent(id) || !hasResourceAccess(subject, agent)) {
      throw new DesignError(403, "forbidden", "目标智能体或资源来源不存在,或已无编辑权限");
    }
    return agent;
  }

  private async context(tx: DesignTx, subject: Subject, id: string) {
    const session = await tx.sessions.get(id);
    if (
      !session ||
      session.source !== "design" ||
      session.status === "deleted" ||
      session.ownerId !== subject.userId ||
      session.agentId !== DESIGN_EXECUTOR_ID
    ) {
      throw new DesignError(404, "not_found", "设计会话不存在");
    }
    const target = session.designTargetAgentId
      ? await this.target(tx, subject, session.designTargetAgentId)
      : undefined;
    return { session, target };
  }

  private async idle(tx: DesignTx) {
    if (await tx.busy())
      throw new DesignError(409, "design_busy", "AI 正在编辑,请等待完成或停止后再修改");
  }

  private async sync(tx: DesignTx, session: Session): Promise<DesignState | undefined> {
    const state = session.designState;
    if (!state || !state.aiRunId || state.aiRunId === state.importedRunId) return state;
    const run = await tx.runs.get(state.aiRunId);
    if (run && (run.state === "pending" || run.state === "running")) return state;
    const next: DesignState = { ...state, importedRunId: state.aiRunId, aiIssue: undefined };
    try {
      const file = await this.deps.storage.read(session.workspaceDir, DRAFT_FILE);
      next.draft = parseDesign(JSON.parse(file.bytes.toString("utf8")));
    } catch (err) {
      const reason = err instanceof Error ? err.message : "未知错误";
      next.aiIssue = `AI 输出不是有效的设计草稿:${reason}。已保留上一次草稿,可以继续对话修正。`;
    }
    await tx.sessions.update(session.id, { designState: next });
    session.designState = next;
    return next;
  }

  private async preview(tx: DesignTx, subject: Subject, session: Session, target?: Agent) {
    const state = await this.sync(tx, session);
    if (!state)
      return {
        sessionId: session.id,
        targetId: target?.id,
        targetName: target?.name,
        legacy: true as const,
        busy: await tx.busy(),
      };
    const resources: Agent[] = [];
    const issues: { field: string; message: string }[] = [];
    for (const id of state.resourceAgentIds) {
      try {
        resources.push(await this.target(tx, subject, id));
      } catch (err) {
        if (!(err instanceof DesignError)) throw err;
        issues.push({ field: "resources", message: "有资源来源已删除或撤销权限,请移除后重新选择" });
      }
    }
    let candidate: AgentSnapshot | undefined;
    try {
      const resolved = resolveDesign(state.draft, resources);
      const restoredConfig = restoreMcpSecrets(resolved.config, target?.config, state.mcpBaseline);
      // 设计器不改资料:候选沿用目标当前的知识文档清单
      candidate = {
        ...resolved,
        icon: target?.icon,
        config: { ...restoredConfig, knowledge: target?.config.knowledge },
      };
      const models = await this.deps.modelCatalogView?.();
      issues.push(
        ...validateAgentConfig(candidate.config, {
          allowStdioMcp: this.deps.allowStdioMcp,
          models,
        }),
      );
    } catch (err) {
      issues.push({ field: "draft", message: err instanceof Error ? err.message : "草稿无法解析" });
    }
    const conflict = state.baseHash !== (target ? designBaseHash(target) : null);
    const before = target
      ? snapshotOf(target)
      : { name: "", config: { systemPrompt: "", model: "sonnet" as const } };
    return {
      sessionId: session.id,
      targetId: target?.id,
      targetName: target?.name,
      legacy: false as const,
      busy: await tx.busy(),
      draft: state.draft,
      // 基线:目标智能体当前内容对应的草稿(MCP 与 draft 同一规则脱敏;新建为空白草稿)。
      // 前端按节拆分改动时据此知道每个字段「改之前」的值,用于把某节还原或只取部分节组合保存。
      base: draftOf(target),
      resourceAgentIds: state.resourceAgentIds,
      resources: designResources(resources),
      revision: designRevision(state),
      outcomes: outcomesView(state.outcomes),
      conflict,
      issues,
      aiIssue: state.aiIssue,
      changes: candidate ? diffSnapshots(designSnapshot(before), designSnapshot(candidate)) : [],
      // 绑定用户实际预览的配置(含服务端解析的资源),资源改变后也必须重新预览。
      previewToken: designHash({
        state: stateForToken(state),
        candidate,
        current: target ? designBaseHash(target) : null,
      }),
    };
  }

  /**
   * 测试连接用:草稿里名为 name 的 MCP 的真实配置 —— 引用来源原样带入、目标里已保存的密钥还原,
   * 与保存后实际运行的配置相同(预览里看到的是脱敏的)。不改草稿。
   * 一并返回变量定义与目标智能体:变量值按本人在目标智能体上保存的取,与运行时一致。
   * 只在会话锁里读配置;真正去连接在锁外进行,慢的 MCP 不会占着会话
   */
  mcpForCheck(subject: Subject, id: string, name: string) {
    return this.deps.inSession(id, async (tx) => {
      const { session, target } = await this.context(tx, subject, id);
      const state = await this.sync(tx, session);
      if (!state) throw new DesignError(409, "design_legacy", "请先载入当前草稿");
      const resources = await Promise.all(
        state.resourceAgentIds.map((sourceId) => this.target(tx, subject, sourceId)),
      );
      let config: AgentSnapshot["config"];
      try {
        const resolved = resolveDesign(state.draft, resources);
        config = restoreMcpSecrets(resolved.config, target?.config, state.mcpBaseline);
      } catch (err) {
        throw new DesignError(
          400,
          "invalid_config",
          err instanceof Error ? err.message : "草稿无法解析",
        );
      }
      const def = config.mcpServers?.find((m) => m.name === name);
      if (!def) throw new DesignError(404, "mcp_not_found", `草稿里没有名为 ${name} 的 MCP`);
      return { def, variables: config.variables, targetId: target?.id };
    });
  }

  inspect(subject: Subject, id: string) {
    return this.deps.inSession(id, async (tx) => {
      const { session, target } = await this.context(tx, subject, id);
      return this.preview(tx, subject, session, target);
    });
  }

  update(
    subject: Subject,
    id: string,
    input: {
      revision?: string;
      draft?: unknown;
      resourceAgentIds?: unknown;
      reset?: boolean;
      /**
       * 认领目标:从零设计时前端可能已先用 POST /api/agents 建出智能体,
       * 这个还没有目标的设计会话据此绑定它,之后 apply 改它而不是再建一个。
       * 只在会话尚无目标时允许;草稿保持不变(已有提议在预览里变成相对它的差异)。
       */
      bindTarget?: unknown;
    },
  ) {
    return this.deps.inSession(id, async (tx) => {
      const ctx = await this.context(tx, subject, id);
      const session = ctx.session;
      let target = ctx.target;
      await this.idle(tx);
      let state = await this.sync(tx, session);
      if (input.bindTarget !== undefined) {
        if (typeof input.bindTarget !== "string" || !input.bindTarget)
          throw new DesignError(400, "invalid_request", "bindTarget 须为智能体 ID");
        if (!state) throw new DesignError(409, "design_legacy", "旧设计须先载入当前草稿");
      }
      if (state && input.revision !== designRevision(state)) {
        throw new DesignError(409, "design_changed", "设计草稿已变化,请刷新后重试");
      }
      if (state && typeof input.bindTarget === "string") {
        if (session.designTargetAgentId)
          throw new DesignError(409, "design_bound", "这个设计会话已经有目标智能体");
        const bound = await this.target(tx, subject, input.bindTarget);
        // 与新建带目标的会话一致:基线取目标当前内容,目标本身也作为资源来源
        state = {
          ...state,
          baseHash: designBaseHash(bound),
          mcpBaseline: mcpBaselineOf(bound),
          resourceAgentIds: state.resourceAgentIds.includes(bound.id)
            ? state.resourceAgentIds
            : [...state.resourceAgentIds, bound.id],
        };
        await tx.sessions.update(id, {
          designTargetAgentId: bound.id,
          title: `设计:${bound.name}`,
          designState: state,
        });
        session.designTargetAgentId = bound.id;
        session.title = `设计:${bound.name}`;
        session.designState = state;
        target = bound;
      }
      let next: DesignState;
      if (input.reset) {
        next = {
          baseHash: target ? designBaseHash(target) : null,
          resourceAgentIds: target ? [target.id] : [],
          draft: draftOf(target),
          mcpBaseline: mcpBaselineOf(target),
          outcomes: state?.outcomes,
        };
      } else {
        if (!state) throw new DesignError(409, "design_legacy", "旧设计须先载入当前草稿");
        next = { ...state, aiIssue: undefined };
        if (input.draft !== undefined) {
          try {
            next.draft = parseDesign(input.draft);
          } catch (err) {
            throw new DesignError(400, "invalid_request", (err as Error).message);
          }
        }
        if (input.resourceAgentIds !== undefined) {
          const ids = input.resourceAgentIds;
          if (!Array.isArray(ids) || ids.length > 20 || ids.some((v) => typeof v !== "string")) {
            throw new DesignError(400, "invalid_request", "资源来源须是最多 20 个智能体 ID");
          }
          for (const sourceId of ids) await this.target(tx, subject, sourceId);
          next.resourceAgentIds = [...new Set(ids)];
        }
      }
      await tx.sessions.update(id, { designState: next });
      session.designState = next;
      return this.preview(tx, subject, session, target);
    });
  }

  apply(subject: Subject, id: string, token?: string) {
    return this.deps.inSession(id, async (tx) => {
      const first = await this.context(tx, subject, id);
      await this.idle(tx);
      // 同一事务锁住目标行,与普通构建器保存、版本载入及其它设计会话的应用串行。
      if (first.session.designTargetAgentId)
        await tx.agents.lockRow(first.session.designTargetAgentId);
      const { session, target } = await this.context(tx, subject, id);
      const view = await this.preview(tx, subject, session, target);
      if (view.legacy) throw new DesignError(409, "design_legacy", "旧设计须先载入当前草稿");
      if (view.conflict)
        throw new DesignError(409, "target_changed", "目标智能体已被修改,请载入当前草稿后重新设计");
      if (!token || token !== view.previewToken)
        throw new DesignError(409, "preview_changed", "请先查看最新差异再保存");
      if (view.issues.length)
        throw new DesignError(
          400,
          "invalid_config",
          view.issues.map((i) => `${i.field}: ${i.message}`).join("; "),
        );
      const state = session.designState;
      if (!state) throw new DesignError(409, "design_legacy", "请先载入当前草稿");
      const resources = await Promise.all(
        state.resourceAgentIds.map((sourceId) => this.target(tx, subject, sourceId)),
      );
      const resolved = resolveDesign(state.draft, resources);
      const restoredConfig = restoreMcpSecrets(resolved.config, target?.config, state.mcpBaseline);
      const candidate = {
        ...resolved,
        icon: target?.icon,
        config: { ...restoredConfig, knowledge: target?.config.knowledge },
      };
      // 资源在预览到应用之间改变时不能静默使用另一个版本。
      if (
        designHash({
          state: stateForToken(state),
          candidate,
          current: target ? designBaseHash(target) : null,
        }) !== token
      ) {
        throw new DesignError(409, "preview_changed", "资源配置已变化,请重新查看差异");
      }
      const agent = await tx.agents.upsert({
        ...target,
        ...candidate,
        id: target?.id ?? randomUUID().replace(/-/g, "").slice(0, 24),
        ownerId: target?.ownerId ?? subject.userId,
        icon: target?.icon,
        config: {
          ...candidate.config,
          escapeHatch: target?.config.escapeHatch,
        },
      });
      await tx.sessions.update(id, {
        designTargetAgentId: agent.id,
        title: `设计:${agent.name}`,
        designState: {
          ...state,
          baseHash: designBaseHash(agent),
          draft: draftOf(agent),
          mcpBaseline: mcpBaselineOf(agent),
        },
      });
      return {
        agent: { id: agent.id, name: agent.name },
        created: !target,
        before: target,
        saved: agent,
      };
    });
  }

  /** 附件上传用:确认是本人的设计会话(目标仍可编辑),给出它的工作目录 */
  workspaceOf(subject: Subject, id: string) {
    return this.deps.inSession(id, async (tx) => {
      const { session } = await this.context(tx, subject, id);
      return { sessionId: session.id, workspaceDir: session.workspaceDir };
    });
  }

  /**
   * 记下某一轮设计器提议的处理结果(已应用到草稿 / 没有应用)。只动处理记录,不碰草稿,
   * 所以不要求空闲、不核对 revision,也不让 revision 与 previewToken 变化。
   */
  recordOutcomes(subject: Subject, id: string, input: { turnKey?: unknown; outcomes?: unknown }) {
    return this.deps.inSession(id, async (tx) => {
      const { session } = await this.context(tx, subject, id);
      let next: ReturnType<typeof parseOutcomeInput>;
      try {
        next = parseOutcomeInput(input);
      } catch (err) {
        throw new DesignError(400, "invalid_request", (err as Error).message);
      }
      const state = session.designState;
      if (!state) throw new DesignError(409, "design_legacy", "请先载入当前草稿");
      const outcomes = mergeOutcomes(state.outcomes, next);
      await tx.sessions.update(id, { designState: { ...state, outcomes } });
      return outcomesView(outcomes);
    });
  }

  enqueue(subject: Subject, id: string, runId: string, prompt: string, revision?: string) {
    return this.deps.inSession(id, async (tx) => {
      const { session } = await this.context(tx, subject, id);
      await this.idle(tx);
      const state = await this.sync(tx, session);
      if (!state) throw new DesignError(409, "design_legacy", "请先载入当前草稿");
      if (revision !== designRevision(state))
        throw new DesignError(409, "design_changed", "设计草稿已变化,请刷新后再发送");
      const resources = await Promise.all(
        state.resourceAgentIds.map((sourceId) => this.target(tx, subject, sourceId)),
      );
      // 单个文件是 AI 的工作副本;数据库草稿在运行结束后才导入。写文件失败不会改掉数据库草稿。
      await this.deps.storage.write(
        session.workspaceDir,
        DRAFT_FILE,
        Buffer.from(JSON.stringify(state.draft, null, 2)),
        { overwrite: true },
      );
      await tx.enqueue({
        runId,
        sessionId: id,
        prompt,
        noCallback: true,
        release: {
          version: null,
          config: {
            ...ARCHITECT_CONFIG,
            systemPrompt: `${ARCHITECT_CONFIG.systemPrompt}\n\n可引用资源(只认 ref):\n${JSON.stringify(designResources(resources))}${
              // 上一轮写坏了草稿:把原因带上,重试时别再犯同样的错(只给模型看,不出现在对话里)
              state.aiIssue
                ? `\n\n上一轮的修改没能导入,原因:${state.aiIssue}\n这次写入时注意避免。`
                : ""
            }`,
          },
        },
      });
      await tx.sessions.update(id, {
        designState: { ...state, aiRunId: runId, aiIssue: undefined },
      });
    });
  }
}
