import { randomUUID } from "node:crypto";
import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import {
  type Principal,
  agentAccessLevel,
  isMarketUsable,
} from "@/lib/modules/access/domain/principal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * 分享:把已上架的智能体直接推给指定账号或用户组 —— 对方在「分享给我的」和新会话列表里直接看到,
 * 不用去市场里找。分享不额外授予任何权限(能用、能克隆、看不到定义,与市场使用者一样),
 * 所以只有上架了才能分享;下架后分享随之失效,重新上架自动恢复。
 * 管理分享是所有者的决定:只有所有者与平台管理员能看、能改(见 domain/grants.ts)。
 */

/** 只有所有者与平台管理员能管理分享;连读都无权的不确认资源存在 */
async function requireOwner(req: Request, agentId: string) {
  const { agents, grants, auth } = getContainer();
  // 保留 principal:API Key 不能管理分享(agentAccessLevel 对 Key 最多给 read)
  const principal = await auth.resolveWeb(req);
  const subject = await auth.subjectOf(principal);
  const agent = await agents.get(agentId);
  if (!agent) return { error: Response.json({ error: "not found" }, { status: 404 }) };
  if (agentAccessLevel(principal, agent, subject) !== "write") {
    return { error: Response.json({ error: "not found" }, { status: 404 }) };
  }
  const list = await grants.listForResource("agent", agentId);
  return { subject, agent, list, principal };
}

/** 查看某智能体当前分享给了谁。 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const r = await requireOwner(req, id);
    if (r.error) return r.error;
    // 附上人能看懂的对象名:按账号分享显示邮箱、按组分享显示组名(查不到为 null,前端退回显示 id)
    const { users, groups } = getContainer();
    const labeled = await Promise.all(
      r.list.map(async (g) => {
        const label =
          g.principalType === "user"
            ? ((await users.get(g.principalId).catch(() => null))?.email ?? null)
            : ((await groups.get(g.principalId).catch(() => null))?.name ?? null);
        return { ...g, label };
      }),
    );
    return Response.json({ grants: labeled });
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}

interface ShareBody {
  /** 分享对象:"group:<组 id>" → 整个用户组;其它 → 按邮箱找具体账号 */
  target?: string;
}

/** 分享给一个账号或用户组(重复分享同一对象按覆盖处理)。 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { grants, users, groups } = getContainer();

  try {
    const r = await requireOwner(req, id);
    if (r.error) return r.error;
    if (!isMarketUsable(r.agent)) {
      return Response.json(
        { error: "上架到市场后才能分享:分享是把上架的智能体直接推给对方", code: "not_listed" },
        { status: 409 },
      );
    }

    const body = (await req.json().catch(() => ({}))) as ShareBody;
    const target = body.target?.trim();
    if (!target) return Response.json({ error: "target is required" }, { status: 400 });
    if (target === "public") {
      return Response.json(
        { error: "不再支持公开给所有账号:想让全平台使用,请申请上架", code: "invalid_request" },
        { status: 400 },
      );
    }

    const newId = () => randomUUID().replace(/-/g, "").slice(0, 24);
    if (target.startsWith("group:")) {
      const groupId = target.slice(6);
      // 组必须存在 —— 否则分享永远匹配不上任何人,界面却显示已分享
      if (!(await groups.get(groupId))) {
        return Response.json({ error: "组不存在" }, { status: 404 });
      }
      const g = await grants.grant({
        id: newId(),
        resourceType: "agent",
        resourceId: id,
        principalType: "group",
        principalId: groupId,
        permission: "use",
      });
      await shareAudited(req, r, g, `group:${groupId}`);
      return Response.json({ grant: g }, { status: 201 });
    }

    // 按邮箱分享:先确认账号存在,避免分享给打错的邮箱后静默无效
    const user = await users.findByEmail(target);
    if (!user) return Response.json({ error: `用户不存在:${target}` }, { status: 404 });

    const g = await grants.grant({
      id: newId(),
      resourceType: "agent",
      resourceId: id,
      principalType: "user",
      principalId: user.id,
      permission: "use",
    });
    await shareAudited(req, r, g, user.email);
    return Response.json({ grant: g, email: user.email }, { status: 201 });
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}

/** 取消一条分享。 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { grants } = getContainer();
  try {
    const r = await requireOwner(req, id);
    if (r.error) return r.error;

    const grantId = new URL(req.url).searchParams.get("grantId");
    if (!grantId) return Response.json({ error: "grantId is required" }, { status: 400 });

    // 只允许取消本智能体上的分享,防止拿别的资源的 grantId 越权删除
    const revoked = r.list.find((g) => g.id === grantId);
    if (!revoked) {
      return Response.json({ error: "grant not found on this agent" }, { status: 404 });
    }
    await grants.revoke(grantId);
    await getContainer().audit.record({
      actor: r.principal,
      action: "agent.unshare",
      resource: { type: "agent", id },
      ownerId: r.agent.ownerId,
      details: {
        grantId,
        principalType: revoked.principalType,
        principalId: revoked.principalId,
      },
      req,
    });
    return Response.json({ revoked: grantId });
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}

/** 记一条"分享"审计。target 是人能看懂的对象:group:<id> / 邮箱。 */
async function shareAudited(
  req: Request,
  r: { principal: Principal; agent: { id: string; ownerId: string } },
  g: { id: string },
  target: string,
): Promise<void> {
  await getContainer().audit.record({
    actor: r.principal,
    action: "agent.share",
    resource: { type: "agent", id: r.agent.id },
    ownerId: r.agent.ownerId,
    details: { grantId: g.id, target },
    req,
  });
}
