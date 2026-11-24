import { lockedListing, marketContext, marketError } from "../_lib/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Context) {
  try {
    const { id } = await params;
    const { market, principal, subject } = await marketContext(req);
    return Response.json(
      { agent: await market.detail(principal, subject, id) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return marketError(error);
  }
}

export async function PATCH(req: Request, { params }: Context) {
  try {
    const { id } = await params;
    const ctx = await marketContext(req);
    const { principal, audit } = ctx;
    const body = await req.json().catch(() => null);
    // 在锁住智能体行的事务里改:setListing 先读后写(已上架的沿用市场版本),中间插进来的作者下架
    // 会被它覆盖成「又上架了」。与审核通过、作者撤回 / 下架互斥(见 container.listingTx)
    const result = await lockedListing(ctx, id, async ({ market, requests }) => {
      const updated = await market.setListing(principal, id, body);
      if (!updated.listed) await requests.closePending(id, ctx.subject.userId, "管理员下架");
      return updated;
    });
    await audit.record({
      actor: principal,
      action: "agent.update",
      resource: { type: "agent", id },
      details: { via: "market", changed: ["marketListed", "marketCategory"], ...result },
      req,
    });
    return Response.json(result);
  } catch (error) {
    return marketError(error);
  }
}
