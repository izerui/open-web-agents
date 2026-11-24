import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import { hasResourceAccess } from "@/lib/modules/access/domain/grants";
import { canAccessSession, isMarketUsable } from "@/lib/modules/access/domain/principal";
import { countWaits } from "@/lib/modules/approval/domain/wait-counts";
import { workspacePathFor } from "@/lib/modules/session/domain/workspace";
import type { SessionListFilter } from "@/lib/modules/session/ports";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 列出调用方有权访问的会话。 */
export async function GET(req: Request) {
  const { sessions, auth, runs, releases, approval } = getContainer();
  try {
    const principal = await auth.resolveWeb(req);

    // 归属条件下推到查询,避免「先取全局最新 100 条、再过滤」导致自己的会话被别人挤掉。
    //
    // view:
    //   (默认)        自己在工作台里的会话 —— 管理员也一样。曾经管理员默认看全部,
    //                 侧栏里混着所有人的会话和一堆标题为 invoke 的接口调用
    //   integrations  用自己的 key 发起的接口调用 / API 会话
    //   all           全部(仅管理员,含无归属的历史数据)
    //
    // 对话页的两个附加参数(只作用于默认视图):
    //   archived=1      只列归档的(「已归档」视图,可恢复)
    //   include=design  一并列出智能体设计器的会话(列表里标「设计器」,点开去构建页)
    const params = new URL(req.url).searchParams;
    const view = params.get("view");
    const archivedOnly = params.get("archived") === "1";
    const withDesign = params.get("include") === "design";
    const filter: SessionListFilter | undefined =
      principal.type === "apiKey"
        ? { callerApiKeyId: principal.keyId }
        : view === "integrations"
          ? { billingUserId: principal.userId, sources: ["invoke", "api"] }
          : view === "all" && principal.role === "admin"
            ? undefined
            : {
                ownerId: principal.userId,
                sources: withDesign ? ["web", "design"] : ["web"],
                archivedOnly,
              };

    // 查询已经收窄,这里的 canAccessSession 是第二道闸:授权规则只有一处权威,
    // 万一查询条件写错也由它兜住,而不是让越权数据直接流出去。
    const all = await sessions.list(filter);
    const visible = all.filter(
      (s) =>
        canAccessSession(principal, {
          id: s.id,
          agentId: s.agentId,
          ownerId: s.ownerId,
          callerApiKeyId: s.callerApiKeyId,
          billingUserId: s.billingUserId,
        }).allowed,
    );
    /**
     * 附上运行统计。
     *
     * 【为什么在过滤之后才聚合】只对用户看得见的会话查,既少查一批,
     * 也不会因为聚合把无权访问的会话 id 带进查询条件。
     *
     * 【为什么聚合失败不整体报错】这只是列表上的两个附加数字,
     * 拿不到就不显示;让它把整个会话列表一起拖垮是不划算的。
     */
    const stats = await runs
      .statsBySessions(visible.map((s) => s.id))
      .catch(() => new Map<string, { runs: number; lastRunAt: number; active: number }>());
    // 会话实际运行的模型(锁定版本或草稿):工作台据此显示名称与售价,不按智能体当前草稿猜
    const models = await releases.modelsOf(visible).catch(() => new Map<string, string>());
    // 运行中的会话在等什么(待你确认 / 等你回答):列表里没打开的会话也要标出来。
    // 只查运行中的那几个;审批服务不可用时不标,不连累列表
    const waits = new Map(
      await Promise.all(
        visible
          .filter((s) => (stats.get(s.id)?.active ?? 0) > 0)
          .map(async (s) => {
            const pending = await Promise.resolve()
              .then(() => approval.listPending(s.id))
              .catch(() => []);
            return [s.id, countWaits(pending)] as const;
          }),
      ),
    );

    return NextResponse.json({
      // 设计状态是设计器的内部数据(整份草稿),列表用不到,也不该随列表外流
      sessions: visible.map(({ designState: _designState, ...s }) => {
        const st = stats.get(s.id);
        return {
          ...s,
          model: models.get(s.id),
          runCount: st?.runs ?? 0,
          // 还没结束的运行:列表里画「运行中」
          activeRuns: st?.active ?? 0,
          pendingApprovals: waits.get(s.id)?.approvals ?? 0,
          pendingQuestions: waits.get(s.id)?.questions ?? 0,
          // 没跑过就退回创建时间 —— 列表要按"最近动过"排序,不能有空洞
          lastActiveAt: st?.lastRunAt ?? s.createdAt,
        };
      }),
    });
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}

/** 新建会话:分配独立工作目录(= 项目 = 工作空间,一对一),并记下归属。 */
export async function POST(req: Request) {
  const { sessions, env, auth, agents, releases } = getContainer();

  let principal: Awaited<ReturnType<typeof auth.resolveWeb>>;
  try {
    principal = await auth.resolveWeb(req);
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }

  // assistantId 是改名前的字段名。回退一层是因为改名不该让已接入的调用方一夜之间 400 ——
  // 新调用方用 agentId,旧的照常能跑,等确认没人再发旧字段了再摘掉。
  const body = (await req.json().catch(() => ({}))) as {
    agentId?: string;
    /* 旧字段,仅供回退 */
    assistantId?: string;
    title?: string;
    versionMode?: "published" | "draft" | "market";
    /**
     * 构建页「试聊」:作者用草稿对话。只给网页登录且对该智能体有写权限的人;
     * 固定跑草稿,来源记 trial(不出现在 /chat 的普通会话列表里)。
     */
    trial?: boolean;
  };
  if (body.trial !== undefined && typeof body.trial !== "boolean") {
    return Response.json({ error: "trial 须为布尔值", code: "invalid_request" }, { status: 400 });
  }
  const trial = body.trial === true;
  if (trial && (body.versionMode === "published" || body.versionMode === "market")) {
    return Response.json({ error: "试聊固定使用草稿", code: "invalid_request" }, { status: 400 });
  }
  if (
    body.versionMode !== undefined &&
    body.versionMode !== "published" &&
    body.versionMode !== "market" &&
    body.versionMode !== "draft"
  ) {
    return Response.json(
      { error: "versionMode 须为 published、market 或 draft", code: "invalid_request" },
      { status: 400 },
    );
  }
  const agentId = body.agentId ?? body.assistantId ?? "default";
  let via: "access" | "market";
  try {
    via = await auth.assertCanInvoke(principal, agentId);
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }

  /*
   * 这个会话跑哪一版:
   * - API Key 建的会话是对外调用,跑已发布版本;
   * - 市场入口显式传 published,包括作者也锁定发布版;
   * - 不传模式时,网页上能改这个智能体的人(作者)跟随草稿 —— 改完马上能试;
   *   其他人跑已发布版本,作者没发布的改动不会出现在他们的对话里。
   * 从未发布的智能体一律跑草稿。
   * 只凭市场使用权的人(没有分享、不是作者)锁定市场版本 —— 上架审核通过的那一版。
   */
  let agentVersion: number | undefined;
  const agent = await agents.get(agentId);
  let canUseDraft = false;
  if (agent && principal.type === "web") {
    canUseDraft = hasResourceAccess(await auth.subjectOf(principal), agent);
  }
  if (trial && !canUseDraft) {
    return Response.json(
      { error: "仅有编辑权限的登录用户可在构建页试聊", code: "forbidden" },
      { status: 403 },
    );
  }
  if (body.versionMode === "draft" && !canUseDraft) {
    return Response.json(
      { error: "仅有编辑权限的登录用户可试运行草稿", code: "forbidden" },
      { status: 403 },
    );
  }
  if (body.versionMode === "published" && agent?.publishedVersion === undefined) {
    return Response.json({ error: "智能体尚未发布", code: "not_published" }, { status: 409 });
  }
  // 试聊走到这里时 canUseDraft 必为 true,不会锁定版本 —— 固定跑草稿
  if (via === "market" || body.versionMode === "market") {
    if (!agent || !isMarketUsable(agent))
      return Response.json({ error: "智能体已下架", code: "not_found" }, { status: 404 });
    agentVersion = agent.marketVersion;
  } else if (
    agent?.publishedVersion !== undefined &&
    (body.versionMode === "published" || !canUseDraft)
  ) {
    agentVersion = (await releases.resolve(agent)).version ?? undefined;
  }

  const id = randomUUID().replace(/-/g, "").slice(0, 24);
  const workspaceDir = workspacePathFor(env.dataDir, id);
  await fs.mkdir(workspaceDir, { recursive: true });

  const session = await sessions.create({
    id,
    agentId,
    workspaceDir,
    title: body.title,
    ownerId: principal.type === "web" ? principal.userId : undefined,
    callerApiKeyId: principal.type === "apiKey" ? principal.keyId : undefined,
    // API Key 建的会话没有人用归属,但花费要记在签发人头上
    billingUserId: principal.type === "web" ? principal.userId : principal.ownerId,
    source: principal.type === "web" ? (trial ? "trial" : "web") : "api",
    agentVersion,
  });

  const model = (await releases.modelsOf([session]).catch(() => new Map<string, string>())).get(
    session.id,
  );
  return NextResponse.json({ session: { ...session, model } }, { status: 201 });
}
