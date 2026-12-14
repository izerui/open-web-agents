"use client";

import { SlideIndicator } from "@/components/motion/slide-indicator";
import { SpaceShell } from "@/components/space-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { accountRecordLinks, filterParam } from "@/features/admin/account-links";
import { AccountPicker } from "@/features/admin/account-picker";
import { creditsText } from "@/features/models/model-shared";
import { Banner, EmptyState } from "@/features/settings/space-page";
import { errorText, fetchJson } from "@/lib/fetch-json";
import type { SummaryWindow } from "@/lib/modules/billing/domain/charge-summary";
import {
  creditsAmount,
  creditsBalance,
  creditsExact,
} from "@/lib/modules/billing/domain/credits-display";
import type { LedgerEntry, WalletBalance } from "@/lib/modules/billing/ports";
import { parseCredits } from "@/lib/modules/capabilities/domain/catalog";
import { useRefresh } from "@/lib/use-refresh";
import { cn } from "@/lib/utils";
import { AlertTriangle, ArrowDownToLine, RefreshCw, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AccountAdjust } from "./account-adjust";
import { BatchCreditDialog } from "./batch-credit-form";
import { monthShare } from "./billing-display";
import { type ChargeDrill, ChargeSummary, WINDOW_LABEL } from "./charge-summary";
import { type LedgerRefs, mergeRefs } from "./ledger-note";
import { LedgerOverviewPanel } from "./ledger-overview";
import { LedgerTable } from "./ledger-table";
import { PendingCharges } from "./pending-charges";
import { ReconciliationView } from "./reconciliation-view";
import { RunChargeList } from "./run-charge-list";

type Statement = {
  balance: WalletBalance;
  items: LedgerEntry[];
  /** 本页流水用到的运行与订单名字(流水「说明」用) */
  refs?: LedgerRefs;
  nextCursor?: string;
  /** 还欠着的(微积分) */
  owedMicroCredits?: string;
  /** 这份账单的账号 */
  account?: { id: string; email: string; disabled: boolean };
  month?: {
    since: number;
    usedMicroCredits: string;
    limitMicroCredits: string | null;
    limitPending?: boolean;
  };
};
type Account = { id: string; email: string; disabled?: boolean };
type AccountView = "overview" | "runs" | "ledger";
export type AdminView = "overview" | "accounts" | "reconciliation";

