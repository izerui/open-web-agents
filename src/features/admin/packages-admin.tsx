"use client";

import { LoadError } from "@/components/load-error";
import { refreshAdminPending } from "@/components/shell/use-admin-pending";
import { Badge } from "@/components/ui/badge";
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
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { sortByCredits } from "@/features/billing/billing-display";
import { formatPrice, parsePrice } from "@/features/billing/money";
import { OrderNo } from "@/features/billing/order-no";
import { shortOrderId } from "@/features/billing/order-number";
import { creditsText } from "@/features/models/model-shared";
import { SkeletonTable } from "@/features/settings/space-page";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatTime } from "@/lib/format-time";
import { creditsAmount } from "@/lib/modules/billing/domain/credits-display";
import type { CreditOrder, CreditPackage, OrderTotals } from "@/lib/modules/billing/package-ports";
import { formatCredits, parseCredits } from "@/lib/modules/capabilities/domain/catalog";
import { useRefresh } from "@/lib/use-refresh";
import { cn } from "@/lib/utils";
import { AlertTriangle, Check, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AdminPage,
  AdminTabs,
  EmptyState,
  Segmented,
  Stat,
  TD,
  TH,
  TableCard,
  useTabParam,
} from "./admin-ui";
import { PaymentInstructionsEditor } from "./payment-instructions-editor";
import { ProtoEdit, ProtoRefresh } from "./proto-icons";

type Order = CreditOrder & { accountEmail?: string };
type OrderPage = { items: Order[]; nextCursor?: string; stats: OrderTotals };
type Draft = {
  id: string;
  name: string;
  description: string;
  credits: string;
  price: string;
  currency: "CNY" | "USD";
  enabled: boolean;
  recommended: boolean;
  version: number | null;
};
const STATUS: Record<Order["status"], string> = {
  pending: "待人工处理",
  credited: "积分已发放",
  cancelled: "已取消",
  expired: "已过期",
};
const STATUS_VARIANT = {
  pending: "warning",
  credited: "success",
  cancelled: "default",
  expired: "default",
} as const;
const fresh = (): Draft => ({
  id: "",
  name: "",
  description: "",
  credits: "",
  price: "",
  currency: "CNY",
  enabled: false,
  recommended: false,
  version: null,
});

const TABS = ["catalog", "orders"] as const;
type Tab = (typeof TABS)[number];
const ORDER_FILTERS = [
  { value: "all", label: "全部" },
  { value: "pending", label: "待人工处理" },
  { value: "credited", label: "积分已发放" },
  { value: "cancelled", label: "已取消" },
  { value: "expired", label: "已过期" },
] as const;
type OrderFilter = (typeof ORDER_FILTERS)[number]["value"];

const when = (ms: number) => formatTime(ms);

/** 「设为推荐」开关下的说明:同一时刻只有一个推荐,勾上会替换掉现有的 */
function recommendHint(packages: CreditPackage[] | null, id: string): string {
  const current = packages?.find((p) => p.recommended && p.id !== id);
  return current
    ? `打开后充值页主推这一个，现在推荐的「${current.name}」会自动取消`
    : "打开后充值页把这一个做成主推卡；同一时刻只有一个推荐";
}

/** 价格只做展示：「¥ 100」后面跟币种小字 */
function Price({ minor, currency }: { minor: string; currency: "CNY" | "USD" }) {
  const [amount] = formatPrice(minor, currency).split(" ");
  const [whole = "0", cents = "00"] = (amount ?? "0").split(".");
  return (
    <span className="whitespace-nowrap">
      {currency === "CNY" ? "¥" : "$"} {Number(whole).toLocaleString()}
      {cents !== "00" ? `.${cents}` : ""}{" "}
      <span className="text-xs text-muted-foreground">{currency}</span>
    </span>
  );
}

/**
 * 平台管理 · 套餐与订单（原型 admin-packages.html）。
 * 业务逻辑搬自 PackageView 的管理分支：套餐每次保存生成新版本；订单人工确认后发放积分。
 */
