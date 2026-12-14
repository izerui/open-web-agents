"use client";

import { LoadError } from "@/components/load-error";
import { SlideIndicator } from "@/components/motion/slide-indicator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, SkeletonTable } from "@/features/settings/space-page";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatTime } from "@/lib/format-time";
import { creditsAmount, creditsExact } from "@/lib/modules/billing/domain/credits-display";
import type { PendingChargeItem, PendingReason } from "@/lib/modules/billing/run-charge-ports";
import { cn } from "@/lib/utils";
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

const REASON: Record<PendingReason, { label: string; hint: string }> = {
  owed: { label: "欠款", hint: "余额不足未扣齐，充值后自动补扣" },
  usage_unknown: { label: "用量未知", hint: "运行过，但结算时没有拿到用量" },
  unpriced: {
    label: "无法完整计价",
    hint: "取不到本次运行主模型的价目，或上游计量有读不出的计数；能算出的部分已扣",
  },
};
const REASONS = Object.keys(REASON) as PendingReason[];

type Counts = Record<PendingReason, number>;

/** 差额:欠款为还欠的;其余为空 */
function gap(c: PendingChargeItem): string {
  if (c.reason === "owed") return `欠 ${creditsAmount(c.owedMicro ?? "0")}`;
  return "—";
}

/**
 * 管理员:所有账号的待核对(暂记)计费记录,只读。
 * 处理操作(核销、退还、确认结清)涉及新的账务规则,尚未提供。
 */
export function PendingCharges({ onSelectAccount }: { onSelectAccount?: (id: string) => void }) {
  const [reason, setReason] = useState<PendingReason | "">("");
  const [items, setItems] = useState<PendingChargeItem[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [next, setNext] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);

  const load = useCallback(
    async (cursor?: string) => {
      const mine = ++seq.current;
      setLoading(true);
      const params = new URLSearchParams({ limit: "50" });
      if (reason) params.set("reason", reason);
      if (cursor) params.set("cursor", cursor);
      try {
        const r = await fetchJson<{
          items: PendingChargeItem[];
          nextCursor?: string;
          counts: Counts;
        }>(`/api/admin/billing-pending?${params}`);
        if (mine !== seq.current) return;
        setItems((prev) => (cursor ? [...prev, ...r.items] : r.items));
        setNext(r.nextCursor);
        setCounts(r.counts);
        setError("");
      } catch (err) {
        if (mine === seq.current) setError(errorText(err));
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    },
    [reason],
  );
  useEffect(() => {
    // 换筛选条件:旧结果留着,新结果到了直接替换,不先清空闪成占位(原型、motion.md「筛选、搜索、翻页」)
    void load();
  }, [load]);

  const total = counts ? REASONS.reduce((n, r) => n + counts[r], 0) : 0;
  const shown = reason ? REASON[reason].label : "全部";
  return (
    // 原型 admin-billing 对账页签下半部分「待核对」:标题行(标题、条数、原因分段、刷新)+ 一张卡片装表格 + 一行说明
    <section aria-label="待核对计费">
      <div className="mt-[26px] mb-3 flex flex-wrap items-center gap-2.5">
        <h2 className="font-display text-xl font-semibold">待核对</h2>
        <span className="text-[13px] text-muted-foreground">
          所有账号{counts ? `，${total.toLocaleString()} 条` : ""}
        </span>
        <fieldset className="owa-seg ml-auto" aria-label="按原因筛选">
          {(["", ...REASONS] as const).map((r) => (
            <button
              key={r || "all"}
              type="button"
              aria-pressed={reason === r}
              title={r ? REASON[r].hint : undefined}
              className="max-md:h-10"
              onClick={() => setReason(r)}
            >
              {r ? REASON[r].label : "全部"} {counts ? (r ? counts[r] : total) : ""}
            </button>
          ))}
          <SlideIndicator kind="thumb" memoKey="pending-reason" />
        </fieldset>
        <Button
          variant="ghost"
          size="icon-sm"
          className="w-[30px]"
          title="刷新待核对"
          aria-label="刷新待核对"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw className={cn("size-4", loading && "animate-spin")} />
        </Button>
      </div>
      <div className="overflow-hidden rounded-lg border border-line-soft bg-card shadow-card">
        {error ? (
          <div className="p-4">
            <LoadError
              compact
              what="待核对记录"
              message={error}
              onRetryAction={() => void load()}
            />
          </div>
        ) : items.length === 0 ? (
          loading ? (
            <SkeletonTable rows={4} cols={8} />
          ) : (
            <EmptyState title={`没有「${shown}」的待核对记录`} />
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="owa-tb w-full border-collapse" data-testid="pending-charges">
              <caption className="sr-only">待核对计费记录</caption>
              <thead>
                <tr>
                  {["时间", "账号", "智能体", "运行", "原因", "应扣", "实际扣除", "差额"].map(
                    (t, i) => (
                      <th scope="col" key={t} className={i < 5 ? "text-left" : "text-right"}>
                        {t}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.runId} data-testid="pending-charge">
                    <td className="text-muted-foreground">{formatTime(c.createdAt)}</td>
                    <td>
                      {onSelectAccount ? (
                        <button
                          type="button"
                          className="text-left underline-offset-2 hover:underline"
                          title="查看这个账号的余额与流水"
                          onClick={() => onSelectAccount(c.accountId)}
                        >
                          {c.accountEmail ?? `已删除的账号 ${c.accountId}`}
                        </button>
                      ) : (
                        (c.accountEmail ?? `已删除的账号 ${c.accountId}`)
                      )}
                    </td>
                    <td>{c.agentName ?? "已删除的智能体"}</td>
                    <td className="font-mono text-[12.5px] text-ink-tag">{c.runId}</td>
                    <td title={REASON[c.reason].hint}>
                      <Badge variant={c.reason === "owed" ? "destructive" : "warning"}>
                        {REASON[c.reason].label}
                      </Badge>
                    </td>
                    <td
                      className="text-right tabular-nums"
                      title={`${creditsExact(c.estimatedMicro ?? "0")} 积分`}
                    >
                      {creditsAmount(c.estimatedMicro ?? "0")}
                    </td>
                    <td
                      className="text-right tabular-nums"
                      title={`${creditsExact(c.chargedMicro ?? "0")} 积分`}
                    >
                      {creditsAmount(c.chargedMicro ?? "0")}
                    </td>
                    <td
                      className={cn(
                        "text-right tabular-nums",
                        c.reason === "owed" && "text-destructive",
                      )}
                    >
                      {gap(c)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {next && !error && (
        <div className="mt-3 flex justify-center">
          <Button variant="outline" size="sm" disabled={loading} onClick={() => void load(next)}>
            加载更早的
          </Button>
        </div>
      )}
      <p className="mt-2.5 text-xs text-muted-foreground">
        目前只列出，不提供核销、退还或确认结清等处理操作；欠款会在账户下次入账时自动补扣。
      </p>
    </section>
  );
}
