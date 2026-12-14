"use client";

import { LoadError } from "@/components/load-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Banner, EmptyState, SkeletonTable } from "@/features/settings/space-page";
import { beijingDayKey } from "@/lib/beijing-time";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { creditsAmount } from "@/lib/modules/billing/domain/credits-display";
import type { ReconCategory, ReconLine } from "@/lib/modules/billing/domain/reconciliation";
import { formatYuan } from "@/lib/modules/capabilities/domain/pricing";
import { cn } from "@/lib/utils";
import { AlertTriangle, Download, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { reconTotals } from "./billing-display";

type Line = ReconLine & { providerName: string | null };

/** 缺失或不完整的数据类别:只计条数(及能算的部分),不代表已核实为零 */
const GAPS: { key: ReconCategory; label: string }[] = [
  { key: "unpriced", label: "无法完整计价" },
  { key: "snapshot_provisional", label: "快照暂记" },
  { key: "snapshot_settled", label: "按快照结清" },
  { key: "usage_unknown", label: "用量未知" },
  { key: "no_usage_zero", label: "未观察到用量（按 0 结清）" },
  { key: "not_started", label: "未开始" },
  { key: "open", label: "进行中" },
];

const fmt = (n: number) => n.toLocaleString();

/** 不完整的数据:每类一个标签(只计条数,不代表已核实为零) */
function GapTags({ line: l }: { line: Line }) {
  const u = l.unpricedTokens;
  const unpriced = u.input + u.output + u.cacheRead + u.cacheWrite;
  const tags = GAPS.filter((g) => l.counts[g.key] > 0);
  if (tags.length === 0 && unpriced === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((g) => (
        <Badge key={g.key} variant={g.key === "open" ? "outline" : "warning"}>
          {g.label} {l.counts[g.key]}
        </Badge>
      ))}
      {unpriced > 0 && <Badge variant="warning">无法计价 token {fmt(unpriced)}</Badge>}
    </span>
  );
}

function gapsText(l: Line): string {
  const parts = GAPS.filter((g) => l.counts[g.key] > 0).map((g) => `${g.label} ${l.counts[g.key]}`);
  const u = l.unpricedTokens;
  const unpriced = u.input + u.output + u.cacheRead + u.cacheWrite;
  if (unpriced > 0) parts.push(`无法计价 token ${fmt(unpriced)}`);
  return parts.join(";") || "—";
}

function toCsv(lines: Line[]): string {
  const head = [
    "日期",
    "提供者",
    "运行数",
    "完整",
    ...GAPS.map((g) => g.label),
    "输入token",
    "输出token",
    "缓存读token",
    "缓存写token",
    "无法计价token",
    "成本估算（元）",
    "应扣（积分）",
    "实际扣除（积分）",
  ];
  const rows = lines.map((l) => {
    const u = l.unpricedTokens;
    return [
      l.day,
      l.providerName ?? "（无锁定价目）",
      l.runs,
      l.counts.complete,
      ...GAPS.map((g) => l.counts[g.key]),
      l.tokens.input,
      l.tokens.output,
      l.tokens.cacheRead,
      l.tokens.cacheWrite,
      u.input + u.output + u.cacheRead + u.cacheWrite,
      formatYuan(l.costMicro),
      creditsAmount(l.estimatedMicro),
      creditsAmount(l.chargedMicro),
    ];
  });
  return [head, ...rows]
    .map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(","))
    .join("\n");
}

