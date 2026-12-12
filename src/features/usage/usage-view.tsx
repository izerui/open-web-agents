"use client";

import { AgentAvatar } from "@/components/agent-avatar";
import { LoadError } from "@/components/load-error";
import { SlideIndicator } from "@/components/motion/slide-indicator";
import { SpaceShell } from "@/components/space-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Banner, CardHead, SpacePage, StatCard, tb } from "@/features/settings/space-page";
import { shortTime } from "@/features/settings/time-format";
import { formatTime } from "@/lib/format-time";
import { creditsAmount } from "@/lib/modules/billing/domain/credits-display";
import {
  type UsageBucket,
  type UsageTotals,
  formatUsd,
} from "@/lib/modules/usage/domain/aggregate";
import type { PublicCreditEstimate } from "@/lib/modules/usage/domain/public-estimate";
import { cn } from "@/lib/utils";
import { ChevronRight, Info, RefreshCw } from "lucide-react";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
  barWidths,
  compactCount,
  dayTicks,
  fillDays,
  queueStatus,
  successRate,
} from "./usage-display";

interface RunDetail {
  runId: string;
  agentId: string;
  agentName?: string;
  status: string;
  costMicroUsd: number;
  inputTokens: number;
  outputTokens: number;
  at: number;
  estimatedCredits: PublicCreditEstimate;
  estimateSource: "run_snapshot" | "run_price_version" | "current_price";
}

interface UsageData {
  days: number;
  scope: "self" | "all";
  canViewAll: boolean;
  queue: { pending: number; running: number };
  totals: UsageTotals;
  byAgent: UsageBucket[];
  byDay: UsageBucket[];
  runs?: RunDetail[];
  creditEstimateNote?: string;
}

const WINDOWS = [1, 7, 30, 90] as const;

const RUN_STATUS: Record<
  string,
  { label: string; variant: "success" | "destructive" | "outline" }
> = {
  success: { label: "成功", variant: "success" },
  failed: { label: "失败", variant: "destructive" },
  cancelled: { label: "已取消", variant: "outline" },
};

/**
 * 用量分析。
 *
 * 【为什么 scope 由外部固定,而不是页内切换】「我的用量」和「全平台用量」
 * 是两个不同的页面(账户 / 平台管理),范围由所在位置决定。
 * 个人页直接用 AppShell(SpacePage);平台页仍在 SpaceShell 里,阶段 7 再换。
 */
export function UsageView({ scope = "self" }: { scope?: "self" | "all" }) {
  // 平台用量默认看最近 7 天(原型 admin-ops),个人用量默认 30 天(原型 account-usage)
  const [days, setDays] = useState(scope === "all" ? 7 : 30);
  const [nonce, setNonce] = useState(0);
  const windowPicker = <WindowPicker days={days} onChange={setDays} />;
  if (scope === "all") {
    // 平台用量(原型 admin-ops「平台用量」):时间窗、刷新、估算说明排成一行,不另起横幅
    const toolbar = (
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        {windowPicker}
        <Button variant="outline" size="sm" onClick={() => setNonce((n) => n + 1)}>
          <RefreshCw />
          刷新
        </Button>
        <span className="ml-auto text-xs text-muted-foreground">
          花费按模型价目估算，实际扣费以
          <Link className="mx-1 underline" href="/admin/billing">
            计费
          </Link>
          为准
        </span>
      </div>
    );
    return (
      <SpaceShell area="admin" title="全平台 token 用量">
        <UsageContent scope={scope} days={days} nonce={nonce} toolbar={toolbar} />
      </SpaceShell>
    );
  }
  const body = <UsageContent scope={scope} days={days} nonce={nonce} />;
  return (
    <SpacePage
      side="account"
      title="用量分析"
      subtitle="你名下运行的 token 用量与模型成本估算，按北京时间的日期统计。"
      actions={windowPicker}
    >
      {body}
    </SpacePage>
  );
}

function WindowPicker({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <fieldset className="owa-seg" aria-label="时间窗">
      {WINDOWS.map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={days === d}
          onClick={() => onChange(d)}
          className="max-md:h-10 max-md:px-3"
        >
          最近 {d} 天
        </button>
      ))}
      <SlideIndicator kind="thumb" memoKey="usage-window" />
    </fieldset>
  );
}

