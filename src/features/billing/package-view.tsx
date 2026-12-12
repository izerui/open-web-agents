"use client";

import { SpaceShell } from "@/components/space-shell";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { creditsText } from "@/features/models/model-shared";
import { Banner, CardHead, EmptyState, tb } from "@/features/settings/space-page";
import { shortTime } from "@/features/settings/time-format";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatTime } from "@/lib/format-time";
import type { CreditOrder, CreditPackage } from "@/lib/modules/billing/package-ports";
import { formatCredits, parseCredits } from "@/lib/modules/capabilities/domain/catalog";
import { cn } from "@/lib/utils";
import { Check, Info, Package, Pencil, Plus, RefreshCw, Save, ShoppingCart, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { sortByCredits } from "./billing-display";
import { formatPrice, parsePrice, priceParts } from "./money";
import { OrderNo } from "./order-no";
import { PaymentInstructionsBox, usePaymentInstructions } from "./payment-instructions";

type Order = CreditOrder & { accountEmail?: string };
type OrderPage = { items: Order[]; nextCursor?: string };
type Draft = {
  id: string;
  name: string;
  description: string;
  credits: string;
  price: string;
  currency: "CNY" | "USD";
  enabled: boolean;
  version: number | null;
};
const STATUS = {
  pending: "待人工处理",
  credited: "积分已发放",
  cancelled: "已取消",
  expired: "已过期",
};
const fresh = (): Draft => ({
  id: "",
  name: "",
  description: "",
  credits: "",
  price: "",
  currency: "CNY",
  enabled: false,
  version: null,
});

/**
 * 个人「积分与套餐」的「充值与订单」页签:积分包卡片 + 我的订单(不带外壳)。
 * 地址带 view=orders(手机「我的」页的「我的订单」)时直接落到订单。
 */
export function PackagesPanel({ onOpenAccount }: { onOpenAccount?: () => void } = {}) {
  const focusOrders = useSearchParams().get("view") === "orders";
  return <PackageView embedded onOpenAccount={onOpenAccount} focusOrders={focusOrders} />;
}

/** 价格:「¥10」+ 币种小字 */
function PriceText({ minor, currency }: { minor: string; currency: "CNY" | "USD" }) {
  const p = priceParts(minor, currency);
  return (
    <span className="whitespace-nowrap">
      {p.symbol}
      {p.amount} <span className="text-xs text-muted-foreground">{p.currency}</span>
    </span>
  );
}

/**
 * 积分包与订单。管理员 /admin/packages 用带外壳与页签的版本;
 * 个人页是 /account/billing 的一个页签(embedded),按原型平铺积分包与订单。
 */
export function PackageView({
  admin = false,
  embedded = false,
  onOpenAccount,
  focusOrders = false,
}: {
  admin?: boolean;
  embedded?: boolean;
  onOpenAccount?: () => void;
  /** 一进来就看订单:带页签的版本选中订单页签,平铺版本滚到订单表 */
  focusOrders?: boolean;
}) {
  const [view, setView] = useState(focusOrders ? "orders" : "catalog");
  const [packages, setPackages] = useState<CreditPackage[] | null>(null);
  const [orders, setOrders] = useState<OrderPage | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [ordersError, setOrdersError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [purchase, setPurchase] = useState<CreditPackage | null>(null);
  const [action, setAction] = useState<{ order: Order; kind: "confirm" | "cancel" } | null>(null);
  const [reason, setReason] = useState("");
  const catalogSeq = useRef(0);
  const orderSeq = useRef(0);
  const requestKey = useRef<{ intent: string; key: string } | null>(null);
  const pending = useRef(false);

  const loadCatalog = useCallback(async () => {
    const seq = ++catalogSeq.current;
    setCatalogError("");
    try {
      const data = await fetchJson<{
        packages: CreditPackage[];
      }>(`/api/billing/packages${admin ? "?manage=1" : ""}`);
      if (seq === catalogSeq.current) setPackages(sortByCredits(data.packages));
    } catch (err) {
      if (seq === catalogSeq.current) setCatalogError(errorText(err));
    }
  }, [admin]);
  const loadOrders = useCallback(
    async (cursor?: string) => {
      const seq = ++orderSeq.current;
      setLoadingOrders(true);
      setOrdersError("");
      const query = new URLSearchParams();
      if (admin) query.set("manage", "1");
      if (cursor) query.set("cursor", cursor);
      try {
        const data = await fetchJson<OrderPage>(`/api/billing/orders?${query}`);
        if (seq === orderSeq.current)
          setOrders((prior) => ({
            ...data,
            items: cursor ? [...(prior?.items ?? []), ...data.items] : data.items,
          }));
      } catch (err) {
        if (seq === orderSeq.current) setOrdersError(errorText(err));
      } finally {
        if (seq === orderSeq.current) setLoadingOrders(false);
      }
    },
    [admin],
  );
  useEffect(() => {
    setPackages(null);
    setOrders(null);
    void loadCatalog();
    void loadOrders();
    return () => {
      catalogSeq.current++;
      orderSeq.current++;
    };
  }, [loadCatalog, loadOrders]);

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
        }),
      });
      setDraft(null);
      toast.success("套餐版本已保存");
      await loadCatalog();
    });
  }

  async function createOrder() {
    if (!purchase) return;
    await act(async () => {
      const intent = `${purchase.id}:${purchase.version}`;
      if (requestKey.current?.intent !== intent)
        requestKey.current = { intent, key: crypto.randomUUID() };
      const result = await fetchJson<{ order: Order; replayed: boolean }>("/api/billing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": requestKey.current.key },
        body: JSON.stringify({ packageId: purchase.id, expectedVersion: purchase.version }),
      });
      requestKey.current = null;
      setPurchase(null);
      setView("orders");
      toast.success(result.replayed ? "已找到原订单，未重复创建" : "订单已创建，等待人工处理");
      await loadOrders();
    });
  }

  async function changeOrder() {
    if (!action) return;
    await act(async () => {
      const result = await fetchJson<{
        replayed?: boolean;
      }>(`/api/billing/orders/${encodeURIComponent(action.order.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: action.kind,
          ...(action.kind === "confirm" ? { reason: reason.trim() } : {}),
        }),
      });
      toast.success(
        action.kind === "cancel"
          ? "订单已取消"
          : result.replayed
            ? "原订单已发放，没有重复入账"
            : "积分已发放",
      );
      setAction(null);
      setReason("");
      await loadOrders();
    });
  }

  const dialogs = (
    <>
      <Dialog
        open={draft !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setDraft(null);
        }}
      >
        <DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>{draft?.version ? "编辑套餐" : "添加积分套餐"}</DialogTitle>
            <DialogDescription>
              保存生成新版本，已有订单继续使用创建时的价格和积分数量。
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
              {actionError && (
                <p aria-live="assertive" className="text-sm text-destructive">
                  {actionError}
                </p>
              )}
              <div className="min-h-0 overflow-y-auto pr-1">
                <fieldset disabled={busy} className="space-y-3">
                  <label className="block space-y-1 text-sm" htmlFor="pack-id">
                    <span>标识</span>
                    <Input
                      id="pack-id"
                      required
                      maxLength={64}
                      disabled={draft.version !== null}
                      value={draft.id}
                      onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                    />
                  </label>
                  <label className="block space-y-1 text-sm" htmlFor="pack-name">
                    <span>名称</span>
                    <Input
                      id="pack-name"
                      required
                      maxLength={120}
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                  </label>
                  <label className="block space-y-1 text-sm" htmlFor="pack-description">
                    <span>说明</span>
                    <Textarea
                      id="pack-description"
                      maxLength={1024}
                      value={draft.description}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          description: e.target.value,
                        })
                      }
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-sm" htmlFor="pack-credits">
                      <span>积分数量</span>
                      <Input
                        id="pack-credits"
                        required
                        inputMode="decimal"
                        value={draft.credits}
                        onChange={(e) => setDraft({ ...draft, credits: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1 text-sm" htmlFor="pack-price">
                      <span>价格</span>
                      <Input
                        id="pack-price"
                        required
                        inputMode="decimal"
                        value={draft.price}
                        onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                      />
                    </label>
                  </div>
                  <label className="block space-y-1 text-sm" htmlFor="pack-currency">
                    <span>币种</span>
                    <NativeSelect
                      id="pack-currency"
                      value={draft.currency}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          currency: e.target.value as Draft["currency"],
                        })
                      }
                    >
                      <option value="CNY">CNY · 人民币</option>
                      <option value="USD">USD · 美元</option>
                    </NativeSelect>
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={draft.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          enabled: e.target.checked,
                        })
                      }
                    />
                    上架套餐
                  </label>
                </fieldset>
              </div>
              <DialogFooter className="shrink-0 border-t pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setDraft(null)}
                >
                  取消
                </Button>
                <Button type="submit" disabled={busy}>
                  <Save className="size-4" />
                  保存版本
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={purchase !== null || action !== null}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setPurchase(null);
            setAction(null);
          }
        }}
      >
        <DialogContent className="flex max-h-[85dvh] flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>
              {purchase
                ? `创建「${purchase.name}」订单？`
                : action?.kind === "confirm"
                  ? "人工确认并发放积分"
                  : "取消这笔订单？"}
            </DialogTitle>
            {/* 原型 confirmBox:下单与取消只写一两句话(第一句正文色,补充说明灰色);管理员确认发放仍列出明细 */}
            <DialogDescription>
              {purchase ? (
                <>
                  <span className="block text-foreground">
                    {creditsText(purchase.creditsMicro)} 积分，
                    <PriceText minor={purchase.priceMinor} currency={purchase.currency} />
                    ，积分包 v{purchase.version}。
                  </span>
                  <span className="mt-2 block">
                    现在<b>不会扣款</b>
                    。订单交给管理员人工处理，确认收款后积分发放到你的账户；没发放前可以随时取消。
                  </span>
                </>
              ) : action?.kind === "confirm" ? (
                "请先核对账号、订单和线下款项。这不是支付渠道的自动到账确认。"
              ) : action && !admin ? (
                <span className="block text-foreground">
                  <OrderNo id={action.order.id} />（{action.order.packageName} v
                  {action.order.packageVersion}，{creditsText(action.order.creditsMicro)}{" "}
                  积分）。如果已经转账，请先联系管理员。
                </span>
              ) : (
                "只能取消还没发放积分的订单。如果已经转账，请先联系管理员。"
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-3 overflow-y-auto">
            <dl className={cn("space-y-2 text-sm", (purchase || (action && !admin)) && "hidden")}>
              {action && (
                <div>
                  <dt className="text-muted-foreground">订单号</dt>
                  <dd className="text-[13px]">
                    <OrderNo id={action.order.id} />
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">套餐</dt>
                <dd>{purchase?.name ?? action?.order.packageName}</dd>
              </div>
              {action && admin && (
                <div>
                  <dt className="text-muted-foreground">账号</dt>
                  <dd className="break-all">
                    {action.order.accountEmail ?? action.order.accountId}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">积分</dt>
                <dd className="font-mono">
                  {creditsText(purchase?.creditsMicro ?? action?.order.creditsMicro ?? "0")}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">金额</dt>
                <dd>
                  <PriceText
                    minor={purchase?.priceMinor ?? action?.order.priceMinor ?? "0"}
                    currency={purchase?.currency ?? action?.order.currency ?? "CNY"}
                  />
                </dd>
              </div>
            </dl>
            {action?.kind === "confirm" && (
              <label className="block space-y-1 text-sm" htmlFor="order-confirm-reason">
                <span>人工确认说明</span>
                <Textarea
                  id="order-confirm-reason"
                  maxLength={200}
                  value={reason}
                  disabled={busy}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            )}
            {actionError && (
              <p aria-live="assertive" className="text-sm text-destructive">
                {actionError}
              </p>
            )}
          </div>
          <DialogFooter className="shrink-0">
            <Button
              variant={admin ? "ghost" : "outline"}
              disabled={busy}
              onClick={() => {
                setPurchase(null);
                setAction(null);
              }}
            >
              {admin ? "返回" : "取消"}
            </Button>
            <Button
              variant={action?.kind === "cancel" ? "destructive" : "default"}
              disabled={busy || (action?.kind === "confirm" && !reason.trim())}
              onClick={() => void (purchase ? createOrder() : changeOrder())}
            >
              {busy
                ? "处理中…"
                : purchase
                  ? "创建订单"
                  : action?.kind === "confirm"
                    ? "确认发放"
                    : "取消订单"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  if (embedded) {
    return (
      <>
        <UserPackages
          packages={packages}
          orders={orders}
          catalogError={catalogError}
          ordersError={ordersError}
          busy={busy}
          loadingOrders={loadingOrders}
          onRetryCatalog={() => void loadCatalog()}
          onOpenAccount={onOpenAccount}
          focusOrders={focusOrders}
          onReloadOrders={(cursor) => void loadOrders(cursor)}
          onBuy={(pack) => {
            setActionError("");
            setPurchase(pack);
          }}
          onCancel={(order) => {
            setActionError("");
            setReason("");
            setAction({ order, kind: "cancel" });
          }}
        />
        {dialogs}
      </>
    );
  }

  return (
    <SpaceShell
      area={admin ? "admin" : "personal"}
      title={admin ? "套餐与订单" : "充值与订单"}
      actions={
        admin ? (
          <Button
            onClick={() => {
              setView("catalog");
              setDraft(fresh());
              setActionError("");
            }}
          >
            <Plus className="size-4" />
            添加套餐
          </Button>
        ) : undefined
      }
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <p className="text-sm text-muted-foreground">
          固定积分包，积分长期有效。运行按实际用量扣积分；充值目前由管理员人工处理，在线支付尚未开通。
        </p>
        <Link href={admin ? "/admin/billing" : "/account/billing"} className="text-sm underline">
          查看积分账户
        </Link>
      </div>
      <Tabs value={view} onValueChange={setView}>
        <TabsList aria-label={admin ? "套餐与订单管理" : "充值与订单"} className="mb-5">
          <TabsTrigger value="catalog">{admin ? "套餐目录" : "选择积分包"}</TabsTrigger>
          <TabsTrigger value="orders">{admin ? "订单管理" : "我的订单"}</TabsTrigger>
        </TabsList>
        <TabsContent value="catalog">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">{admin ? "套餐目录" : "选择积分包"}</h2>
            <Button
              size="icon"
              variant="ghost"
              title="刷新套餐"
              aria-label="刷新套餐"
              disabled={busy}
              onClick={() => void loadCatalog()}
            >
              <RefreshCw className="size-4" />
            </Button>
          </div>
          {catalogError ? (
            <p aria-live="polite" className="text-sm text-destructive">
              {catalogError}
            </p>
          ) : packages === null ? (
            <p className="text-sm text-muted-foreground">载入中…</p>
          ) : packages.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">还没有上架的套餐</p>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {packages.map((pack) => (
                <li key={pack.id} className="flex min-w-0 flex-col rounded-sm border p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Package className="size-4 text-muted-foreground" />
                    <h3 className="min-w-0 break-words text-sm font-semibold">{pack.name}</h3>
                  </div>
                  <p className="break-all text-2xl font-medium">
                    {creditsText(pack.creditsMicro)}{" "}
                    <span className="text-sm text-muted-foreground">积分</span>
                  </p>
                  <p className="mt-2 break-all font-mono text-lg">
                    {formatPrice(pack.priceMinor, pack.currency)}
                  </p>
                  {pack.description && (
                    <p className="mt-3 break-words text-sm text-muted-foreground">
                      {pack.description}
                    </p>
                  )}
                  <p className="my-3 text-xs text-muted-foreground">
                    v{pack.version} · 长期有效
                    {admin ? ` · ${pack.enabled ? "已上架" : "未上架"}` : ""}
                  </p>
                  <Button
                    className="mt-auto"
                    variant={admin ? "outline" : "default"}
                    disabled={busy}
                    onClick={() => {
                      setActionError("");
                      if (admin) edit(pack);
                      else setPurchase(pack);
                    }}
                  >
                    {admin ? <Pencil className="size-4" /> : <ShoppingCart className="size-4" />}
                    {admin ? "编辑套餐" : "创建订单"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
        <TabsContent value="orders">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">{admin ? "订单管理" : "我的订单"}</h2>
              <Button
                size="icon"
                variant="ghost"
                title="刷新订单"
                aria-label="刷新订单"
                disabled={busy || loadingOrders}
                onClick={() => void loadOrders()}
              >
                <RefreshCw className="size-4" />
              </Button>
            </div>
            {ordersError ? (
              <p aria-live="polite" className="text-sm text-destructive">
                {ordersError}
              </p>
            ) : orders === null ? (
              <p className="text-sm text-muted-foreground">载入中…</p>
            ) : orders.items.length === 0 ? (
              <p className="py-5 text-sm text-muted-foreground">还没有订单</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="owa-tb w-full text-left text-xs">
                  <caption className="sr-only">积分套餐订单</caption>
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      {[
                        "套餐 / 订单",
                        ...(admin ? ["账号"] : []),
                        "金额",
                        "积分",
                        "状态",
                        "操作",
                      ].map((title) => (
                        <th scope="col" key={title} className="px-2 py-3">
                          {title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {orders.items.map((order) => (
                      <tr key={order.id} className="border-b align-top">
                        <td className="max-w-64 px-2 py-3">
                          <p className="break-words font-medium">
                            {order.packageName} · v{order.packageVersion}
                          </p>
                          <p className="mt-1 text-muted-foreground">
                            <OrderNo id={order.id} />
                          </p>
                          <p className="mt-1 whitespace-nowrap text-muted-foreground">
                            {formatTime(order.createdAt)}
                          </p>
                        </td>
                        {admin && (
                          <td className="max-w-48 break-all px-2 py-3">
                            {order.accountEmail ?? order.accountId}
                          </td>
                        )}
                        <td className="whitespace-nowrap px-2 py-3">
                          {formatPrice(order.priceMinor, order.currency)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-3 font-mono">
                          {creditsText(order.creditsMicro)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-3">{STATUS[order.status]}</td>
                        <td className="px-2 py-3">
                          {(order.status === "pending" ||
                            (admin && order.status === "expired")) && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => {
                                setActionError("");
                                setReason("");
                                setAction({ order, kind: admin ? "confirm" : "cancel" });
                              }}
                            >
                              {admin ? <Check className="size-3" /> : <X className="size-3" />}
                              {admin ? "人工确认" : "取消订单"}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {orders?.nextCursor && (
              <Button
                variant="outline"
                className="mt-4"
                disabled={loadingOrders}
                onClick={() => void loadOrders(orders.nextCursor)}
              >
                加载更早订单
              </Button>
            )}
          </section>
        </TabsContent>
      </Tabs>
      {dialogs}
    </SpaceShell>
  );
}

const ORDER_TONE = {
  pending: "warning",
  credited: "success",
  cancelled: "outline",
  expired: "outline",
} as const;

/** 个人「充值与订单」页签(原型 account-billing 的 packages):积分包卡片 + 我的订单表 */
function UserPackages({
  packages,
  orders,
  catalogError,
  ordersError,
  busy,
  loadingOrders,
  onRetryCatalog,
  onReloadOrders,
  onBuy,
  onCancel,
  onOpenAccount,
  focusOrders = false,
}: {
  onOpenAccount?: () => void;
  focusOrders?: boolean;
  packages: CreditPackage[] | null;
  orders: OrderPage | null;
  catalogError: string;
  ordersError: string;
  busy: boolean;
  loadingOrders: boolean;
  onRetryCatalog: () => void;
  onReloadOrders: (cursor?: string) => void;
  onBuy: (pack: CreditPackage) => void;
  onCancel: (order: Order) => void;
}) {
  const ordersRef = useRef<HTMLElement>(null);
  const scrolled = useRef(false);
  const [instructions] = usePaymentInstructions();
  // 积分包卡片载入后版面才稳定,这时再滚到订单表;只滚一次
  useEffect(() => {
    if (!focusOrders || scrolled.current || (packages === null && !catalogError)) return;
    scrolled.current = true;
    ordersRef.current?.scrollIntoView({ block: "start" });
  }, [focusOrders, packages, catalogError]);
  return (
    <>
      <Banner icon={<Info />}>
        积分包是固定额度，买到就长期有效。下单后由管理员人工确认收款并发放积分；
        <b>在线支付和自动扣费都没有启用</b>，创建订单不会扣款。
        {onOpenAccount && (
          <button
            type="button"
            className="underline underline-offset-[3px]"
            onClick={onOpenAccount}
          >
            查看积分账户
          </button>
        )}
      </Banner>
      <PaymentInstructionsBox value={instructions} />
      {catalogError ? (
        <div className="mb-4 rounded-lg border border-line-soft bg-card shadow-card">
          <EmptyState
            title="积分包没有载入"
            action={
              <Button variant="outline" onClick={onRetryCatalog}>
                <RefreshCw />
                重试
              </Button>
            }
          >
            {catalogError}
          </EmptyState>
        </div>
      ) : packages === null ? (
        <div className="mb-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4" aria-busy>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48 rounded-lg" />
          ))}
        </div>
      ) : packages.length === 0 ? (
        <div className="mb-4 rounded-lg border border-line-soft bg-card shadow-card">
          <EmptyState title="还没有上架的积分包">管理员上架积分包后会显示在这里。</EmptyState>
        </div>
      ) : (
        <ul className="mb-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {packages.map((pack) => (
            <li
              key={pack.id}
              className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-line-soft bg-card shadow-card p-5"
            >
              <div className="flex items-center gap-2">
                <h3 className="min-w-0 break-words font-display text-lg font-[650]">{pack.name}</h3>
                {pack.recommended && <Badge variant="dark">推荐</Badge>}
                <Badge variant="outline" className="ml-auto">
                  v{pack.version}
                </Badge>
              </div>
              <p className="break-all font-display text-[28px] leading-[1.2] font-semibold">
                {creditsText(pack.creditsMicro)}{" "}
                <span className="font-sans text-sm font-normal text-muted-foreground">积分</span>
              </p>
              <p className="text-[15px]">
                <PriceText minor={pack.priceMinor} currency={pack.currency} />
              </p>
              {pack.description && (
                <p className="break-words text-xs text-muted-foreground">{pack.description}</p>
              )}
              <Button
                className="mt-2"
                variant={pack.recommended ? "default" : "outline"}
                disabled={busy}
                onClick={() => onBuy(pack)}
              >
                创建订单
              </Button>
            </li>
          ))}
        </ul>
      )}

      <section
        ref={ordersRef}
        aria-label="我的订单"
        className="scroll-mt-4 rounded-lg border border-line-soft bg-card shadow-card"
      >
        <CardHead
          bold
          tight
          title="我的订单"
          meta={
            orders
              ? `${orders.items.length} 笔${orders.nextCursor ? "，还有更早的" : ""}`
              : undefined
          }
        />
        {ordersError ? (
          <EmptyState
            title="订单没有载入"
            action={
              <Button variant="outline" onClick={() => onReloadOrders()}>
                重试
              </Button>
            }
          >
            {ordersError}
          </EmptyState>
        ) : orders === null ? (
          <p className="px-[22px] pb-5 text-sm text-muted-foreground">载入中…</p>
        ) : orders.items.length === 0 ? (
          <EmptyState title="还没有订单">
            选一个积分包创建订单，管理员确认收款后积分到账。
          </EmptyState>
        ) : (
          <div className={tb.wrap}>
            <table className={cn("owa-tb", tb.table, "min-w-[820px]")}>
              <caption className="sr-only">我的积分包订单</caption>
              <thead>
                <tr>
                  <th scope="col" className={cn(tb.th, tb.first)}>
                    订单号
                  </th>
                  <th scope="col" className={tb.th}>
                    积分包
                  </th>
                  <th scope="col" className={cn(tb.th, tb.right)}>
                    积分
                  </th>
                  <th scope="col" className={cn(tb.th, tb.right)}>
                    金额
                  </th>
                  <th scope="col" className={tb.th}>
                    创建时间
                  </th>
                  <th scope="col" className={tb.th}>
                    状态
                  </th>
                  <th scope="col" className={cn(tb.th, tb.last, tb.right)}>
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.items.map((order) => (
                  <tr key={order.id}>
                    <td className={cn(tb.td, tb.first, "text-[12.5px]")}>
                      <OrderNo id={order.id} />
                    </td>
                    <td className={tb.td}>
                      {order.packageName} v{order.packageVersion}
                    </td>
                    <td className={cn(tb.td, tb.num, tb.right)}>
                      {creditsText(order.creditsMicro)}
                    </td>
                    <td className={cn(tb.td, tb.num, tb.right)}>
                      <PriceText minor={order.priceMinor} currency={order.currency} />
                    </td>
                    <td className={cn(tb.td, tb.num)}>
                      <span title={formatTime(order.createdAt)}>{shortTime(order.createdAt)}</span>
                    </td>
                    <td className={tb.td}>
                      <Badge variant={ORDER_TONE[order.status]}>{STATUS[order.status]}</Badge>
                      {order.status === "pending" && (
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {instructions === null
                            ? "管理员还没填写付款方式，请联系管理员付款"
                            : "按上方付款方式付款后，等待管理员确认收款"}
                        </div>
                      )}
                      {order.status === "expired" && (
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          7 天内未确认，已过期。如已付款请联系管理员；需要的话重新下单
                        </div>
                      )}
                      {order.status === "credited" && order.confirmationReason && (
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {order.creditedAt ? `${shortTime(order.creditedAt)} 确认：` : ""}
                          {order.confirmationReason}
                        </div>
                      )}
                    </td>
                    <td className={cn(tb.td, tb.last, tb.right)}>
                      {order.status === "pending" && (
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busy}
                          onClick={() => onCancel(order)}
                        >
                          取消订单
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {orders && orders.items.length > 0 && (
          <div className="flex justify-center p-3.5">
            {orders.nextCursor ? (
              <Button
                size="sm"
                variant="outline"
                disabled={loadingOrders}
                onClick={() => onReloadOrders(orders.nextCursor)}
              >
                {loadingOrders ? "载入中…" : "加载更早的"}
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">没有更早的订单了</span>
            )}
          </div>
        )}
      </section>
    </>
  );
}
