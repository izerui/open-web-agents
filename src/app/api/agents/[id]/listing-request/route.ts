import { openAgent } from "@/app/api/agents/_lib/agent-access";
import { listingRequestsOf, lockedListing, marketError } from "@/app/api/market/_lib/context";
import { getContainer } from "@/lib/container";
import { MarketError } from "@/lib/modules/market/application/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

/**
 * 上架申请(A13,所有者端;构建页「发布」阶段调用)。
 * 只有所有者与管理员能申请、查看、撤回;看不到这个智能体的人照常 404,不确认它存在。
 */
export async function GET(req: Request, { params }: Context) {
  const { id } = await params;
  const opened = await openAgent(req, id, "read");
  if (!opened.ok) return opened.res;
  try {
    const latest = await listingRequestsOf(getContainer()).latest(
      opened.principal,
      opened.subject,
      opened.agent,
    );
    // 上过市场、现在不在:类别只在上架时写入,下架后保留(作者自己下架或管理员下架都算)
    const wasListed = !opened.agent.marketListed && opened.agent.marketCategory !== undefined;
    return Response.json(
      { request: latest, wasListed },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return marketError(error);
  }
}

/** body `{ note?: string, category?: string }`(category 须为市场类别);版本取当前发布版 */
export async function POST(req: Request, { params }: Context) {
  const { id } = await params;
  const opened = await openAgent(req, id, "read");
  if (!opened.ok) return opened.res;
  const container = getContainer();
  try {
    const body = await req.json().catch(() => null);
    const created = await lockedListing(container, id, async ({ agents, requests }) => {
      const current = await agents.get(id);
      if (!current) throw new MarketError(404, "not_found", "智能体已删除");
      return requests.submit(opened.principal, opened.subject, current, body);
    });
    await container.audit.record({
      actor: opened.principal,
      action: "market.listing_request",
      resource: { type: "agent", id },
      ownerId: opened.agent.ownerId,
      details: {
        name: opened.agent.name,
        version: created.version,
        note: created.note,
        category: created.requestedCategory,
      },
      req,
    });
    return Response.json({ request: created }, { status: 201 });
  } catch (error) {
    return marketError(error);
  }
}

/** 作者撤回待审核的申请(上架申请或更新审核) → 200 { request };409 no_pending / not_pending */
export async function DELETE(req: Request, { params }: Context) {
  const { id } = await params;
  const opened = await openAgent(req, id, "read");
  if (!opened.ok) return opened.res;
  const container = getContainer();
  try {
    const withdrawn = await lockedListing(container, id, ({ requests }) =>
      requests.withdraw(
        opened.principal,
        opened.subject,
        opened.agent,
        new URL(req.url).searchParams.get("requestId") ?? "",
      ),
    );
    await container.audit.record({
      actor: opened.principal,
      action: "market.listing_withdraw",
      resource: { type: "agent", id },
      ownerId: opened.agent.ownerId,
      details: { name: opened.agent.name, version: withdrawn.version },
      req,
    });
    return Response.json({ request: withdrawn });
  } catch (error) {
    return marketError(error);
  }
}
