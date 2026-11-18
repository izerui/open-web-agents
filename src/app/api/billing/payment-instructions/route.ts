import { getContainer } from "@/lib/container";
import { authErrorResponse } from "@/lib/modules/access/application/authorize";
import { PAYMENT_INSTRUCTIONS_MAX } from "@/lib/modules/billing/payment-instructions-ports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 充值付款说明。在线支付没接,用户下单后要知道付给谁、怎么付、付完找谁 ——
 * 管理员在「套餐与订单」里填,充值页和待处理订单上显示。
 * GET:登录用户都能读(没填过为 null);PUT { text }:仅管理员,空字符串 = 清空,记审计。
 */
export async function GET(req: Request) {
  try {
    const { auth, paymentInstructions } = getContainer();
    const principal = await auth.resolveWeb(req);
    if (principal.type !== "web")
      return Response.json({ error: "集成 Key 无权读取付款说明" }, { status: 403 });
    return Response.json(
      { instructions: await paymentInstructions.get() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}

export async function PUT(req: Request) {
  try {
    const { auth, paymentInstructions, audit } = getContainer();
    const principal = await auth.resolveWeb(req);
    auth.assertCanAdministerPlatform(principal);
    if (principal.type !== "web") return Response.json({ error: "forbidden" }, { status: 403 });
    const body = (await req.json().catch(() => null)) as { text?: unknown } | null;
    if (typeof body?.text !== "string") {
      return Response.json({ error: "text 须为文字" }, { status: 400 });
    }
    const text = body.text.trim();
    if ([...text].length > PAYMENT_INSTRUCTIONS_MAX) {
      return Response.json(
        { error: `付款说明不能超过 ${PAYMENT_INSTRUCTIONS_MAX} 字` },
        { status: 400 },
      );
    }
    const before = await paymentInstructions.get();
    const saved = await paymentInstructions.set(text, principal.userId);
    await audit.record({
      actor: principal,
      action: "billing.payment_instructions_update",
      resource: { type: "platform", id: "payment_instructions" },
      details: { chars: [...text].length, cleared: !text, hadBefore: before !== null },
      req,
    });
    return Response.json({ instructions: saved });
  } catch (err) {
    const res = authErrorResponse(err);
    if (res) return res;
    throw err;
  }
}
