import { randomUUID } from "node:crypto";
import { agentChanges } from "@/app/api/agents/_lib/audit-agent";
import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import {
  type Subject,
  grantedResourceIds,
  hasResourceAccess,
} from "@/lib/modules/access/domain/grants";
import {
  type Principal,
  agentAccessLevel,
  canInvokeAgent,
} from "@/lib/modules/access/domain/principal";
import {
  type AgentConfig,
  pickAgentConfig,
  redactAgentConfigForReader,
} from "@/lib/modules/agent/domain/config";
import { agentRevision } from "@/lib/modules/agent/domain/revision";
import {
  BUILTIN_AGENT_IDS,
  isBuiltinAgent,
  isSystemAgent,
} from "@/lib/modules/agent/domain/system-agent";
import { validateAgentConfig } from "@/lib/modules/agent/domain/validate-config";
import type { Agent } from "@/lib/modules/agent/ports";
import { validateWebhookUrl } from "@/lib/modules/integration/domain/webhook-policy";
import { marketSummary } from "@/lib/modules/market/domain/catalog";
import { authorOf } from "@/lib/modules/market/domain/stats";

/**
 * 能否查看和修改智能体的 webhook:只有所有者(与平台管理员)。
 * 回调里带的是该智能体所有调用的结构化结果,地址可能带着接收方的令牌。
 */