export function BillingView({
  admin = false,
  initialAdminView = "overview",
}: {
  admin?: boolean;
  /** 平台管理 /admin/billing?tab= 指定的初始分区(仅 admin) */
  initialAdminView?: AdminView;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [adminView, setAdminView] = useState<AdminView>(initialAdminView);
  const [visitedAdmin, setVisitedAdmin] = useState<AdminView[]>([initialAdminView]);
  const [accountView, setAccountView] = useState<AccountView>("overview");
  const [visitedAccount, setVisitedAccount] = useState<AccountView[]>(["overview"]);
  const [batchOpen, setBatchOpen] = useState(false);
  /** 扣回、免除欠款后加一,概览里的积分账目据此重读 */
  const [ledgerVersion, setLedgerVersion] = useState(0);
  /** 在选择器里选中的账号(带邮箱);从汇总点进来的只有 id,邮箱等账单接口带回 */
  const [picked, setPicked] = useState<Account | null>(null);
  // 选中的账号记在地址 ?account= 里:刷新、分享都还在这个账号
  const [accountId, setAccountId] = useState(() =>
    admin ? filterParam(searchParams, "account") : "",
  );
  /** 发放表单没过校验的那一栏 */
  const [creditErr, setCreditErr] = useState<{ field: "credits" | "reason"; text: string } | null>(
    null,
  );
  const [statement, setStatement] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [credits, setCredits] = useState("");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [receipt, setReceipt] = useState("");
  const requestSeq = useRef(0);
  const pending = useRef(false);
  const creditAttempt = useRef<{ payload: string; key: string } | null>(null);
  /** 从消耗汇总点进来的运行明细筛选;换账号时清掉 */
  const [drill, setDrill] = useState<ChargeDrill | null>(null);
  /** 账号汇总的初始时间范围:从全平台汇总点账号进来时沿用那边的,其余默认本月 */
  const [accountRange, setAccountRange] = useState<SummaryWindow>("this_month");

  /** 把分区与账号写进地址(不新增历史记录) */
  const syncUrl = useCallback(
    (view: AdminView, account: string) => {
      if (!admin) return;
      const q = new URLSearchParams(searchParams.toString());
      if (view === "overview") q.delete("tab");
      else q.set("tab", view);
      if (account) q.set("account", account);
      else q.delete("account");
      router.replace(`${pathname}${q.size ? `?${q}` : ""}`, { scroll: false });
    },
    [admin, pathname, router, searchParams],
  );

  function openAdminView(view: AdminView, account = accountId) {
    setAdminView(view);
    syncUrl(view, account);
    setVisitedAdmin((previous) => (previous.includes(view) ? previous : [...previous, view]));
  }

  function openAccountView(view: AccountView) {
    setAccountView(view);
    setVisitedAccount((previous) => (previous.includes(view) ? previous : [...previous, view]));
  }

  // 没指定账号时默认选最近注册的一个启用中账号,打开「账户」就有内容(只取一小批,不拉全量列表)
  useEffect(() => {
    if (!admin || accountId) return;
    let alive = true;
    fetchJson<{ accounts: Account[] }>("/api/admin/accounts/lookup").then(
      (r) => {
        const first = r.accounts.find((a) => !a.disabled) ?? r.accounts[0];
        if (!alive || !first) return;
        setPicked(first);
        setAccountId((current) => current || first.id);
      },
      (err) => alive && setError(errorText(err)),
    );
    return () => {
      alive = false;
    };
  }, [admin, accountId]);

  const load = useCallback(
    async (cursor?: string): Promise<boolean> => {
      if (admin && !accountId) return false;
      const seq = ++requestSeq.current;
      setLoading(true);
      setError("");
      const params = new URLSearchParams({ limit: "50" });
      if (admin) params.set("accountId", accountId);
      if (cursor) params.set("cursor", cursor);
      try {
        const result = await fetchJson<Statement>(`/api/billing?${params}`);
        if (seq !== requestSeq.current) return false;
        setStatement((previous) => ({
          ...result,
          month: result.month ?? previous?.month,
          items:
            cursor && previous?.balance.accountId === result.balance.accountId
              ? [...previous.items, ...result.items]
              : result.items,
          refs:
            cursor && previous?.balance.accountId === result.balance.accountId
              ? mergeRefs(previous.refs, result.refs)
              : result.refs,
        }));
        return true;
      } catch (err) {
        if (seq === requestSeq.current) setError(errorText(err));
        return false;
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [admin, accountId],
  );
  useEffect(() => {
    setStatement(null);
    void load();
    return () => {
      requestSeq.current++;
    };
  }, [load]);
  /** 刷新(原型 admin-billing ab-acct-refresh):账户明细原地变灰,结果到了直接出现,提示「已刷新」 */
  const { refreshing, refresh } = useRefresh(() => load());

  function reviewCredit() {
    setError("");
    setCreditErr(null);
    if (!accountId) return setError("请选择账号");
    try {
      if (BigInt(parseCredits(credits.trim())) <= 0n) throw new Error();
    } catch {
      return setCreditErr({ field: "credits", text: "填大于零的积分数" });
    }
    if (!reason.trim()) return setCreditErr({ field: "reason", text: "请填写说明，会记入流水" });
    setConfirm(true);
  }

  async function credit() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const payload = JSON.stringify({ accountId, credits: credits.trim(), reason: reason.trim() });
    if (creditAttempt.current?.payload !== payload) {
      creditAttempt.current = { payload, key: crypto.randomUUID() };
    }
    try {
      const result = await fetchJson<{
        balance: WalletBalance;
        entry: LedgerEntry;
        replayed: boolean;
      }>("/api/billing/credits", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": creditAttempt.current.key,
        },
        body: payload,
      });
      setReceipt(
        `${result.replayed ? "已确认原入账" : "入账成功"}：${creditsText(result.entry.amountMicroCredits)} 积分 · 流水 ${result.entry.id}`,
      );
      setCredits("");
      setReason("");
      setConfirm(false);
      creditAttempt.current = null;
      toast.success(result.replayed ? "原请求已处理，未重复入账" : "积分已入账");
      setStatement((previous) => ({
        ...previous,
        balance: result.balance,
        items: previous?.items ?? [],
      }));
      await load();
    } catch (err) {
      setError(`${errorText(err)}。相同内容重试会沿用原请求编号。`);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  /**
   * 切到某个账号查看,带上账号汇总的时间范围与运行明细的筛选。
   * 只有换了账号才清空并重新加载余额流水 —— 加载只跟着 accountId 走,
   * 同一个账号再点一次(比如在全平台汇总换了时间范围再点它)若也清空,就没有加载来承接,整块消失
   */
  function selectAccount(
    id: string,
    range: SummaryWindow = "this_month",
    next: ChargeDrill | null = null,
  ) {
    if (id !== accountId) {
      requestSeq.current++;
      setStatement(null);
      setAccountId(id);
      setVisitedAccount([]);
      setCreditErr(null);
    }
    setAccountRange(range);
    setDrill(next);
    openAdminView("accounts", id);
    openAccountView(next ? "runs" : "overview");
    setReceipt("");
    creditAttempt.current = null;
  }

  // 账号是谁:选择器里选的,或账单接口带回的(从汇总、链接 ?account= 进来时只有 id)
  const fromStatement =
    statement?.account && statement.account.id === accountId ? statement.account : undefined;
  const selected = picked?.id === accountId ? picked : fromStatement;
  return (
    <SpaceShell area={admin ? "admin" : "personal"} title={admin ? "计费" : "用量与费用"}>
      {admin && (
        <nav aria-label="计费管理分区" className="owa-tabs mb-3">
          {(
            [
              ["overview", "概览"],
              ["accounts", "账户"],
              ["reconciliation", "对账"],
            ] as const
          ).map(([view, label]) => (
            <button
              key={view}
              type="button"
              aria-current={adminView === view ? "page" : undefined}
              aria-controls={`billing-${view}`}
              onClick={() => openAdminView(view)}
            >
              {label}
            </button>
          ))}
          <SlideIndicator kind="ink" memoKey="billing-admin" />
        </nav>
      )}
      {error && !confirm && (
        <p aria-live="assertive" className="mb-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {receipt && (
        <output className="mb-4 block break-words text-sm text-success">{receipt}</output>
      )}
      {admin && (
        <div id="billing-overview" hidden={adminView !== "overview"}>
          <ChargeSummary
            platform
            defaultBy="account"
            onShowPending={() => openAdminView("reconciliation")}
            onSelectAccount={(id, range) =>
              // 明细也只看这段时间,和刚才那笔汇总对得上
              selectAccount(id, range, {
                label: `${WINDOW_LABEL[range]} · 该账号全部运行`,
                params: { window: range },
              })
            }
          />
          {/* 积分账目(原型没有,产品功能保留):放在汇总后面 */}
          <LedgerOverviewPanel version={ledgerVersion} />
        </div>
      )}
      {admin && (
        <div id="billing-reconciliation" hidden={adminView !== "reconciliation"}>
          {visitedAdmin.includes("reconciliation") && (
            <>
              <ReconciliationView />
              <PendingCharges onSelectAccount={(id) => selectAccount(id)} />
            </>
          )}
        </div>
      )}
      <div id="billing-accounts" hidden={admin && adminView !== "accounts"}>
        {admin && (
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <label className="text-[13px] text-muted-foreground" htmlFor="billing-account">
              账号
            </label>
            <AccountPicker
              id="billing-account"
              className="w-[320px] max-w-full"
              value={accountId}
              label={selected?.email}
              disabled={busy}
              onChange={(account) => {
                if (!account) return;
                setPicked(account);
                selectAccount(account.id);
              }}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refresh()}
              disabled={busy || refreshing}
            >
              <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
              刷新
            </Button>
            <Button size="sm" className="ml-auto" onClick={() => setBatchOpen(true)}>
              <Users className="size-4" />
              批量发放积分
            </Button>
          </div>
        )}
        {admin && (
          <BatchCreditDialog open={batchOpen} onOpenChange={setBatchOpen} onDone={() => load()} />
        )}
        {admin && selected?.disabled && (
          <Banner tone="warn" icon={<AlertTriangle />}>
            这个账号已停用。发放的积分会留在账户里，恢复账号后才能使用。
          </Banner>
        )}
        {admin && accountId && (
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <section
              aria-label="账号信息"
              className="min-w-0 rounded-lg border border-border bg-card px-5 py-[18px]"
            >
              <h2 className="break-all text-base font-bold">{selected?.email ?? accountId}</h2>
              <p className="mt-1 mb-3 text-xs text-muted-foreground">
                {selected?.disabled ? "已停用" : "启用中"}，
                <Link className="underline underline-offset-2" href="/admin/accounts">
                  在账号页修改上限或状态
                </Link>
              </p>
              <dl className="grid grid-cols-3 gap-4">
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">可用</dt>
                  <dd
                    data-testid="balance-available"
                    className="break-all font-display text-2xl font-semibold"
                    title={
                      statement
                        ? `${creditsExact(statement.balance.availableMicroCredits)} 积分`
                        : undefined
                    }
                  >
                    {statement ? creditsBalance(statement.balance.availableMicroCredits) : "—"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">冻结中</dt>
                  <dd
                    data-testid="balance-reserved"
                    className="break-all font-display text-2xl font-semibold"
                    title={
                      statement
                        ? `${creditsExact(statement.balance.reservedMicroCredits)} 积分`
                        : undefined
                    }
                  >
                    {statement ? creditsAmount(statement.balance.reservedMicroCredits) : "—"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">欠款</dt>
                  <dd
                    data-testid="balance-owed"
                    className={cn(
                      "break-all font-display text-2xl font-semibold",
                      BigInt(statement?.owedMicroCredits ?? "0") > 0n && "text-warning-text",
                    )}
                  >
                    {statement ? creditsAmount(statement.owedMicroCredits ?? "0") : "—"}
                  </dd>
                </div>
              </dl>
              <AccountAdjust
                key={accountId}
                accountId={accountId}
                email={selected?.email ?? accountId}
                availableMicro={statement?.balance.availableMicroCredits}
                owedMicro={statement?.owedMicroCredits ?? "0"}
                onDone={() => {
                  void load();
                  setLedgerVersion((v) => v + 1);
                }}
              />
            </section>
            <section
              aria-label="人工发放积分"
              className="min-w-0 rounded-lg border border-border bg-card px-5 py-[18px]"
            >
              <h2 className="text-base font-bold">人工发放积分</h2>
              <p className="mt-1 mb-3 text-xs text-muted-foreground">
                给这个账号直接加积分，记入流水「人工入账」。
              </p>
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  reviewCredit();
                }}
              >
                <fieldset
                  disabled={busy}
                  className="grid items-start gap-2.5 sm:grid-cols-[9rem_minmax(0,1fr)_auto]"
                >
                  <div className="grid gap-1">
                    <Input
                      id="credit-amount"
                      aria-label="积分数量"
                      placeholder="积分数量"
                      inputMode="decimal"
                      aria-invalid={creditErr?.field === "credits" || undefined}
                      value={credits}
                      onChange={(event) => {
                        setCredits(event.target.value);
                        setCreditErr(null);
                      }}
                    />
                    {creditErr?.field === "credits" && (
                      <span className="text-xs text-destructive">{creditErr.text}</span>
                    )}
                  </div>
                  <div className="grid gap-1">
                    <Input
                      id="credit-reason"
                      aria-label="入账说明"
                      placeholder="说明，例如 部门预算 11 月"
                      maxLength={500}
                      aria-invalid={creditErr?.field === "reason" || undefined}
                      value={reason}
                      onChange={(event) => {
                        setReason(event.target.value);
                        setCreditErr(null);
                      }}
                    />
                    {creditErr?.field === "reason" && (
                      <span className="text-xs text-destructive">{creditErr.text}</span>
                    )}
                  </div>
                  <Button type="submit" disabled={busy}>
                    <ArrowDownToLine className="size-4" />
                    发放
                  </Button>
                </fieldset>
              </form>
            </section>
          </div>
        )}
        <Tabs
          value={accountView}
          onValueChange={(view) => openAccountView(view as AccountView)}
          data-refreshing={refreshing || undefined}
        >
          {/* 原型 admin-billing .ab-sub:胶囊页签,上 4px、下 12px(Tabs 自带 8px 间距 + 4px) */}
          <TabsList variant="pill" aria-label="账户明细" className="mt-1 mb-1 max-w-full">
            <TabsTrigger value="overview">概览</TabsTrigger>
            <TabsTrigger value="runs">运行消耗</TabsTrigger>
            <TabsTrigger value="ledger">流水</TabsTrigger>
          </TabsList>
          {/* 首次访问才挂载；保留已访问面板的游标、筛选、错误和重试状态。 */}
          <TabsContent value="overview" forceMount className="data-[state=inactive]:hidden">
            {statement ? (
              <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatBox
                  label="可用"
                  title={`${creditsExact(statement.balance.availableMicroCredits)} 积分`}
                >
                  {creditsBalance(statement.balance.availableMicroCredits)}
                </StatBox>
                <StatBox
                  label="冻结中"
                  title={`${creditsExact(statement.balance.reservedMicroCredits)} 积分`}
                >
                  {creditsAmount(statement.balance.reservedMicroCredits)}
                </StatBox>
                <StatBox label="本月已用">
                  {statement.month ? creditsAmount(statement.month.usedMicroCredits) : "—"}
                </StatBox>
                <StatBox
                  label="月度上限"
                  bar={
                    statement.month?.limitPending || statement.month?.limitMicroCredits === "0"
                      ? null
                      : monthShare(statement.month)
                  }
                >
                  {statement.month?.limitPending ? (
                    <span className="text-warning-text">待按积分重设</span>
                  ) : statement.month?.limitMicroCredits == null ? (
                    "不限"
                  ) : statement.month.limitMicroCredits === "0" ? (
                    "禁止消费"
                  ) : (
                    creditsAmount(statement.month.limitMicroCredits)
                  )}
                </StatBox>
              </dl>
            ) : loading ? (
              <p className="py-5 text-sm text-muted-foreground">载入中…</p>
            ) : admin && !accountId ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                <Wallet className="mx-auto mb-3 size-8" />
                选择账号查看余额与流水
              </div>
            ) : null}
            {statement?.month?.limitPending && (
              // 原型 admin-billing acctOv:提示条右边直接给「去重设」
              <Banner tone="warn" icon={<AlertTriangle />}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  旧上限还没按积分重设，设置前这个账号不能发起运行。
                  {admin && (
                    <Link
                      className="ml-auto font-medium text-primary underline-offset-[3px] hover:underline"
                      href="/admin/accounts"
                    >
                      去重设
                    </Link>
                  )}
                </div>
              </Banner>
            )}
            {statement && visitedAccount.includes("overview") && (
              <ChargeSummary
                key={admin ? `${accountId}:${accountRange}` : "self"}
                accountId={admin ? accountId : undefined}
                initialRange={accountRange}
                activeDrill={drill}
                onDrill={(next) => {
                  setDrill(next);
                  openAccountView("runs");
                }}
              />
            )}
          </TabsContent>
          <TabsContent value="runs" forceMount className="data-[state=inactive]:hidden">
            {statement && visitedAccount.includes("runs") && (
              <>
                <RunChargeList
                  accountId={admin ? accountId : undefined}
                  drill={drill}
                  onClearDrill={() => setDrill(null)}
                />
                {admin && (
                  // 原型 admin-billing acctRuns:表格下一行说明
                  <p className="mt-2.5 text-xs text-muted-foreground">
                    会话是私有的，这里只显示计费信息，不显示对话内容。完整运行记录见{" "}
                    <Link
                      className="font-medium text-primary underline-offset-[3px] hover:underline"
                      href={accountRecordLinks(accountId).runs}
                    >
                      平台运行
                    </Link>
                    。
                  </p>
                )}
              </>
            )}
            {!statement && (
              <p className="py-5 text-sm text-muted-foreground">
                {loading
                  ? "载入中…"
                  : admin && !accountId
                    ? "选择账号查看运行消耗"
                    : error
                      ? "暂时无法载入账户"
                      : "还没有账户数据"}
              </p>
            )}
          </TabsContent>
          <TabsContent value="ledger">
            {statement && (
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-bold">账户流水</h2>
                  {/* 原型 admin-billing .ibtn.ab-ico:30×32,取数时图标转圈 */}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="w-[30px]"
                    title="刷新流水"
                    aria-label="刷新流水"
                    disabled={loading || busy}
                    onClick={() => void load()}
                  >
                    <RefreshCw className={cn("size-4", loading && "animate-spin")} />
                  </Button>
                </div>
                {/* 原型 admin-billing acctLed:一张卡片装表格,下面居中「加载更早的」/「没有更早的流水了」 */}
                <div className="overflow-hidden rounded-lg border border-line-soft bg-card shadow-card">
                  {statement.items.length === 0 ? (
                    <EmptyState title="还没有积分流水" />
                  ) : (
                    <LedgerTable items={statement.items} refs={statement.refs} />
                  )}
                </div>
                {statement.items.length > 0 && (
                  <div className="mt-3 flex justify-center">
                    {statement.nextCursor ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={loading}
                        onClick={() => void load(statement.nextCursor)}
                      >
                        加载更早的
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">没有更早的流水了</span>
                    )}
                  </div>
                )}
              </section>
            )}
            {!statement && (
              <p className="py-5 text-sm text-muted-foreground">
                {loading
                  ? "载入中…"
                  : admin && !accountId
                    ? "选择账号查看账户流水"
                    : error
                      ? "暂时无法载入账户"
                      : "还没有账户数据"}
              </p>
            )}
          </TabsContent>
        </Tabs>
      </div>
      <Dialog
        open={confirm}
        onOpenChange={(open) => {
          if (!busy) setConfirm(open);
        }}
      >
        <DialogContent className="flex max-h-[85dvh] flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>确认人工入账</DialogTitle>
            <DialogDescription>
              这次操作直接发放平台积分，不代表支付渠道已经收款。
            </DialogDescription>
          </DialogHeader>
          <dl className="min-h-0 space-y-3 overflow-y-auto text-sm">
            <div>
              <dt className="text-muted-foreground">账号</dt>
              <dd className="break-all">{selected?.email ?? accountId}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">积分</dt>
              <dd className="font-mono text-lg">{credits}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">说明</dt>
              <dd className="break-words">{reason}</dd>
            </div>
          </dl>
          {error && (
            <p aria-live="assertive" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="shrink-0">
            <Button variant="outline" disabled={busy} onClick={() => setConfirm(false)}>
              取消
            </Button>
            <Button disabled={busy} onClick={() => void credit()}>
              {busy ? "处理中…" : "确认发放"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SpaceShell>
  );
}

function StatBox({
  label,
  title,
  bar,
  children,
}: {
  label: string;
  title?: string;
  /** 月度上限的已用比例(0–100):数字下面一条 6px 进度条(原型 acctOv .prog);null 不画 */
  bar?: number | null;
  children: React.ReactNode;
}) {
  return (
    <div className="owa-stat min-w-0 rounded-lg border border-line-soft bg-card px-5 py-4 shadow-card">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      {/* 原型 admin-billing .ab-stats .stat .n:24px(一排四张,比个人页小一号) */}
      <dd
        className="mt-0.5 break-all text-2xl leading-[1.35] font-semibold tabular-nums"
        title={title}
      >
        {children}
      </dd>
      {bar != null && (
        <dd className="mt-2 h-1.5 overflow-hidden rounded-xs bg-surface-muted">
          <span className="block h-full bg-brand" style={{ width: `${bar}%` }} />
        </dd>
      )}
    </div>
  );
}
