import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import { LEDGER_MAX_MONTHS } from "@/lib/modules/billing/domain/ledger-overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 积分账目汇总(只读,管理员):?months=1~24(默认 12)。
 * 每月的流入(订单 / 人工发放 / 批量发放)、消耗、扣回、免除,以及此刻的未消耗余额与欠款合计。
 * 口径见 billing/domain/ledger-overview.ts。
 */
export async function GET(req: Request) {
  try {
    const { auth, runCharges } = getContainer();
    auth.assertCanAdministerPlatform(await auth.resolveWeb(req));
    const raw = new URL(req.url).searchParams.get("months");
    const months = raw === null ? 12 : Number(raw);
    if (!Number.isInteger(months) || months < 1 || months > LEDGER_MAX_MONTHS) {
      return Response.json({ error: `months 须为 1~${LEDGER_MAX_MONTHS} 的整数` }, { status: 400 });
    }
    return Response.json(await runCharges.ledgerOverview(Date.now(), months), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}