function canManageWebhook(subject: Subject, agent: { ownerId: string }): boolean {
  return agent.ownerId === subject.userId || subject.role === "admin";
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 工作室「近 7 天运行」的窗口 */
const ACTIVITY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * 列出调用方可见的智能体:自己的 + 平台内置的 + 市场上架的(admin 另外看全部)。
 * 分享给我的是上架智能体里标了 sharedWithMe 的那些(分享不额外授予权限,见 domain/grants.ts)。
 */
export async function GET(req: Request) {
  const { agents, grants, auth, env, releases, agentActivity, users, marketStats } = getContainer();
  try {
    // 保留 principal:API Key 只能看到它绑定的智能体,且永远按只读者对待(见 agentAccessLevel)
    const principal = await auth.resolveWeb(req);
    const subject = await auth.subjectOf(principal);
    // 分享给我的(直接分享给本人或我所在的组):一次拉齐,避免逐个智能体查一次(N+1)
    const sharedWithMe = new Set(grantedResourceIds(subject, await grants.listForType("agent")));
    /*
     * 先算出可能可见的范围,再让 SQL 只取这些 —— 不能先取全库最新 N 条再过滤:
     * 别人的智能体一多,内置智能体就被挤出去,新用户的列表直接是空的。
     */
    let all: Agent[];
    if (principal.type === "apiKey" && principal.agentId) {
      const bound = await agents.get(principal.agentId);
      all = bound ? [bound] : [];
    } else {
      const scoped = await agents.list({
        ownerId: subject.userId,
        ids: [...BUILTIN_AGENT_IDS],
        includeMarket: true,
      });
      // 管理员另外看到全库最近更新的(管理视图);与自己可见的合并去重
      const extra = principal.type === "web" && subject.role === "admin" ? await agents.list() : [];
      all = [...new Map([...scoped, ...extra].map((a) => [a.id, a])).values()];
    }
    const levels = new Map(
      all.map((a) => [a.id, agentAccessLevel(principal, a, subject)] as const),
    );
    const visible = all.filter((a) => canInvokeAgent(principal, a, subject).allowed);
    /** 只能使用、看不到定义的条目:市场上架的,以及平台内置的(非管理员) */
    const useOnly = (a: Agent) =>
      levels.get(a.id) === "none" && (market.has(a.id) || isBuiltinAgent(a.id));
    // 同理一次取齐各自当前发布的版本;只能使用的市场条目取市场版本(审核通过的那一版)
    const published = await releases.publishedOf(visible);
    const market = await releases.marketOf(visible.filter((a) => levels.get(a.id) === "none"));
    // 工作室卡片上的「近 7 天运行」与更新时间:能读定义的条目才有,一条聚合查询取齐
    const readable = visible.filter((a) => levels.get(a.id) !== "none").map((a) => a.id);
    const activity = readable.length
      ? await agentActivity.of(readable, Date.now() - ACTIVITY_WINDOW_MS)
      : new Map<string, { runs: number; updatedAt: number }>();
    /*
     * 分享来的智能体显示分享人(市场条目显示作者):只给邮箱 @ 前那段(与市场作者同一口径,authorOf),
     * 不给完整邮箱。所有者本人不需要;同一所有者只查一次。
     */
    const ownerIds = [
      ...new Set(
        visible
          .filter(
            (a) => (levels.get(a.id) !== "none" || useOnly(a)) && a.ownerId !== subject.userId,
          )
          .map((a) => a.ownerId),
      ),
    ];
    const ownerNames = new Map(
      await Promise.all(
        ownerIds.map(async (id) => [id, authorOf((await users.get(id))?.email)] as const),
      ),
    );

    /*
     * 只有市场使用权的条目带上作者、使用次数与平均花费(新会话弹层写「平均每次约 X 积分」),
     * 与市场列表同一口径、同一缓存;没有市场条目时不查。
     */
    const marketOnly = visible.filter((a) => levels.get(a.id) === "none" && market.has(a.id));
    const stats = marketOnly.length ? await marketStats.forAgents(marketOnly) : new Map();

    return Response.json({
      agents: visible
        .filter((a) => levels.get(a.id) !== "none" || useOnly(a))
        .map((a) => {
          // use-only 刻意不 spread 实体,防止新增字段意外暴露给市场用户。
          const released = market.get(a.id);
          // 只能使用的市场条目:作者、使用次数、平均花费与市场列表同一口径;
          // 统计里没有作者时退回邮箱前缀(构建页写「市场智能体 · X 发布」)。
          // 分享给我的标上 sharedWithMe:新会话弹层与工作室把它归到「分享给我的」
          if (levels.get(a.id) === "none" && released) {
            const summary = marketSummary(a, released, stats.get(a.id));
            return {
              ...summary,
              author: summary.author ?? ownerNames.get(a.ownerId) ?? null,
              sharedWithMe: sharedWithMe.has(a.id),
            };
          }
          // 平台内置(非管理员):所有人都能用,只给使用所需的摘要,定义只有管理员看得到
          if (levels.get(a.id) === "none") {
            return {
              ...marketSummary(a, published.get(a.id) ?? a),
              ownerId: a.ownerId,
              author: null,
            };
          }
          // 回调地址可能带接收方令牌:只给网页登录的所有者 / 管理员
          const manage = principal.type === "web" && canManageWebhook(subject, a);
          const canWrite = levels.get(a.id) === "write";
          const pub = published.get(a.id);
          // 只读的只剩 API Key(最多 read):看到的是它调用时实际跑的发布版
          const shown = !canWrite && pub ? pub : a;
          return {
            ...a,
            name: shown.name,
            icon: shown.icon,
            description: shown.description,
            // 只读者(API Key)看不到 MCP 环境变量与逃生舱
            config: canWrite ? a.config : redactAgentConfigForReader(shown.config),
            publishedVersion: a.publishedVersion ?? null,
            hasUnpublishedChanges: canWrite ? releases.hasUnpublishedChanges(a) : undefined,
            // 调用方默认拿到的契约(接入中心据此生成文档与示例);从未发布则为 null,调用跑草稿
            published: pub
              ? {
                  version: pub.version,
                  inputSchema: pub.config.inputSchema,
                  outputSchema: pub.config.outputSchema,
                }
              : null,
            publishedHash: undefined,
            // 回调地址可能带着接收方的令牌,非所有者不该看到
            webhookUrl: manage ? a.webhookUrl : undefined,
            // 工作室按它分「我建的 / 分享给我的」;前端拿不到可靠的本人 id
            isOwner: a.ownerId === subject.userId,
            ...(ownerNames.has(a.ownerId) ? { ownerName: ownerNames.get(a.ownerId) ?? null } : {}),
            runs7d: activity.get(a.id)?.runs ?? 0,
            updatedAt: activity.get(a.id)?.updatedAt ?? null,
            canWrite,
            canManageWebhook: manage,
            // 自动保存的乐观锁:保存时原样带回,库里已被别处改过就拒绝(只有能写的人会保存)
            revision: canWrite ? agentRevision(a) : undefined,
          };
        }),
      capabilities: { stdioMcp: env.allowStdioMcp },
    });
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}

interface CreateBody {
  id?: string;
  name?: string;
  icon?: string;
  description?: string;
  /** 配了就在运行终态推一次结果回调。 */
  webhookUrl?: string;
  config?: Partial<AgentConfig>;
  /**
   * 只新建、不覆盖:ID 已被占用(含已删除、含别人名下)时 409。
   * 新建弹层与模板都带上它 —— 否则在新建框里填了一个自己有写权限的已有 ID,会悄悄改掉那个智能体。
   */
  createOnly?: boolean;
  /** 自动保存的乐观锁:上次读到的 revision(见 agentRevision);对不上时 409 stale_draft */
  expectedRevision?: string;
}

/**
 * 创建/更新智能体(智能体构建器的后端)。
 * 对外 API Key 一律拒绝 —— 否则调用方能改掉智能体的提示词与输出契约。
 * 改已有智能体只有所有者与平台管理员可以(分享不授予修改权限)。
 */
export async function POST(req: Request) {
  const { agents, auth, env, audit, modelCatalogView } = getContainer();

  let subject: Subject;
  let principal: Principal;
  try {
    principal = await auth.resolveWeb(req);
    auth.assertCanManageAgents(principal);
    subject = await auth.subjectOf(principal);
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }

  const body = (await req.json().catch(() => ({}))) as CreateBody;
  if (body.id && isSystemAgent(body.id.trim())) {
    return Response.json({ error: "agent not found" }, { status: 404 });
  }
  if (!body.name?.trim()) {
    return Response.json({ error: "name is required" }, { status: 400 });
  }

  // 配置错了要在保存时就拦住 —— 否则问题会推迟到运行时才暴露,排查成本高得多
  const issues = validateAgentConfig(body.config ?? {}, {
    allowStdioMcp: env.allowStdioMcp,
    models: await modelCatalogView(),
  });
  if (issues.length) {
    return Response.json(
      { error: issues.map((i) => `${i.field}: ${i.message}`).join("; "), issues },
      { status: 400 },
    );
  }

  const cfg = pickAgentConfig((body.config ?? {}) as Partial<AgentConfig>);
  const targetId = body.id?.trim();
  let ownerId = subject.userId;
  let escapeHatch = cfg.escapeHatch;
  let existingHatch: Record<string, unknown> | undefined;
  const requestedWebhook = body.webhookUrl?.trim() || undefined;
  const webhookUrl = requestedWebhook;
  // 审计要对比保存前后,所以在外层留住它
  let before: Agent | null = null;

  if (targetId && body.createOnly === true && (await agents.idTaken(targetId))) {
    return Response.json(
      { error: `ID「${targetId}」已被占用,请换一个`, code: "id_taken" },
      { status: 409 },
    );
  }

  if (targetId) {
    const existing = await agents.get(targetId);
    before = existing;
    // 已删除的智能体对 get 不可见,但行还在:不拦的话会落进"更新已有行"再读不回来,变成 500
    if (!existing && (await agents.idTaken(targetId))) {
      return Response.json(
        {
          error: `ID「${targetId}」已被使用(可能属于已删除的智能体),请换一个`,
          code: "invalid_request",
        },
        { status: 409 },
      );
    }
    if (existing) {
      // 只有所有者与管理员能改。无权时返回 404 —— 用 403 会向调用方确认"这个 id 确实存在",是信息泄露
      if (!hasResourceAccess(subject, existing)) {
        return Response.json({ error: "not found" }, { status: 404 });
      }
      // 自动保存的乐观锁:读到的版本和库里当前的对不上,说明别处(另一个标签页、
      // 智能体设计器)已经改过 —— 拒绝,而不是用这份旧表单把它们改回去。不带的调用方行为不变
      if (
        body.expectedRevision !== undefined &&
        body.expectedRevision !== agentRevision(existing)
      ) {
        return Response.json(
          {
            error: "草稿已在别处修改(另一个标签页或智能体设计器),请载入最新版本后再改",
            code: "stale_draft",
          },
          { status: 409 },
        );
      }
      // 管理员改别人的智能体时不改变归属
      ownerId = existing.ownerId;
      // 构建器不提交逃生舱:没带就沿用原值,否则任何一次保存都会把管理员设的逃生舱清掉
      existingHatch = existing.config.escapeHatch;
      if (cfg.escapeHatch === undefined) escapeHatch = existingHatch;
    }
  }

  // 逃生舱只给平台管理员:它能改动平台没建模的运行参数,不是普通作者该碰的东西。
  // 原样回传已有值不算修改(调用方可能 GET 后整份 POST 回来)
  if (
    cfg.escapeHatch !== undefined &&
    subject.role !== "admin" &&
    JSON.stringify(cfg.escapeHatch) !== JSON.stringify(existingHatch)
  ) {
    return Response.json({ error: "只有平台管理员可以设置逃生舱(escapeHatch)" }, { status: 403 });
  }

  // 只校验本次提交的新地址;沿用的存量地址在投递时还会按解析结果再查一次
  if (requestedWebhook && webhookUrl === requestedWebhook) {
    const v = validateWebhookUrl(requestedWebhook, { allowPrivate: env.webhookAllowPrivate });
    if (!v.ok) return Response.json({ error: v.reason }, { status: 400 });
  }

  const saved = await agents.upsert({
    id: targetId || randomUUID().replace(/-/g, "").slice(0, 24),
    ownerId,
    name: body.name.trim(),
    icon: body.icon,
    description: body.description,
    webhookUrl,
    config: {
      ...cfg,
      systemPrompt: cfg.systemPrompt as string,
      model: cfg.model ?? "sonnet",
      maxTurns: cfg.maxTurns ?? 20,
      escapeHatch,
    },
  });

  await audit.record({
    actor: principal,
    action: before ? "agent.update" : "agent.create",
    resource: { type: "agent", id: saved.id },
    ownerId: saved.ownerId,
    details: { name: saved.name, changed: agentChanges(before, saved) },
    req,
  });

  return Response.json({ agent: { ...saved, revision: agentRevision(saved) } }, { status: 201 });
}
