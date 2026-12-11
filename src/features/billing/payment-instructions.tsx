"use client";

import { fetchJson } from "@/lib/fetch-json";
import type { PaymentInstructions } from "@/lib/modules/billing/payment-instructions-ports";
import { Wallet } from "lucide-react";
import { useEffect, useState } from "react";

/** 付款说明:undefined = 读取中;null = 管理员还没填写 */
export function usePaymentInstructions(): [
  PaymentInstructions | null | undefined,
  (next: PaymentInstructions | null) => void,
] {
  const [value, setValue] = useState<PaymentInstructions | null | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    fetchJson<{ instructions: PaymentInstructions | null }>("/api/billing/payment-instructions", {
      signal: controller.signal,
    })
      .then((d) => setValue(d.instructions))
      // 读不到就当没填:不影响下单,订单上提示联系管理员
      .catch(() => setValue(null));
    return () => controller.abort();
  }, []);
  return [value, setValue];
}

/**
 * 充值页的「付款方式」:在线支付没接,下单后照这里付款,管理员确认收款后发放积分。
 * 管理员没填时不显示(待处理订单上会提示联系管理员)。
 */
export function PaymentInstructionsBox({
  value,
}: { value: PaymentInstructions | null | undefined }) {
  if (!value) return null;
  return (
    <section
      aria-label="付款方式"
      className="mb-4 rounded-lg border border-line-soft bg-card shadow-card px-[22px] py-4"
    >
      <h2 className="mb-1.5 flex items-center gap-2 text-[15px] font-semibold">
        <Wallet className="size-4" aria-hidden="true" />
        付款方式
      </h2>
      <p className="m-0 text-sm leading-relaxed break-words whitespace-pre-wrap">{value.text}</p>
      <p className="mt-2 mb-0 text-xs text-muted-foreground">
        下单后按上面的方式付款，管理员确认收款后积分到账。订单 7 天内未确认会自动过期。
      </p>
    </section>
  );
}