function UsageContent({
  scope,
  days,
  nonce,
  toolbar,
}: {
  scope: "self" | "all";
  days: number;
  /** 变一下就重新取(平台用量的「刷新」) */
  nonce: number;
  /** 平台用量把工具条放在内容最上面,代替估算说明横幅 */
  toolbar?: React.ReactNode;
}) {
  const [data, setData] = useState<UsageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** 快速切换时间窗口时,慢的旧响应不能覆盖新窗口的数据 */
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/usage?days=${days}&scope=${scope}`);
      const d = (await res.json()) as UsageData & { error?: string };
      if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`);
      if (seq === seqRef.current) setData(d);
    } catch (e) {
      if (seq === seqRef.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [days, scope]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: nonce 只用来触发重新取数
  useEffect(() => {
    void load();
  }, [load, nonce]);

  const t = data?.totals;
  const rate = t ? successRate(t) : null;
  const shown = data?.days ?? days;

  return (
    <div aria-busy={loading}>
      {toolbar}
      {!toolbar && (
        <Banner icon={<Info />}>
          <span data-testid="usage-billing-note">
            这里是按模型价目估算的成本（美元），用来看用量趋势；<b>实际扣费以积分页为准</b>，见
            <Link
              className="ml-1 underline underline-offset-[3px]"
              href={scope === "all" ? "/admin/billing" : "/account/billing?tab=runs"}
            >
              {scope === "all" ? "计费" : "积分与套餐，运行消耗"}
            </Link>
            。
          </span>
        </Banner>
      )}

      {error && <LoadError what="用量" message={error} onRetryAction={() => void load()} />}

      {loading && !data && (
        // 原型 .owa-boot:统计格连成读数带,每格两条灰条占位
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="owa-stat min-w-0 rounded-lg border border-line-soft bg-card px-5 py-4 shadow-card"
            >
              <Skeleton className="h-3 w-[42%]" />
              <Skeleton className="mt-3 h-2.5 w-[68%]" />
            </div>
          ))}
        </div>
      )}

      {t && data && (
        <>
          <dl
            className={cn(
              "mb-4 grid grid-cols-2 gap-3.5 max-sm:gap-2.5",
              scope === "all" ? "lg:grid-cols-5" : "lg:grid-cols-4",
            )}
          >
            <StatCard
              label="总花费（估算）"
              value={formatUsd(t.costMicroUsd)}
              hint="按模型价目估算，不含积分加价"
            />
            <StatCard
              label="运行次数"
              value={t.runs.toLocaleString()}
              hint={
                <>
                  {rate !== null && (
                    <>
                      成功率 <b className="text-success-text">{rate}%</b>
                    </>
                  )}
                  {scope !== "all" && (
                    <>
                      {rate !== null && "，"}现在排队 {data.queue.pending}、在跑{" "}
                      {data.queue.running}
                    </>
                  )}
                </>
              }
            />
            <StatCard
              label="输入 tokens"
              value={
                <span title={t.inputTokens.toLocaleString()}>{compactCount(t.inputTokens)}</span>
              }
              hint="含缓存读写，明细见下表"
            />
            <StatCard
              label="输出 tokens"
              value={
                <span title={t.outputTokens.toLocaleString()}>{compactCount(t.outputTokens)}</span>
              }
              hint={`最近 ${shown} 天`}
            />
            {scope === "all" && <QueueCard queue={data.queue} />}
          </dl>

          <div className="mb-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            {scope === "all" ? (
              <>
                <AdminByAgent buckets={data.byAgent} />
                <ByDay buckets={data.byDay} days={shown} recentTable />
              </>
            ) : (
              <>
                <ByAgent buckets={data.byAgent} />
                <ByDay buckets={data.byDay} days={shown} />
              </>
            )}
          </div>

          <RunDetailSection runs={data.runs ?? []} scope={scope} />
        </>
      )}
    </div>
  );
}

/** 平台用量:队列(实时);排队超过 10 个整张卡变黄提醒 */
function QueueCard({ queue }: { queue: { pending: number; running: number } }) {
  const st = queueStatus(queue);
  return (
    <div
      data-testid="usage-queue"
      className={cn(
        "owa-stat min-w-0 rounded-lg border px-5 py-4 max-sm:col-span-2",
        st.warn ? "border-warning-line bg-warning-surface" : "border-line-soft bg-card shadow-card",
      )}
    >
      <dt className="text-xs text-muted-foreground">队列（实时）</dt>
      <dd className="mt-0.5 mb-0.5 text-[26px] leading-[1.35] font-semibold tabular-nums">
        {queue.pending}{" "}
        <span className="font-sans text-sm font-normal text-muted-foreground">排队</span>，
        {queue.running}{" "}
        <span className="font-sans text-sm font-normal text-muted-foreground">在跑</span>
      </dd>
      <dd className={cn("mt-1 text-xs", st.warn ? "text-warning-text" : "text-muted-foreground")}>
        {st.text}
      </dd>
    </div>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="ml-auto flex gap-3.5 text-xs text-muted-foreground">
      {items.map(([label, color]) => (
        <span key={label} className="inline-flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-xxs" style={{ background: color }} />
          {label}
        </span>
      ))}
    </div>
  );
}

