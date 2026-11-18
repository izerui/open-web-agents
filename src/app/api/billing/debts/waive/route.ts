import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import { isReservedReference, waiverTag } from "@/lib/modules/billing/domain/wallet";
import { BillingError } from "@/lib/modules/billing/ports";
import { isValidIdempotencyKey } from "@/lib/modules/run/domain/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 管理员免除一个账号的全部欠款:欠着的运行逐笔免掉(不再补扣),每笔在流水里留一条「免除欠款」,
 * 余额不变。免掉的仍计入月度用量;用量还不完整的运行照旧待核对,最终费用更低时多扣的照常退还。
 * 必须写说明、带 Idempotency-Key,记入审计。
 *
 * 【重试】同一 Idempotency-Key 再来:把上次没免完的接着免(上次中途失败时),结果按这次操作
 * 留下的全部免除流水算,审计按同一去重键补记 —— 上次免除已生效、审计却没写成时,重试能补上,
 * 而不是回一句「没有欠款」让审计永远缺这一笔。同一键换了说明 → 409。
 * → 201 { runs, totalMicroCredits, replayed:false };重放 200 replayed:true;
 *   没有欠款(这个键也没免过)→ 409 no_debt
 */
export async function POST(req: Request) {
  try {
    const { auth, users, audit, billing, runCharging } = getContainer();
    const principal = await auth.resolveWeb(req);
    auth.assertCanAdministerPlatform(principal);
    const actor = await auth.subjectOf(principal);
    const key = req.headers.get("Idempotency-Key")?.trim();
    if (!key || !isValidIdempotencyKey(key) || isReservedReference(key)) {
      return Response.json({ error: "须提供有效的 Idempotency-Key" }, { status: 400 });
    }
    const body = (await req.json().catch(() => null)) as {
      accountId?: unknown;
      reason?: unknown;
    } | null;
    if (
      !body ||
      typeof body.accountId !== "string" ||
      typeof body.reason !== "string" ||
      !body.reason.trim() ||
      body.reason.length > 500
    ) {
      return Response.json({ error: "须指定账号和 1~500 字免除说明" }, { status: 400 });
    }
    const account = await users.get(body.accountId);
    if (!account) return Response.json({ error: "账号不存在" }, { status: 404 });
    const reason = body.reason.trim();
    const tag = waiverTag(key);

    const prior = await billing.findWaivers(account.id, tag);
    if (prior.some((e) => e.reason !== reason)) {
      return Response.json(
        { error: "同一请求编号的免除说明不一致", code: "idempotency_conflict" },
        { status: 409 },
      );
    }
    const done = await runCharging.waiveDebts(account.id, { actorId: actor.userId, reason, tag });
    const entries = done.runs > 0 ? await billing.findWaivers(account.id, tag) : prior;
    if (entries.length === 0) {
      return Response.json({ error: "这个账号没有欠款", code: "no_debt" }, { status: 409 });
    }
    const totalMicroCredits = entries
      .reduce((sum, e) => sum + BigInt(e.amountMicroCredits), 0n)
      .toString();
    await audit.record({
      dedupeKey: `billing.debt_waive:${account.id}:${tag}`,
      actor: principal,
      action: "billing.debt_waive",
      resource: { type: "wallet", id: account.id },
      ownerId: account.id,
      details: { runs: entries.length, amountMicroCredits: totalMicroCredits, reason },
      req,
    });
    const replayed = prior.length > 0 && done.runs === 0;
    return Response.json(
      { runs: entries.length, totalMicroCredits, replayed },
      { status: replayed ? 200 : 201 },
    );
  } catch (err) {
    const response = authErrorResponse(err);
    if (response) return response;
    if (err instanceof BillingError)
      return Response.json({ error: err.message, code: err.code }, { status: err.status });
    throw err;
  }
}