/** 管理员:对账(只读)。按提供者、日期汇总,供与上游账单核对 */
export function ReconciliationView() {
  // 日期按北京时间(与对账接口同一口径),不随浏览器所在时区变
  const [to, setTo] = useState(() => beijingDayKey(Date.now()));
  const [from, setFrom] = useState(() => beijingDayKey(Date.now() - 6 * 86_400_000));
  const [lines, setLines] = useState<Line[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  /** 成功时返回这次结果是否被截断;失败返回 false(错误在页面上显示) */
  const load = useCallback(async (): Promise<false | { truncated: boolean }> => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ from, to });
    try {
      const r = await fetchJson<{ lines: Line[]; truncated: boolean }>(
        `/api/admin/billing-reconciliation?${params}`,
      );
      setLines(r.lines);
      setTruncated(r.truncated);
      return { truncated: r.truncated };
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setLoading(false);
    }
  }, [from, to]);
  useEffect(() => {
    void load();
  }, [load]);
  /**
   * 点「刷新」:表格原地换成占位,结果到了直接出现,提示「已刷新」(被截断时说明);
   * 改起止日期按筛选处理:旧表格留着,新结果到了直接替换(motion.md)
   */
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    const r = await load();
    setRefreshing(false);
    if (r) toast.success(r.truncated ? "已刷新，结果被截断" : "已刷新");
  };

  function download() {
    if (!lines) return;
    const blob = new Blob([`\uFEFF${toCsv(lines)}`], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `对账_${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const cols = [
    "日期",
    "提供者",
    "运行数",
    "输入 tokens",
    "输出 tokens",
    "缓存读取",
    "缓存写入",
    "成本估算（元）",
    "应扣（积分）",
    "实际扣除",
    "不完整数据",
  ];
  return (
    // 原型 admin-billing 对账:一行工具条(起止日期、刷新、导出),下面一张卡片装表格,刷新时原地换成占位
    <section aria-label="对账">
      <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
        <label htmlFor="recon-from" className="text-[13px] text-muted-foreground">
          起
        </label>
        <Input
          id="recon-from"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="w-[170px]"
        />
        <label htmlFor="recon-to" className="text-[13px] text-muted-foreground">
          止
        </label>
        <Input
          id="recon-to"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="w-[170px]"
        />
        <Button variant="outline" size="sm" disabled={loading} onClick={() => void refresh()}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          刷新
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={!lines?.length}
          onClick={download}
        >
          <Download className="size-3.5" />
          导出 CSV
        </Button>
      </div>
      {truncated && (
        <Banner tone="warn" icon={<AlertTriangle />}>
          这个时间段运行太多，只汇总了最近的 50,000 次。请缩短时间段后分段导出。
        </Banner>
      )}
      <div className="overflow-hidden rounded-lg border border-line-soft bg-card shadow-card">
        {error ? (
          <div className="p-4">
            <LoadError compact what="对账" message={error} onRetryAction={() => void refresh()} />
          </div>
        ) : refreshing || !lines ? (
          <SkeletonTable rows={6} cols={8} />
        ) : lines.length === 0 ? (
          <EmptyState title="这段时间没有运行">换一个时间段再看。</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="owa-tb w-full min-w-[1080px] border-collapse"
              data-testid="reconciliation"
            >
              <caption className="sr-only">对账</caption>
              <thead>
                <tr>
                  {cols.map((t, i) => (
                    <th scope="col" key={t} className={i < 2 ? "text-left" : "text-right"}>
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={`${l.day}-${l.providerId}`} data-testid="recon-line">
                    <td className="text-muted-foreground">{l.day}</td>
                    <td>{l.providerName ?? "（无锁定价目）"}</td>
                    <td className={NUM} title={`完整 ${fmt(l.counts.complete)} 次`}>
                      {fmt(l.runs)}
                    </td>
                    <td className={NUM}>{fmt(l.tokens.input)}</td>
                    <td className={NUM}>{fmt(l.tokens.output)}</td>
                    <td className={NUM}>{fmt(l.tokens.cacheRead)}</td>
                    <td className={NUM}>{fmt(l.tokens.cacheWrite)}</td>
                    <td className={NUM}>{formatYuan(l.costMicro)}</td>
                    <td className={NUM}>{creditsAmount(l.estimatedMicro)}</td>
                    <td
                      className={cn(
                        NUM,
                        // 实际扣除少于应扣(欠款或没扣齐)标红,原型同款
                        BigInt(l.chargedMicro) < BigInt(l.estimatedMicro) && "text-destructive",
                      )}
                    >
                      {creditsAmount(l.chargedMicro)}
                    </td>
                    <td className="text-right" title={gapsText(l)}>
                      <GapTags line={l} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <ReconTotalRow lines={lines} />
            </table>
          </div>
        )}
      </div>
      <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
        成本估算按每次运行受理时锁定的价目版本、用成本单价计算，用于与上游账单核对；日期按北京时间。
        用量未知、未观察到用量、未开始、进行中只计条数，不计入估算，不代表已核实为零；
        无法完整计价与快照的运行只计入能算的部分。
      </p>
    </section>
  );
}

/** 数字列:靠右、等宽数字 */
const NUM = "text-right tabular-nums";

function ReconTotalRow({ lines }: { lines: Line[] }) {
  const t = reconTotals(lines);
  return (
    <tfoot>
      <tr className="font-semibold" data-testid="recon-total">
        <td colSpan={2}>合计</td>
        <td className={NUM}>{fmt(t.runs)}</td>
        <td className={NUM}>{fmt(t.tokens.input)}</td>
        <td className={NUM}>{fmt(t.tokens.output)}</td>
        <td className={NUM}>{fmt(t.tokens.cacheRead)}</td>
        <td className={NUM}>{fmt(t.tokens.cacheWrite)}</td>
        <td className={NUM}>{formatYuan(t.costMicro)}</td>
        <td className={NUM}>{creditsAmount(t.estimatedMicro)}</td>
        <td className={NUM}>{creditsAmount(t.chargedMicro)}</td>
        <td className={NUM}>
          {t.incomplete > 0 ? (
            `${fmt(t.incomplete)} 次`
          ) : (
            <span className="font-normal text-muted-foreground">—</span>
          )}
        </td>
      </tr>
    </tfoot>
  );
}