/* 用量图(原型 account-usage .au-day / .au-track):未失败是品牌橙和卡片底 62% 混出的浅棕,失败用错误红 */
const OK_COLOR = "color-mix(in srgb, var(--brand) 62%, var(--card))";
const BAD_COLOR = "var(--destructive)";

function ByAgent({ buckets }: { buckets: UsageBucket[] }) {
  const max = Math.max(0, ...buckets.map((b) => b.runs));
  return (
    <section
      aria-label="按智能体"
      className="min-w-0 rounded-lg border border-line-soft bg-card shadow-card px-[22px] py-5 max-md:px-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold">按智能体</h2>
        <Legend
          items={[
            ["未失败", OK_COLOR],
            ["失败", BAD_COLOR],
          ]}
        />
      </div>
      {buckets.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">窗口内没有运行记录</p>
      ) : (
        <ul>
          {buckets.map((b) => {
            const w = barWidths(b, max);
            return (
              <li
                key={b.key}
                className="mt-3 grid grid-cols-[minmax(0,128px)_minmax(0,1fr)_128px] items-center gap-2.5 text-sm max-sm:grid-cols-[minmax(0,1fr)_auto]"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <AgentAvatar id={b.key} size={20} />
                  <span className="truncate" title={b.label}>
                    {b.label}
                  </span>
                </span>
                {/* 原型 .au-track:灰底只铺到这条的长度(宽度按最多的那个智能体归一),后面不留灰槽 */}
                <span
                  className="flex h-3.5 max-sm:order-last max-sm:col-span-2"
                  title={`${b.label}：${b.runs} 次，失败 ${b.failed} 次`}
                >
                  <span
                    className="flex h-full overflow-hidden rounded-xxs bg-surface-well"
                    style={{ width: `${w.total}%` }}
                  >
                    <span className="h-full" style={{ width: `${w.ok}%`, background: OK_COLOR }} />
                    <span
                      className="h-full"
                      style={{ width: `${w.failed}%`, background: BAD_COLOR }}
                    />
                  </span>
                </span>
                <span className="text-right whitespace-nowrap tabular-nums">
                  {b.runs.toLocaleString()} 次
                  {b.failed > 0 && <span className="text-destructive">，{b.failed} 失败</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** 平台用量的「按智能体」(原型 admin-ops):表格,失败率超过 2% 的失败数标红 */
function AdminByAgent({ buckets }: { buckets: UsageBucket[] }) {
  return (
    <section
      aria-label="按智能体"
      className="min-w-0 overflow-hidden rounded-lg border border-line-soft bg-card shadow-card"
    >
      <h2 className="px-4 pt-3.5 pb-1.5 text-[15px] font-semibold">按智能体</h2>
      {buckets.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">窗口内没有运行记录</p>
      ) : (
        <table className="owa-tb w-full border-collapse">
          <thead>
            <tr>
              <th scope="col" className="text-left">
                智能体
              </th>
              <th scope="col" className="text-right">
                运行
              </th>
              <th scope="col" className="text-right">
                失败
              </th>
              <th scope="col" className="text-right">
                失败率
              </th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((b) => {
              const rate = b.runs ? (b.failed / b.runs) * 100 : 0;
              return (
                <tr key={b.key}>
                  <td className="max-w-0 truncate">{b.label}</td>
                  <td className="text-right tabular-nums">{b.runs.toLocaleString()}</td>
                  <td className={cn("text-right tabular-nums", rate > 2 && "text-destructive")}>
                    {b.failed.toLocaleString()}
                  </td>
                  <td className="text-right tabular-nums">{rate.toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function ByDay({
  buckets,
  days,
  recentTable,
}: {
  buckets: UsageBucket[];
  days: number;
  /** 平台用量:图下面再列最近 4 天的运行与失败(原型 admin-ops) */
  recentTable?: boolean;
}) {
  const series = fillDays(buckets, days, Date.now());
  const max = Math.max(1, ...series.map((d) => d.runs));
  const ticks = dayTicks(series.map((d) => d.key));
  const empty = buckets.length === 0;
  return (
    <section
      aria-label="按天"
      className="min-w-0 rounded-lg border border-line-soft bg-card shadow-card px-[22px] py-5 max-md:px-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold">按天（北京时间）</h2>
        <Legend
          items={[
            ["运行", OK_COLOR],
            ["其中失败", BAD_COLOR],
          ]}
        />
      </div>
      {empty ? (
        <p className="mt-3 text-sm text-muted-foreground">窗口内没有运行记录</p>
      ) : (
        <>
          <figure
            className={cn(
              "mt-3.5 flex h-[170px] items-end border-b border-border pb-0.5",
              series.length > 40 ? "gap-px" : "gap-1",
            )}
            aria-label={`最近 ${days} 天每天运行次数`}
          >
            {series.map((d) => (
              <div
                key={d.key}
                // biome-ignore lint/a11y/noNoninteractiveTabindex: 键盘聚焦也能看到当天的数字
                tabIndex={0}
                aria-label={`${d.key}：${d.runs} 次，失败 ${d.failed}`}
                className="group relative flex h-full min-w-0 flex-1 flex-col justify-end outline-none"
              >
                {/* 悬停或聚焦立即出现的提示(原生 title 要停一会儿才出) */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-sm bg-primary px-[9px] py-[5px] text-xs text-primary-foreground group-hover:block group-focus-visible:block"
                >
                  {d.key.slice(5)}：{d.runs} 次，失败 {d.failed}
                </span>
                <i
                  className="block rounded-t-xxs group-hover:opacity-80"
                  style={{ height: `${(d.failed / max) * 100}%`, background: BAD_COLOR }}
                />
                <i
                  className={cn(
                    "block min-h-0.5 group-hover:opacity-80",
                    d.failed === 0 && "rounded-t-xxs",
                  )}
                  style={{ height: `${((d.runs - d.failed) / max) * 100}%`, background: OK_COLOR }}
                />
              </div>
            ))}
          </figure>
          <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
            {ticks.map((k, i) => (
              <span key={k}>
                {k.slice(5)}
                {i === ticks.length - 1 && "（今天）"}
              </span>
            ))}
          </div>
          {recentTable && (
            <table className="owa-tb -mx-[22px] mt-2 -mb-5 w-[calc(100%+44px)] border-collapse max-md:-mx-4 max-md:w-[calc(100%+32px)]">
              <thead>
                <tr>
                  <th scope="col" className="text-left">
                    日期
                  </th>
                  <th scope="col" className="text-right">
                    运行
                  </th>
                  <th scope="col" className="text-right">
                    失败
                  </th>
                </tr>
              </thead>
              <tbody>
                {series
                  .slice(-4)
                  .reverse()
                  .map((d) => (
                    <tr key={d.key}>
                      <td>{d.key.slice(5)}</td>
                      <td className="text-right tabular-nums">{d.runs.toLocaleString()}</td>
                      <td className="text-right tabular-nums">{d.failed.toLocaleString()}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

function RunDetailSection({ runs, scope }: { runs: RunDetail[]; scope: "self" | "all" }) {
  // 第一行默认展开,一眼看到「展开后是什么」
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const first = runs[0];
    return new Set(first && first.estimatedCredits.models.length > 0 ? [first.runId] : []);
  });
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section
      aria-label="运行明细"
      className="rounded-lg border border-line-soft bg-card shadow-card"
    >
      <CardHead bold tight title="运行明细" meta="点一行展开每个模型的 tokens" />
      {runs.length === 0 ? (
        <p className="px-[22px] pb-5 text-sm text-muted-foreground">窗口内没有运行记录</p>
      ) : (
        <div className={tb.wrap}>
          <table className={cn("owa-tb", tb.table, "min-w-[760px]")}>
            <caption className="sr-only">运行明细</caption>
            <thead>
              <tr>
                <th scope="col" className={cn(tb.th, tb.first, "w-9")}>
                  <span className="sr-only">展开</span>
                </th>
                <th scope="col" className={tb.th}>
                  时间
                </th>
                <th scope="col" className={tb.th}>
                  智能体
                </th>
                <th scope="col" className={tb.th}>
                  状态
                </th>
                <th scope="col" className={cn(tb.th, tb.right)}>
                  模型数
                </th>
                {scope === "all" && (
                  <th scope="col" className={cn(tb.th, tb.right)}>
                    输入 / 输出
                  </th>
                )}
                <th scope="col" className={cn(tb.th, tb.right, tb.last)}>
                  估算成本
                </th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => {
                const est = r.estimatedCredits;
                const open = expanded.has(r.runId);
                const hasModels = est.models.length > 0;
                const st = RUN_STATUS[r.status] ?? { label: r.status, variant: "outline" as const };
                return (
                  <Fragment key={r.runId}>
                    <tr
                      className={cn(hasModels && tb.clickRow)}
                      onClick={() => hasModels && toggle(r.runId)}
                      onKeyDown={(e) => {
                        if (hasModels && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          toggle(r.runId);
                        }
                      }}
                      tabIndex={hasModels ? 0 : undefined}
                      aria-expanded={hasModels ? open : undefined}
                    >
                      <td className={cn(tb.td, tb.first)}>
                        {hasModels && (
                          <ChevronRight
                            className={cn(
                              "size-[15px] text-muted-foreground transition-transform duration-200",
                              open && "rotate-90",
                            )}
                          />
                        )}
                      </td>
                      <td className={cn(tb.td, tb.num)}>
                        <span title={formatTime(r.at)}>{shortTime(r.at)}</span>
                      </td>
                      <td className={tb.td}>
                        <span className="flex items-center gap-2">
                          <AgentAvatar id={r.agentId} size={22} />
                          <span className="max-w-48 truncate">{r.agentName ?? r.agentId}</span>
                        </span>
                      </td>
                      <td className={cn(tb.td, "whitespace-nowrap")}>
                        <Badge variant={st.variant}>{st.label}</Badge>
                        {!est.complete && hasModels && (
                          <Badge variant="warning" className="ml-1" title="有模型没回报用量">
                            部分
                          </Badge>
                        )}
                      </td>
                      <td className={cn(tb.td, tb.num, tb.right)}>{est.models.length}</td>
                      {scope === "all" && (
                        <td className={cn(tb.td, tb.num, tb.right)}>
                          {compactCount(r.inputTokens)} / {compactCount(r.outputTokens)}
                        </td>
                      )}
                      <td className={cn(tb.td, tb.num, tb.right, tb.last)}>
                        {formatUsd(r.costMicroUsd)}
                      </td>
                    </tr>
                    {open && (
                      <tr>
                        <td
                          colSpan={scope === "all" ? 7 : 6}
                          className="border-b border-line-soft bg-surface-row-hover p-0"
                        >
                          {/* 原型 .au-sub:子表头沿用表格表头(40px、白底),格子 8px 12px、浅底;首列缩进 58px */}
                          <table className="owa-tb w-full text-[13px]">
                            <thead>
                              <tr>
                                <th className="pl-[58px]! text-left">模型</th>
                                <th className="text-right">输入</th>
                                <th className="text-right">输出</th>
                                <th className="text-right">缓存读</th>
                                <th className="text-right">缓存写</th>
                                <th className="pr-[22px]! text-right">积分估算</th>
                              </tr>
                            </thead>
                            <tbody>
                              {est.models.map((m, i) => (
                                <tr
                                  key={`${r.runId}-${m.model ?? "unknown"}-${i}`}
                                  className="border-t border-line-soft"
                                >
                                  <td className="bg-surface-row-hover px-3! py-2! pl-[58px]! font-mono text-[12.5px]">
                                    {m.name}
                                    {m.version !== null && (
                                      <span className="ml-1 text-muted-foreground">
                                        v{m.version}
                                      </span>
                                    )}
                                  </td>
                                  {[
                                    m.inputTokens,
                                    m.outputTokens,
                                    m.cacheReadTokens,
                                    m.cacheWriteTokens,
                                  ].map((v, j) => (
                                    <td
                                      // biome-ignore lint/suspicious/noArrayIndexKey: 固定的四列
                                      key={j}
                                      className="bg-surface-row-hover px-3! py-2! text-right tabular-nums"
                                    >
                                      {v.toLocaleString()}
                                    </td>
                                  ))}
                                  <td className="bg-surface-row-hover py-2! pr-[22px]! pl-3! text-right tabular-nums">
                                    {m.unpriced || m.microCredits === null ? (
                                      <span className="text-muted-foreground">未定价</span>
                                    ) : (
                                      creditsAmount(m.microCredits)
                                    )}
                                  </td>
                                </tr>
                              ))}
                              {!est.complete && hasModels && (
                                <tr className="border-t border-line-soft">
                                  <td
                                    colSpan={6}
                                    className="bg-surface-row-hover py-2! pr-3! pl-[58px]! text-xs text-warning-text"
                                  >
                                    有模型调用没有回报用量，按已知部分统计。
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {scope === "self" && (
        <div className="flex justify-center p-3.5">
          <Link className="text-xs underline underline-offset-[3px]" href="/developer/runs">
            在运行记录里看全部运行
          </Link>
        </div>
      )}
    </section>
  );
}
