"use client";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { usePaymentInstructions } from "@/features/billing/payment-instructions";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatTime } from "@/lib/format-time";
import {
  PAYMENT_INSTRUCTIONS_MAX,
  type PaymentInstructions,
} from "@/lib/modules/billing/payment-instructions-ports";
import { useEffect, useState } from "react";
import { toast } from "sonner";

/**
 * 管理端「付款方式」:在线支付没接,用户下单后照这段说明付款(收款账户、二维码在哪看、付完找谁)。
 * 充值页与用户的待处理订单上显示;留空 = 不显示,订单上提示联系管理员。
 */
export function PaymentInstructionsEditor() {
  const [saved, setSaved] = usePaymentInstructions();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (saved !== undefined) setText(saved?.text ?? "");
  }, [saved]);

  const dirty = saved !== undefined && text.trim() !== (saved?.text ?? "");
  const tooLong = [...text.trim()].length > PAYMENT_INSTRUCTIONS_MAX;

  async function save() {
    setBusy(true);
    setError("");
    try {
      const r = await fetchJson<{ instructions: PaymentInstructions | null }>(
        "/api/billing/payment-instructions",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        },
      );
      setSaved(r.instructions);
      toast.success(r.instructions ? "付款方式已保存，用户在充值页就能看到" : "付款方式已清空");
    } catch (e) {
      setError(`保存失败：${errorText(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="payment-instructions-title"
      className="mb-4 rounded-lg border border-line-soft bg-card shadow-card px-5 py-4"
    >
      <h2 id="payment-instructions-title" className="text-[15px] font-semibold">
        付款方式
      </h2>
      <p className="mt-0.5 mb-2.5 text-[13px] text-muted-foreground">
        在线支付还没接，用户下单后照这里付款。写清收款账户、付款备注怎么填、付完找谁确认；用户在充值页和自己的待处理订单上看到。
      </p>
      <Textarea
        aria-label="付款方式说明"
        rows={4}
        value={text}
        disabled={saved === undefined || busy}
        placeholder={
          "例如：\n对公账户：某某科技有限公司 6222 0000 0000 0000（招商银行某某支行）\n转账备注填订单号；付款后在企业微信找「财务-小王」确认"
        }
        onChange={(e) => {
          setText(e.target.value);
          setError("");
        }}
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button size="sm" disabled={!dirty || tooLong || busy} onClick={() => void save()}>
          {busy ? "保存中…" : "保存"}
        </Button>
        <span className={tooLong ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {tooLong
            ? `超过 ${PAYMENT_INSTRUCTIONS_MAX} 字上限`
            : saved
              ? `上次保存 ${formatTime(saved.updatedAt)}`
              : saved === null
                ? "还没填写：用户的待处理订单上会提示联系管理员"
                : "载入中…"}
        </span>
        {error && (
          <output className="text-xs text-destructive" aria-live="assertive">
            {error}
          </output>
        )}
      </div>
    </section>
  );
}
