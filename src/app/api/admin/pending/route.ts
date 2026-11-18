import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 管理区待办数量(顶栏「管理」与侧栏的角标):还在有效期内、等人工确认的充值订单。仅管理员。
 */
export async function GET(req: Request) {
  try {
    const { auth, packages } = getContainer();
    const principal = await auth.resolveWeb(req);
    auth.assertCanAdministerPlatform(principal);
    return Response.json(
      { orders: await packages.countPendingOrders() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}
