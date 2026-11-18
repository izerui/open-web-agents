import { openAgent } from "@/app/api/agents/_lib/agent-access";
import { lockedListing, marketError } from "@/app/api/market/_lib/context";
import { getContainer } from "@/lib/container";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

/**
 * 作者自己从市场下架(不需要审核;重新上架仍要提交申请)。
 * 同时关掉待审核的更新申请 —— 不然管理员之后通过,会把作者刚撤下的智能体又放回市场。
 * → 200 { id, listed: false };409 not_listed
 */
export async function DELETE(req: Request, { params }: Context) {
  const { id } = await params;
  const opened = await openAgent(req, id, "read");
  if (!opened.ok) return opened.res;
  const container = getContainer();
  try {
    // 锁住智能体行:与管理员「通过」互斥,不会出现刚下架又被通过放回市场
    const { result, closed } = await lockedListing(container, id, async ({ market, requests }) => ({
      result: await market.unlistOwn(opened.principal, opened.subject, opened.agent),
      closed: await requests.closePending(id, opened.subject.userId, "作者下架"),
    }));
    await container.audit.record({
      actor: opened.principal,
      action: "market.unlist_self",
      resource: { type: "agent", id },
      ownerId: opened.agent.ownerId,
      details: {
        name: opened.agent.name,
        version: opened.agent.marketVersion,
        ...(closed ? { withdrawnRequest: closed.id } : {}),
      },
      req,
    });
    return Response.json(result);
  } catch (error) {
    return marketError(error);
  }
}
