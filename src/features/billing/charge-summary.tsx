"use client";

import { LoadError } from "@/components/load-error";
import { SlideIndicator } from "@/components/motion/slide-indicator";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { CardHead, tb } from "@/features/settings/space-page";
import { errorText, fetchJson } from "@/lib/fetch-json";
import {
  CHARGE_SOURCE_LABEL,
  type ChargeSummaryRow,
  type SummaryDimension,
  type SummaryWindow,
  isChargeSource,
  totalOf,
} from "@/lib/modules/billing/domain/charge-summary";
import { creditsAmount, creditsExact } from "@/lib/modules/billing/domain/credits-display";
import { cn } from "@/lib/utils";
import { ChevronRight, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { creditsToYuan } from "./billing-display";

export const WINDOW_LABEL: Record<SummaryWindow, string> = {
  this_month: "本月",
  last_month: "上月",
  "30d": "近 30 天",
  "90d": "近 90 天",
};

const DIMENSION_LABEL: Record<SummaryDimension, string> = {
  source: "按来源",
  agent: "按智能体",
  key: "按 API Key",
  account: "按账号",
};

/** 运行明细的筛选:从汇总的某一行点进来 */
export interface ChargeDrill {
  label: string;
  params: Record<string, string>;
}

/** 一行的显示名;没有 key 的组按维度给出说明 */
function rowLabel(by: SummaryDimension, r: ChargeSummaryRow): string {
  if (by === "source") return isChargeSource(r.key) ? CHARGE_SOURCE_LABEL[r.key] : "其他";
  if (by === "agent") return r.key === null ? "已删除的智能体" : (r.name ?? r.key);
  if (by === "key") {
    if (r.key === null) return "不经 API Key（网页、智能体设计器、评测）";
    return r.name ? `${r.name}` : `已删除的 Key(${r.key.slice(0, 8)})`;
  }
  return r.name ?? r.key ?? "未知账号";
}

/** 点开某一行时传给运行明细的筛选参数 */
function drillParams(by: SummaryDimension, r: ChargeSummaryRow): Record<string, string> | null {
  if (by === "source") return { source: r.key ?? "other" };
  if (by === "agent") return { agentId: r.key ?? "none" };
  if (by === "key") return { apiKeyId: r.key ?? "none" };
  return null;
}

const amount = (micro: string) => (
  <span title={`${creditsExact(micro)} 积分`}>{creditsAmount(micro)}</span>
);

/**
 * 消耗汇总:选定时间窗口内的积分消耗按来源、智能体、API Key 归组。
 * 合计口径与月度额度一致(冻结中 + 净扣 + 欠额),"本月"的合计等于"本月已用"。
 * platform = 管理员看全平台,维度换成来源、智能体、账号
 */
export function ChargeSummary({
  accountId,
  platform = false,
  onDrill,
  onSelectAccount,
  initialRange = "this_month",
  activeDrill,
  defaultBy,
  onShowPending,
}: {
  /** 全平台:欠额统计卡上的「看待核对」 */
  onShowPending?: () => void;
  /** 当前明细正在看的那一项:汇总里对应的行高亮 */
  activeDrill?: ChargeDrill | null;
  /** 默认维度(全平台默认按账号) */
  defaultBy?: SummaryDimension;
  accountId?: string;
  platform?: boolean;
  onDrill?: (drill: ChargeDrill) => void;
  /** 点账号时把当前时间范围一起带过去,账号汇总与明细沿用它,才能核对刚才那笔 */
  onSelectAccount?: (id: string, range: SummaryWindow) => void;
  /** 打开时的时间范围(从全平台汇总点账号进来时沿用那边的) */
  initialRange?: SummaryWindow;
}) {
  const dimensions: SummaryDimension[] = platform
    ? ["account", "source", "agent"]
    : ["source", "agent", "key"];
  const [by, setBy] = useState<SummaryDimension>(defaultBy ?? "source");
  const [range, setRange] = useState<SummaryWindow>(initialRange);
  const [rows, setRows] = useState<ChargeSummaryRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    const params = new URLSearchParams({ by, window: range });
    if (platform) params.set("scope", "all");
    else if (accountId) params.set("accountId", accountId);
    try {
      const r = await fetchJson<{ rows: ChargeSummaryRow[] }>(`/api/billing/summary?${params}`);
      if (mine !== seq.current) return;
      setRows(r.rows);
      setError("");
    } catch (err) {
      if (mine === seq.current) setError(errorText(err));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [by, range, platform, accountId]);
  useEffect(() => {
    // 换筛选条件:旧结果留着,新结果到了直接替换,不先清空闪成占位(原型、motion.md「筛选、搜索、翻页」)
    void load();
  }, [load]);

  const total = rows ? totalOf(rows) : null;
  /** 自己的积分页(原型 account-billing 运行消耗):工具条、表格的样子与管理页不同 */
  const personal = !platform && !accountId;
  /** 自己页面上的数字用正文字体等宽数字(原型 .ab-num),0 显示成浅灰;管理页保持等宽字体 */
  const numCls = personal ? "" : "font-mono";
  const zeroable = (micro: string) =>
    personal && micro === "0" ? <span className="text-muted-foreground">0</span> : amount(micro);
  // 免除过欠款才多出一列「已免除」(不收钱但算用量,合计里含它);平时表格不变
  const showWaived = total !== null && total.waivedMicro !== "0";
  /** 这一行是不是明细正在看的那一项(维度取值与时间范围都对得上) */
  const isActive = (r: ChargeSummaryRow) => {
    const p = drillParams(by, r);
    if (!activeDrill || !p) return false;
    const want: Record<string, string> = { ...p, window: range };
    const got = activeDrill.params;
    return (
      Object.keys(want).length === Object.keys(got).length &&
      Object.entries(want).every(([k, v]) => got[k] === v)
    );
  };
  const clickable = (r: ChargeSummaryRow) =>
    by === "account" ? Boolean(r.key && onSelectAccount) : Boolean(onDrill);
  const open = (r: ChargeSummaryRow) => {
    if (by === "account") {
      if (r.key) onSelectAccount?.(r.key, range);
      return;
    }
    const params = drillParams(by, r);
    if (params)
      onDrill?.({
        label: `${WINDOW_LABEL[range]}的${rowLabel(by, r)}`,
        params: { ...params, window: range },
      });
  };

  const stats = platform && total && (
    <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="platform-billing-stats">
      <SummaryStat label="实际扣除（积分）" hint={`约 ¥ ${creditsToYuan(total.chargedMicro)}`}>
        {amount(total.chargedMicro)}
      </SummaryStat>
      <SummaryStat label="运行次数" hint={WINDOW_LABEL[range]}>
        {total.runs.toLocaleString("zh-CN")}
      </SummaryStat>
      <SummaryStat
        label="欠额（积分）"
        tone={total.owedMicro !== "0" ? "bad" : undefined}
        hint={
          onShowPending ? (
            <button
              type="button"
              className="min-h-8 underline underline-offset-2"
              onClick={onShowPending}
            >
              看待核对
            </button>
          ) : undefined
        }
      >
        {amount(total.owedMicro)}
      </SummaryStat>
      <SummaryStat label="冻结中（积分）" hint="运行结束后按实际用量结算">
        {amount(total.reservedMicro)}
      </SummaryStat>
    </dl>
  );

  // 原型 account-billing 运行消耗:「维度」+ 分段 + 时间下拉,右边是合计口径说明
  const personalToolbar = (
    <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
      <span className="text-muted-foreground">维度</span>
      <fieldset className="owa-seg" aria-label="汇总维度">
        {dimensions.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={by === d}
            className="max-md:h-10"
            onClick={() => setBy(d)}
          >
            {DIMENSION_LABEL[d].replace("按", "").trim()}
          </button>
        ))}
        <SlideIndicator kind="thumb" memoKey="charge-dimension" />
      </fieldset>
      <NativeSelect
        className="ml-2 w-auto min-w-[140px]"
        aria-label="时间范围"
        value={range}
        onChange={(e) => setRange(e.target.value as SummaryWindow)}
      >
        {(Object.keys(WINDOW_LABEL) as SummaryWindow[]).map((w) => (
          <option key={w} value={w}>
            {WINDOW_LABEL[w]}
          </option>
        ))}
      </NativeSelect>
      <span className="ml-auto text-xs text-muted-foreground">
        {showWaived
          ? "合计 = 实际扣除 + 欠额 + 已免除 + 冻结中"
          : "合计 = 实际扣除 + 欠额 + 冻结中"}
      </span>
    </div>
  );

  // 原型 admin-billing 概览:时间段分段 +「维度」分段 + 刷新排在最上面一行,下面是读数带,再下面是表格
  const toolbar = personal ? (
    personalToolbar
  ) : (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <fieldset className="owa-seg" aria-label="时间范围">
        {(Object.keys(WINDOW_LABEL) as SummaryWindow[]).map((w) => (
          <button
            key={w}
            type="button"
            aria-pressed={range === w}
            className="max-md:h-10"
            onClick={() => setRange(w)}
          >
            {WINDOW_LABEL[w]}
          </button>
        ))}
        <SlideIndicator kind="thumb" memoKey="charge-range" />
      </fieldset>
      <span className="text-[13px] text-muted-foreground">维度</span>
      <fieldset className="owa-seg" aria-label="汇总维度">
        {dimensions.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={by === d}
            className="max-md:h-10"
            onClick={() => setBy(d)}
          >
            {DIMENSION_LABEL[d]}
          </button>
        ))}
        <SlideIndicator kind="thumb" memoKey="charge-dimension" />
      </fieldset>
      <Button
        variant="ghost"
        size="icon-sm"
        className="ml-auto w-[30px]"
        title="刷新消耗汇总"
        aria-label="刷新消耗汇总"
        disabled={loading}
        onClick={() => void load()}
      >
        <RefreshCw className={cn("size-4", loading && "animate-spin")} />
      </Button>
    </div>
  );

  return (
    <>
      {toolbar}
      {stats}
      <section
        className={cn(
          "overflow-hidden rounded-lg border border-line-soft bg-card shadow-card",
          personal ? "mb-4" : "mb-2.5",
        )}
        aria-label={platform ? "全平台消耗汇总" : "消耗汇总"}
      >
        {error && (
          <div className="px-[22px] pb-4">
            <LoadError compact what="消耗汇总" message={error} onRetryAction={() => void load()} />
          </div>
        )}
        {!rows || rows.length === 0 ? (
          error ? null : (
            <p className="px-[22px] pb-5 text-sm text-muted-foreground">
              {loading || !rows ? "载入中…" : "这段时间没有运行"}
            </p>
          )
        ) : (
          <div className={tb.wrap}>
            <table className={cn("owa-tb", tb.table, "min-w-[640px]")} data-testid="charge-summary">
              <caption className="sr-only">消耗汇总</caption>
              <thead>
                <tr>
                  {[
                    DIMENSION_LABEL[by].replace("按", "").trim(),
                    "次数",
                    "实际扣除",
                    "欠额",
                    ...(showWaived ? ["已免除"] : []),
                    "冻结中",
                    "合计",
                  ].map((t, i, all) => (
                    <th
                      scope="col"
                      key={t}
                      className={cn(
                        tb.th,
                        i === 0 ? tb.first : tb.right,
                        i === all.length - 1 && tb.last,
                      )}
                    >
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.key ?? "none"}
                    data-testid="charge-summary-row"
                    aria-selected={isActive(r) || undefined}
                    className={cn(clickable(r) && "cursor-pointer", isActive(r) && tb.selRow)}
                    onClick={clickable(r) ? () => open(r) : undefined}
                    onKeyDown={clickable(r) ? (e) => e.key === "Enter" && open(r) : undefined}
                  >
                    <td className={cn(tb.td, tb.first, "min-w-32 max-w-xs break-words")}>
                      {clickable(r) ? (
                        <button
                          type="button"
                          // 表格里的链接(原型 .lk):深橙 500,平时不画下划线,悬停才有
                          className={cn(
                            "inline-flex min-h-8 items-center text-left",
                            personal
                              ? "gap-1.5 text-foreground"
                              : "gap-1.5 font-medium text-primary underline-offset-[3px] hover:text-primary-hover hover:underline",
                          )}
                          title="查看这部分的运行明细"
                          onClick={(e) => {
                            e.stopPropagation();
                            open(r);
                          }}
                        >
                          {rowLabel(by, r)}
                          <ChevronRight className="size-3.5 text-muted-foreground" />
                        </button>
                      ) : (
                        rowLabel(by, r)
                      )}
                    </td>
                    <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                      {r.runs.toLocaleString("zh-CN")}
                    </td>
                    <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                      {amount(r.chargedMicro)}
                    </td>
                    <td
                      className={cn(
                        tb.td,
                        tb.num,
                        tb.right,
                        numCls,
                        r.owedMicro !== "0" && "text-destructive",
                      )}
                    >
                      {zeroable(r.owedMicro)}
                    </td>
                    {showWaived && (
                      <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                        {zeroable(r.waivedMicro)}
                      </td>
                    )}
                    <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                      {zeroable(r.reservedMicro)}
                    </td>
                    <td
                      className={cn(
                        tb.td,
                        tb.num,
                        tb.right,
                        tb.last,
                        personal ? "" : "font-mono font-semibold",
                      )}
                    >
                      {amount(r.usedMicro)}
                    </td>
                  </tr>
                ))}
              </tbody>
              {total && (
                <tfoot>
                  <tr
                    className="font-semibold [&>td]:bg-surface-row-hover"
                    data-testid="charge-summary-total"
                  >
                    <td className={cn(tb.td, tb.first)}>合计（{WINDOW_LABEL[range]}）</td>
                    <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                      {total.runs.toLocaleString("zh-CN")}
                    </td>
                    <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                      {amount(total.chargedMicro)}
                    </td>
                    <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                      {amount(total.owedMicro)}
                    </td>
                    {showWaived && (
                      <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                        {amount(total.waivedMicro)}
                      </td>
                    )}
                    <td className={cn(tb.td, tb.num, tb.right, numCls)}>
                      {amount(total.reservedMicro)}
                    </td>
                    <td className={cn(tb.td, tb.num, tb.right, tb.last, numCls)}>
                      {amount(total.usedMicro)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </section>
      {/* 原型 admin-billing:表格下一行 12px 灰字说明(概览按账号时说点一行去哪;账号汇总说合计口径) */}
      <p className={cn("mb-4 text-xs text-muted-foreground", personal && "hidden")}>
        {platform
          ? by === "account"
            ? `点一个账号，跳到「账户」查看它在「${WINDOW_LABEL[range]}」的消耗和流水。`
            : showWaived
              ? "合计 = 实际扣除 + 欠额 + 已免除 + 冻结中。"
              : "合计 = 实际扣除 + 欠额 + 冻结中。"
          : showWaived
            ? "合计 = 实际扣除 + 欠额 + 已免除 + 冻结中。"
            : "合计 = 实际扣除 + 欠额 + 冻结中。"}
      </p>
    </>
  );
}

function SummaryStat({
  label,
  hint,
  tone,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  tone?: "bad";
  children: React.ReactNode;
}) {
  return (
    // 统计格(原型 .stat):挨着放连成读数带
    <div className="owa-stat min-w-0 rounded-lg border border-line-soft bg-card px-5 py-4 shadow-card">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          // 只在平台计费里出现(原型 admin-billing .ab-stats .stat .n 24px)
          "mt-0.5 break-all text-2xl leading-[1.35] font-semibold tabular-nums",
          tone === "bad" && "text-destructive",
        )}
      >
        {children}
      </dd>
      {hint && <dd className="mt-0.5 text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}
