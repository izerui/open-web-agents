import { getContainer } from "@/lib/container";
import { agentAccessLevel } from "@/lib/modules/access/domain/principal";

/**
 * 按操作分级鉴权。
 *
 * 口径与智能体本身一致:能读定义的人(所有者、管理员;API Key 只读)才能看资料清单与正文;
 * 只凭市场使用权(含被分享)的人看不到。增删知识文档会改变回答内容,与改提示词同级,必须 write。
 */
export async function requirePermission(req: Request, agentId: string, need: "read" | "write") {
  const { agents, auth } = getContainer();
  // 保留 principal:API Key 的智能体绑定与"Key 不可写"都要算进去(见 agentAccessLevel)
  const principal = await auth.resolveWeb(req);
  const subject = await auth.subjectOf(principal);
  const agent = await agents.get(agentId);
  if (!agent) return { error: Response.json({ error: "not found" }, { status: 404 }) };

  const access = agentAccessLevel(principal, agent, subject);
  // 连读都无权 → 404,不确认资源存在
  if (access === "none") {
    return { error: Response.json({ error: "not found" }, { status: 404 }) };
  }
  if (need === "write" && access !== "write") {
    return { error: Response.json({ error: "no write permission" }, { status: 403 }) };
  }
  return { agent, principal, access };
}

/**
 * 这个人看到的那份文档清单:能改的人看草稿(构建页里改的就是它);只读的人看发布版 ——
 * 他们的会话跑的就是那一版,资料也该对得上。从未发布的看草稿。
 */
export async function visibleDocIds(r: {
  agent: Awaited<ReturnType<ReturnType<typeof getContainer>["agents"]["get"]>> & object;
  access: "read" | "write";
}): Promise<string[]> {
  if (r.access === "write") return r.agent.config.knowledge ?? [];
  const release = await getContainer().releases.resolve(r.agent);
  return release.config.knowledge ?? [];
}
