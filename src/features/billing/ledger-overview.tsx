"use client";

// 计费「概览」顶部的积分账目:积分从哪来、到哪去、还剩多少、还欠多少(管理员)。
// 口径见 lib/modules/billing/domain/ledger-overview.ts。只读;扣回、免除欠款在「账户」里对单个账号操作。

import { LoadError } from "@/components/load-error";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { CardHead, tb } from "@/features/settings/space-page";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { creditsAmount, creditsExact } from "@/lib/modules/billing/domain/credits-display";
import type { LedgerOverview } from "@/lib/modules/billing/domain/ledger-overview";
import { cn } from "@/lib/utils";
import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ledgerOverviewTotals } from "./billing-display";

const RANGES = [6, 12, 24] as const;

export function LedgerOverviewPanel({
  version = 0,
}: {
  /** 账户里扣回、免除欠款之后加一:汇总跟着重读 */
  version?: number;
}) {
  const [months, setMonths] = useState<(typeof RANGES)[number]>(12);
  const [data, setData] = useState<LedgerOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // 连着切月数时,只认最后一次请求的结果(慢的旧响应不能盖掉新的)
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    setError("");
    try {
      const next = await fetchJson<LedgerOverview>(`/api/admin/billing-ledger?months=${months}`);
      if (mine === seq.current) setData(next);
    } catch (e) {
      if (mine === seq.current) setError(errorText(e));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [months]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version 变了就重读
  useEffect(() => {
    void load();
  }, [load, version]);

  const t = data ? ledgerOverviewTotals(data) : null;
  const cols = ["月份", "购买到账", "人工发放", "批量发放", "消耗", "扣回", "免除欠款"];

  return (
    <>
      {data && t && (
        <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="ledger-stats">
          <Stat
            label="未消耗余额"
            title={`可用 ${creditsExact(data.available)}，冻结中 ${creditsExact(data.reserved)}`}
            note="全平台可用 + 冻结中"
          >
            {creditsAmount(t.unspent)}
          </Stat>
          <Stat
            label="欠款合计"
            note={data.owingAccounts > 0 ? `${data.owingAccounts} 个账号欠着` : "没有欠款"}
            warn={data.owingAccounts > 0}
          >
            {creditsAmount(data.owed)}
          </Stat>
          <Stat label="本月流入" note="购买 + 人工 + 批量">
            {creditsAmount(t.thisMonthInflow)}
          </Stat>
          <Stat label="本月消耗" note="运行实扣，已减去退还">
            {creditsAmount(t.thisMonthConsumed)}
          </Stat>
        </dl>
      )}
      <section
        className="mb-4 rounded-lg border border-line-soft bg-card shadow-card"
        aria-label="积分账目"
      >
        <CardHead
          title="积分账目"
          meta="按北京时间的自然月，与月度上限同一口径"
          actions={
            <>
              <NativeSelect
                aria-label="看多少个月"
                className="h-[34px] w-28"
                value={months}
                onChange={(e) => setMonths(Number(e.target.value) as (typeof RANGES)[number])}
              >
                {RANGES.map((n) => (
                  <option key={n} value={n}>
                    近 {n} 个月
                  </option>
                ))}
              </NativeSelect>
              <Button
                variant="ghost"
                size="icon-sm"
                className="w-[30px]"
                title="刷新积分账目"
                aria-label="刷新积分账目"
                disabled={loading}
                onClick={() => void load()}
              >
                <RefreshCw className={cn("size-4", loading && "animate-spin")} />
              </Button>
            </>
          }
        />
        {error && (
          <div className="px-[22px] pb-4">
            <LoadError compact what="积分账目" message={error} onRetryAction={() => void load()} />
          </div>
        )}
        {!data ? (
          error ? null : (
            <p className="px-[22px] pb-5 text-sm text-muted-foreground">载入中…</p>
          )
        ) : (
          <div className={tb.wrap}>
            <table className={cn("owa-tb", tb.table, "min-w-[720px]")} data-testid="ledger-months">
              <thead>
                <tr>
                  {cols.map((c, i) => (
                    <th
                      key={c}
                      scope="col"
                      className={cn(
                        tb.th,
                        i === 0 ? tb.first : tb.right,
                        i === cols.length - 1 && tb.last,
                      )}
                    >
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.months.map((m) => {
                  const cells = [
                    m.inflow.order,
                    m.inflow.manual,
                    m.inflow.batch,
                    m.consumed,
                    m.debited,
                    m.waived,
                  ];
                  return (
                    <tr key={m.label}>
                      <th scope="row" className={cn(tb.td, tb.first, "text-left font-medium")}>
                        {m.label}
                      </th>
                      {cells.map((v, i) => (
                        <td
                          // biome-ignore lint/suspicious/noArrayIndexKey: 列固定
                          key={i}
                          className={cn(
                            tb.td,
                            tb.num,
                            tb.right,
                            // 原型 .ab-mono:等宽 12.5px、标签色;0 显示成灰色「—」
                            "font-mono text-[12.5px]",
                            i === cells.length - 1 && tb.last,
                            v === "0" ? "text-muted-foreground" : "text-ink-tag",
                          )}
                          title={v === "0" ? undefined : `${creditsExact(v)} 积分`}
                        >
                          {v === "0" ? "—" : creditsAmount(v)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function Stat({
  label,
  note,
  title,
  warn,
  children,
}: {
  label: string;
  note: string;
  title?: string;
  warn?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="owa-stat min-w-0 rounded-lg border border-line-soft bg-card px-5 py-4 shadow-card">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          // 原型 admin-billing .ab-stats .stat .n 24px
          "mt-0.5 break-all text-2xl leading-[1.35] font-semibold tabular-nums",
          warn && "text-warning-text",
        )}
        title={title}
      >
        {children}
      </dd>
      <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}
