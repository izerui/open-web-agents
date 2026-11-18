import { lockedListing, marketContext, marketError } from "@/app/api/market/_lib/context";
import { MARKET_CATEGORIES } from "@/lib/modules/market/domain/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

/**
 * 审核一条上架申请。
 * body `{ action: "approve", category? }` —— 市场版本设为申请的那一版,上架到该类别
 *   (不给类别用申请里的;已上架的更新审核沿用当前类别);
 * body `{ action: "reject", reason }` —— 理由必填,所有者在构建页看得到。
 */
export async function POST(req: Request, { params }: Context) {
  try {
    const { id } = await params;
    const ctx = await marketContext(req);
    const body = await req.json().catch(() => null);
    // 先确认是管理员、申请存在,再锁住它的智能体在事务里处理(与作者撤回、下架互斥)
    const target = await ctx.requests.get(ctx.principal, id);
    const decided = await lockedListing(ctx, target.agentId, ({ requests }) =>
      requests.decide(ctx.principal, id, body),
    );
    const agent = await ctx.agents.get(decided.agentId);
    await ctx.audit.record({
      actor: ctx.principal,
      action: decided.status === "approved" ? "market.listing_approve" : "market.listing_reject",
      resource: { type: "agent", id: decided.agentId },
      ownerId: agent?.ownerId,
      details: {
        name: agent?.name ?? decided.agentId,
        requestId: decided.id,
        version: decided.version,
        ...(decided.category
          ? {
              category: decided.category,
              categoryName: MARKET_CATEGORIES.find((c) => c.id === decided.category)?.name,
            }
          : {}),
        ...(decided.reason ? { reason: decided.reason } : {}),
      },
      req,
    });
    return Response.json({ request: decided });
  } catch (error) {
    return marketError(error);
  }
}
