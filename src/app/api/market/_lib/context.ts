import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import { AgentMarket, MarketError } from "@/lib/modules/market/application/catalog";
import { ListingRequests } from "@/lib/modules/market/application/listing-requests";

/** 上架申请(A13):批准时由 market.approveListing 把市场版本设为申请的那一版 */
export function listingRequestsOf(
  container: ReturnType<typeof getContainer>,
  market?: AgentMarket,
) {
  return new ListingRequests({
    repo: container.listingRequests,
    releases: container.releases,
    market: market ?? new AgentMarket(container.agents, container.releases, container.marketStats),
  });
}

/**
 * 在锁住智能体行的事务里操作上架申请与上架状态(审核通过、撤回、自己下架互斥,见 container.listingTx)。
 * 里面的读写都走事务内的仓储;版本读取(只读)照常用容器里的。
 */
export function lockedListing<T>(
  container: ReturnType<typeof getContainer>,
  agentId: string,
  fn: (s: {
    agents: ReturnType<typeof getContainer>["agents"];
    requests: ListingRequests;
    market: AgentMarket;
  }) => Promise<T>,
): Promise<T> {
  return container.listingTx(agentId, ({ agents, listingRequests }) => {
    const market = new AgentMarket(agents, container.releases, container.marketStats);
    return fn({
      agents,
      market,
      requests: new ListingRequests({
        repo: listingRequests,
        releases: container.releases,
        market,
      }),
    });
  });
}

export async function marketContext(req: Request) {
  const container = getContainer();
  const principal = await container.auth.resolveWeb(req);
  const market = new AgentMarket(container.agents, container.releases, container.marketStats);
  return {
    ...container,
    principal,
    subject: await container.auth.subjectOf(principal),
    market,
    requests: listingRequestsOf(container, market),
  };
}

export function marketError(error: unknown) {
  const authError = authErrorResponse(error);
  if (authError) return authError;
  if (error instanceof MarketError) {
    return Response.json({ code: error.code, error: error.message }, { status: error.status });
  }
  throw error;
}