export function PackagesAdmin() {
  const [tab, setTab] = useTabParam<Tab>(TABS, "catalog");
  const [packages, setPackages] = useState<CreditPackage[] | null>(null);
  const [orders, setOrders] = useState<OrderPage | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [ordersError, setOrdersError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState<Order | null>(null);
  /** 管理员取消别人待处理的订单(重复下单、没收到款等),要写原因 */
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [reason, setReason] = useState("");
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");
  const [orderQuery, setOrderQuery] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(orderQuery.trim()), 250);
    return () => clearTimeout(timer);
  }, [orderQuery]);
  const catalogSeq = useRef(0);
  const orderSeq = useRef(0);
  const pending = useRef(false);

  const loadCatalog = useCallback(async () => {
    const seq = ++catalogSeq.current;
    setCatalogError("");
    try {
      const data = await fetchJson<{ packages: CreditPackage[] }>("/api/billing/packages?manage=1");
      if (seq === catalogSeq.current) setPackages(sortByCredits(data.packages));
    } catch (err) {
      if (seq === catalogSeq.current) setCatalogError(errorText(err));
    }
  }, []);
  const loadOrders = useCallback(
    async (cursor?: string): Promise<boolean> => {
      const seq = ++orderSeq.current;
      setLoadingOrders(true);
      setOrdersError("");
      const query = new URLSearchParams({ manage: "1" });
      if (search) query.set("q", search);
      if (orderFilter !== "all") query.set("status", orderFilter);
      if (cursor) query.set("cursor", cursor);
      try {
        const data = await fetchJson<OrderPage>(`/api/billing/orders?${query}`);
        if (seq !== orderSeq.current) return false;
        setOrders((prior) => ({
          ...data,
          items: cursor ? [...(prior?.items ?? []), ...data.items] : data.items,
        }));
        return true;
      } catch (err) {
        if (seq === orderSeq.current) setOrdersError(errorText(err));
        return false;
      } finally {
        if (seq === orderSeq.current) setLoadingOrders(false);
      }
    },
    [search, orderFilter],
  );
  useEffect(() => {
    void loadCatalog();
    return () => {
      catalogSeq.current++;
    };
  }, [loadCatalog]);
  useEffect(() => {
    // 换筛选条件:旧结果留着,新结果到了直接替换,不先清空闪成占位(原型、motion.md「筛选、搜索、翻页」)
    void loadOrders();
    return () => {
      orderSeq.current++;
    };
  }, [loadOrders]);
  /** 刷新订单:表格原地变成占位,结果到了直接出现,提示「已刷新」 */
  const { refreshing, refresh } = useRefresh(() => loadOrders());

  async function act(fn: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setActionError("");
    try {
      await fn();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function edit(pack: CreditPackage) {
    const cents = BigInt(pack.priceMinor);
    setActionError("");
    setDraft({
      id: pack.id,
      name: pack.name,
      description: pack.description ?? "",
      credits: formatCredits(pack.creditsMicro),
      price: `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`,
      currency: pack.currency,
      enabled: pack.enabled,
      recommended: pack.recommended,
      version: pack.version,
    });
  }

  async function savePackage() {
    if (!draft) return;
    await act(async () => {
      await fetchJson("/api/billing/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: draft.version,
          definition: {
            id: draft.id.trim(),
            name: draft.name.trim(),
            description: draft.description.trim(),
            creditsMicro: parseCredits(draft.credits.trim()),
            priceMinor: parsePrice(draft.price.trim()),
            currency: draft.currency,
            enabled: draft.enabled,
          },
          recommended: draft.enabled && draft.recommended,
        }),
      });
      setDraft(null);
      toast.success(draft.version ? `已保存为 v${draft.version + 1}` : "已添加套餐 v1");
      await loadCatalog();
    });
  }

  async function confirmOrder() {
    if (!confirming) return;
    await act(async () => {
      const result = await fetchJson<{ replayed?: boolean }>(
        `/api/billing/orders/${encodeURIComponent(confirming.id)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "confirm", reason: reason.trim() }),
        },
      );
      toast.success(
        result.replayed
          ? "原订单已发放，没有重复入账"
          : `已给 ${confirming.accountEmail ?? confirming.accountId} 发放 ${creditsText(confirming.creditsMicro)} 积分`,
      );
      void refreshAdminPending();
      setConfirming(null);
      setReason("");
      await loadOrders();
    });
  }

  async function cancelOrder() {
    if (!cancelling) return;
    await act(async () => {
      await fetchJson(`/api/billing/orders/${encodeURIComponent(cancelling.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "admin_cancel", reason: cancelReason.trim() }),
      });
      toast.success("订单已取消");
      void refreshAdminPending();
      setCancelling(null);
      setCancelReason("");
      await loadOrders();
    });
  }

  const stats = orders?.stats;
  const pendingCount = stats?.pending ?? 0;
  const shownOrders = orders?.items ?? [];

  return (
    <AdminPage
      title="套餐与订单"
      subtitle="固定积分包，长期有效。在线支付和自动扣费都没有启用，订单由管理员线下收款后人工确认。"
      tabs={
        <AdminTabs
          label="套餐与订单"
          value={tab}
          onChange={setTab}
          items={[
            { value: "catalog", label: "套餐目录" },
            {
              value: "orders",
              label: "订单",
              badge: pendingCount ? (
                <Badge variant="warning">
                  {pendingCount}
                  {orders?.nextCursor ? "+" : ""} 待处理
                </Badge>
              ) : undefined,
            },
          ]}
        />
      }
    >
      {tab === "catalog" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            <p className="min-w-0 flex-1 text-sm text-muted-foreground">
              每次保存生成新版本；已有订单按下单时的版本结算，不受影响。
            </p>
            <Button
              size="sm"
              onClick={() => {
                setDraft(fresh());
                setActionError("");
              }}
            >
              <Plus className="size-3.5" />
              添加套餐
            </Button>
          </div>
          <TableCard>
            {catalogError ? (
              <LoadError
                what="套餐目录"
                message={catalogError}
                onRetryAction={() => void loadCatalog()}
              />
            ) : packages === null ? (
              <SkeletonTable rows={4} cols={7} />
            ) : packages.length === 0 ? (
              <EmptyState title="还没有套餐">添加一个积分包，用户才能在账户里下单。</EmptyState>
            ) : (
              <table className="owa-tb w-full min-w-[820px] border-collapse text-sm">
                <caption className="sr-only">积分套餐目录</caption>
                <thead>
                  <tr>
                    {["标识", "名称与说明", "积分数量", "价格", "版本", "上架"].map((h) => (
                      <th key={h} scope="col" className={TH}>
                        {h}
                      </th>
                    ))}
                    <th className={TH}>
                      <span className="sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {packages.map((pack) => (
                    <tr key={pack.id}>
                      <td className={cn(TD, "font-mono text-[13px]")}>{pack.id}</td>
                      <td className={TD}>
                        <div className="font-semibold break-words">{pack.name}</div>
                        {pack.description && (
                          <div className="text-xs break-words text-muted-foreground">
                            {pack.description}
                          </div>
                        )}
                      </td>
                      <td className={cn(TD, "whitespace-nowrap")}>
                        {creditsText(pack.creditsMicro)}
                      </td>
                      <td className={TD}>
                        <Price minor={pack.priceMinor} currency={pack.currency} />
                      </td>
                      <td className={TD}>v{pack.version}</td>
                      <td className={TD}>
                        <div className="flex flex-wrap gap-1.5">
                          {pack.enabled ? (
                            <Badge variant="success">上架中</Badge>
                          ) : (
                            <Badge>未上架</Badge>
                          )}
                          {pack.recommended && <Badge variant="outline">推荐</Badge>}
                        </div>
                      </td>
                      <td className={cn(TD, "text-right")}>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => edit(pack)}
                        >
                          <ProtoEdit className="size-3.5" />
                          编辑
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </TableCard>
          <p className="mt-2.5 text-sm text-muted-foreground">
            用户在「账户，积分与套餐」里只能看到上架中的套餐。
            <Link
              href="/account/billing?tab=packages"
              className="text-primary underline decoration-accent-line underline-offset-[3px] hover:text-primary-hover hover:decoration-current"
            >
              看用户视角
            </Link>
          </p>
        </>
      ) : (
        <>
          <PaymentInstructionsEditor />
          {stats && (
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                small
                label="待人工处理"
                value={String(stats.pending)}
                className={cn(stats.pending > 0 && "border-warning/50")}
              />
              <Stat small label="本月已发放（积分）" value={creditsAmount(stats.creditedMicro)} />
              <Stat
                small
                label="本月收款（人民币）"
                value={<Price minor={stats.cnyMinor} currency="CNY" />}
              />
              <Stat
                small
                label="本月收款（美元）"
                value={<Price minor={stats.usdMinor} currency="USD" />}
              />
            </div>
          )}
          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            <Segmented
              label="按订单状态筛选"
              items={ORDER_FILTERS}
              value={orderFilter}
              onChange={setOrderFilter}
            />
            <div className="relative w-64 max-sm:w-full">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="搜索订单"
                placeholder="订单号、邮箱或套餐"
                className="pl-8"
                value={orderQuery}
                onChange={(e) => setOrderQuery(e.target.value)}
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              disabled={busy || loadingOrders}
              onClick={() => void refresh()}
            >
              <ProtoRefresh className={cn("size-3.5", loadingOrders && "animate-spin")} />
              刷新
            </Button>
          </div>
          <TableCard refreshing={refreshing}>
            {ordersError ? (
              <LoadError
                what="订单"
                message={ordersError}
                onRetryAction={() => void loadOrders()}
              />
            ) : orders === null ? (
              <SkeletonTable rows={6} cols={8} />
            ) : shownOrders.length === 0 ? (
              orderQuery.trim() ? (
                <EmptyState title={`没有找到「${orderQuery.trim()}」相关的订单`}>
                  换个订单号、邮箱或套餐名试试。
                </EmptyState>
              ) : (
                <EmptyState
                  title={
                    orderFilter === "all" ? "还没有订单" : `没有「${STATUS[orderFilter]}」的订单`
                  }
                >
                  用户在「积分与套餐」里下单后会出现在这里。
                </EmptyState>
              )
            ) : (
              <table className="owa-tb w-full min-w-[880px] border-collapse text-sm">
                <caption className="sr-only">积分套餐订单</caption>
                <thead>
                  <tr>
                    {["订单号", "账号", "套餐", "积分", "金额", "状态", "时间"].map((h) => (
                      <th key={h} scope="col" className={TH}>
                        {h}
                      </th>
                    ))}
                    <th scope="col" className={cn(TH, "text-right")}>
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shownOrders.map((order) => (
                    <tr key={order.id}>
                      <td className={cn(TD, "text-xs")}>
                        <OrderNo id={order.id} />
                      </td>
                      <td className={cn(TD, "max-w-56 break-all")}>
                        {order.accountEmail ?? order.accountId}
                      </td>
                      <td className={TD}>
                        {order.packageName}{" "}
                        <span className="text-xs text-muted-foreground">
                          v{order.packageVersion}
                        </span>
                      </td>
                      <td className={cn(TD, "whitespace-nowrap")}>
                        {creditsText(order.creditsMicro)}
                      </td>
                      <td className={TD}>
                        <Price minor={order.priceMinor} currency={order.currency} />
                      </td>
                      <td className={TD}>
                        <Badge variant={STATUS_VARIANT[order.status]}>{STATUS[order.status]}</Badge>
                        {order.confirmationReason && (
                          <div className="mt-1 max-w-56 text-xs break-words text-muted-foreground">
                            {order.confirmationReason}
                          </div>
                        )}
                      </td>
                      <td className={cn(TD, "text-xs whitespace-nowrap text-muted-foreground")}>
                        {when(order.createdAt)}
                      </td>
                      <td className={cn(TD, "text-right whitespace-nowrap")}>
                        {/* 已过期的:用户迟到付了款,管理员核实后仍可确认 */}
                        {order.status === "pending" || order.status === "expired" ? (
                          <span className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => {
                                setActionError("");
                                setReason("");
                                setConfirming(order);
                              }}
                            >
                              <Check className="size-3.5" />
                              人工确认
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => {
                                setActionError("");
                                setCancelReason("");
                                setCancelling(order);
                              }}
                            >
                              取消
                            </Button>
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </TableCard>
          {orders?.nextCursor && (
            <div className="mt-3.5 text-center">
              <Button
                variant="outline"
                size="sm"
                disabled={loadingOrders}
                onClick={() => void loadOrders(orders.nextCursor)}
              >
                加载更早的订单
              </Button>
            </div>
          )}
        </>
      )}

      <Dialog open={draft !== null} onOpenChange={(open) => !open && !busy && setDraft(null)}>
        <DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>{draft?.version ? "编辑套餐" : "添加套餐"}</DialogTitle>
            <DialogDescription>
              {draft?.version
                ? `当前 v${draft.version}，保存后生成 v${draft.version + 1}。已有订单按原版本，不受影响。`
                : "保存后生成 v1。"}
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <form
              className="flex min-h-0 flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void savePackage();
              }}
            >
              <div className="min-h-0 overflow-y-auto px-0.5">
                {/* 原型 pkDialog:标识与名称、积分与价格(带币种)各占一行两栏 */}
                <fieldset disabled={busy} className="grid gap-3.5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label
                      className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal"
                      htmlFor="pack-id"
                    >
                      <span>
                        标识 <span className="font-medium text-destructive">*</span>
                      </span>
                      <Input
                        id="pack-id"
                        required
                        maxLength={64}
                        className="font-mono"
                        placeholder="例如 team"
                        disabled={draft.version !== null}
                        value={draft.id}
                        onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                      />
                      <span className="text-xs font-normal text-muted-foreground">
                        {draft.version !== null ? "标识创建后不能改" : "小写字母、数字和连字符"}
                      </span>
                    </label>
                    <label
                      className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal"
                      htmlFor="pack-name"
                    >
                      <span>
                        名称 <span className="font-medium text-destructive">*</span>
                      </span>
                      <Input
                        id="pack-name"
                        required
                        maxLength={120}
                        placeholder="例如 团队包"
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      />
                    </label>
                  </div>
                  <label
                    className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal"
                    htmlFor="pack-description"
                  >
                    说明
                    <Textarea
                      id="pack-description"
                      rows={2}
                      maxLength={1024}
                      placeholder="用户在选购时看到"
                      value={draft.description}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label
                      className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal"
                      htmlFor="pack-credits"
                    >
                      <span>
                        积分数量 <span className="font-medium text-destructive">*</span>
                      </span>
                      <Input
                        id="pack-credits"
                        required
                        inputMode="decimal"
                        value={draft.credits}
                        onChange={(e) => setDraft({ ...draft, credits: e.target.value })}
                      />
                    </label>
                    <div className="grid gap-2 text-sm font-medium text-foreground">
                      <label htmlFor="pack-price">
                        价格 <span className="font-medium text-destructive">*</span>
                      </label>
                      <div className="flex gap-2 font-normal">
                        <Input
                          id="pack-price"
                          required
                          inputMode="decimal"
                          className="min-w-0 flex-1"
                          value={draft.price}
                          onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                        />
                        <NativeSelect
                          id="pack-currency"
                          aria-label="币种"
                          className="w-[110px]"
                          value={draft.currency}
                          onChange={(e) =>
                            setDraft({ ...draft, currency: e.target.value as Draft["currency"] })
                          }
                        >
                          <option value="CNY">CNY</option>
                          <option value="USD">USD</option>
                        </NativeSelect>
                      </div>
                    </div>
                  </div>
                  <label
                    className="flex min-h-9 items-center gap-2.5 text-sm"
                    htmlFor="pack-enabled"
                  >
                    <Switch
                      id="pack-enabled"
                      checked={draft.enabled}
                      onCheckedChange={(enabled) =>
                        setDraft({ ...draft, enabled, recommended: enabled && draft.recommended })
                      }
                      className="data-[state=checked]:bg-success"
                    />
                    上架（用户可以下单）
                  </label>
                  <label
                    className={cn(
                      "flex min-h-9 items-start gap-2.5 text-sm",
                      !draft.enabled && "text-muted-foreground",
                    )}
                    htmlFor="pack-recommended"
                  >
                    <Switch
                      id="pack-recommended"
                      checked={draft.enabled && draft.recommended}
                      disabled={!draft.enabled}
                      onCheckedChange={(recommended) => setDraft({ ...draft, recommended })}
                      className="mt-0.5"
                    />
                    <span>
                      设为推荐
                      <span className="block text-xs text-muted-foreground">
                        {draft.enabled
                          ? recommendHint(packages, draft.id.trim())
                          : "上架后才能设为推荐"}
                      </span>
                    </span>
                  </label>
                </fieldset>
              </div>
              {actionError && (
                <p aria-live="assertive" className="-mt-2 text-xs text-destructive">
                  {actionError}
                </p>
              )}
              <DialogFooter className="shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDraft(null)}
                >
                  取消
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "保存中…" : draft.version ? `保存为 v${draft.version + 1}` : "添加套餐"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => !open && !busy && setConfirming(null)}
      >
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>人工确认订单</DialogTitle>
            <DialogDescription>{confirming ? shortOrderId(confirming.id) : ""}</DialogDescription>
          </DialogHeader>
          {/* 原型:先列账号、套餐、金额、发放积分(.lst),再填说明,最后一条醒目提示 */}
          {confirming && (
            <dl className="overflow-hidden rounded-lg border border-border text-sm">
              {(
                [
                  ["账号", confirming.accountEmail ?? confirming.accountId],
                  ["套餐", `${confirming.packageName} v${confirming.packageVersion}`],
                  [
                    "金额",
                    <Price key="p" minor={confirming.priceMinor} currency={confirming.currency} />,
                  ],
                  ["发放", <b key="c">{creditsText(confirming.creditsMicro)} 积分</b>],
                ] as const
              ).map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center gap-2.5 border-b border-line-soft px-3 py-2.5 last:border-b-0"
                >
                  <dt className="w-[70px] shrink-0 text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 break-all">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <label
            className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal"
            htmlFor="order-confirm-reason"
          >
            <span>
              确认说明 <span className="font-medium text-destructive">*</span>
            </span>
            <Textarea
              id="order-confirm-reason"
              rows={2}
              maxLength={200}
              placeholder="例如：对公转账已到账，凭证号 HX-1111"
              value={reason}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
            />
            <span className="text-xs font-normal text-muted-foreground">
              记入账户流水和平台审计，对方能在流水里看到。
            </span>
          </label>
          <p className="flex items-center gap-3 rounded-md bg-surface-selected px-3 py-2.5 text-[13px] text-warning">
            <AlertTriangle className="size-4 shrink-0" />
            {confirming?.status === "expired"
              ? "这笔订单已过期（下单超过 7 天没确认）。确认后立即发放积分，无法撤回；请先核实确实收到了这笔款。"
              : "确认后立即给对方发放积分，无法撤回。请先核对线下已收款。"}
          </p>
          {actionError && (
            <p aria-live="assertive" className="text-xs text-destructive">
              {actionError}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setConfirming(null)}>
              取消
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                // 原型:按钮一直可点,没填说明时提示
                if (!reason.trim()) {
                  setActionError("请填写确认说明");
                  return;
                }
                void confirmOrder();
              }}
            >
              {busy ? "处理中…" : "确认并发放积分"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={cancelling !== null}
        onOpenChange={(open) => !open && !busy && setCancelling(null)}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>取消这笔订单？</DialogTitle>
            <DialogDescription>
              {cancelling
                ? `${shortOrderId(cancelling.id)}（${cancelling.accountEmail ?? cancelling.accountId}，${cancelling.packageName}）会标为已取消，不发放积分。对方可以重新下单。`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form
            noValidate
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cancelReason.trim()) {
                setActionError("请填写取消原因，会记进操作日志");
                return;
              }
              void cancelOrder();
            }}
          >
            <label
              className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal"
              htmlFor="order-cancel-reason"
            >
              <span>
                取消原因 <span className="font-medium text-destructive">*</span>
              </span>
              <Textarea
                id="order-cancel-reason"
                maxLength={200}
                placeholder="例如：重复下单 / 线下没有收到款"
                value={cancelReason}
                disabled={busy}
                aria-invalid={Boolean(actionError) || undefined}
                onChange={(e) => {
                  setCancelReason(e.target.value);
                  setActionError("");
                }}
              />
            </label>
            {actionError && (
              <p aria-live="assertive" className="text-sm text-destructive">
                {actionError}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setCancelling(null)}
              >
                取消
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy ? "处理中…" : "取消订单"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
}
