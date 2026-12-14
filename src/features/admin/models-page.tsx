"use client";

import { LoadError } from "@/components/load-error";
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
import {
  type AdminModel,
  type AliasMapView,
  KIND_LABEL,
  KIND_ORDER,
  type ProviderView,
  priceRows,
} from "@/features/models/model-shared";
import { PriceLines } from "@/features/models/price-lines";
import { SkeletonTable } from "@/features/settings/space-page";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatMarkupPercent } from "@/lib/modules/capabilities/domain/pricing";
import { MODEL_ALIASES } from "@/lib/shared";
import { useRefresh } from "@/lib/use-refresh";
import { cn } from "@/lib/utils";
import { AlertTriangle, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminPage, AdminTabs, EmptyState, TD, TH, TableCard, useTabParam } from "./admin-ui";
import { ProtoCpu, ProtoRefresh } from "./proto-icons";

const TABS = [
  { value: "providers", label: "提供者" },
  { value: "models", label: "模型总览" },
  { value: "routing", label: "默认路由" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export const PROTOCOL_LABEL: Record<string, string> = {
  anthropic: "Anthropic",
  "openai-compatible": "OpenAI 兼容",
  custom: "自定义",
};

export function providerHref(id: string, kind?: string) {
  return `/admin/models/providers/${encodeURIComponent(id)}${kind ? `?tab=${kind}` : ""}`;
}

/**
 * 平台管理 · 模型与提供者（原 /admin/providers、/admin/models 与默认别名路由三处合一）。
 * 提供者详情在 /admin/models/providers/[id]。
 */
export function ModelsPage() {
  const [tab, setTab] = useTabParam<Tab>(
    TABS.map((t) => t.value),
    "providers",
  );
  const [providers, setProviders] = useState<ProviderView[]>([]);
  const [aliases, setAliases] = useState<AliasMapView | null>(null);
  const [models, setModels] = useState<AdminModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    try {
      const [o, m] = await Promise.all([
        fetchJson<{ providers: ProviderView[]; aliases: AliasMapView | null }>(
          "/api/admin/providers",
        ),
        fetchJson<{ models: AdminModel[] }>("/api/admin/models"),
      ]);
      setProviders(o.providers);
      setAliases(o.aliases);
      setModels(m.models);
      setError("");
      setLoaded(true);
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  /** 刷新:提供者表原地变成占位,结果到了直接出现,提示「已刷新」 */
  const { refreshing, refresh } = useRefresh(load);

  const enabledModels = models.filter((m) => m.enabled).length;

  return (
    <AdminPage
      title="模型与提供者"
      subtitle={
        loaded
          ? `${providers.length} 个提供者，${enabledModels} 个启用中的模型，智能体用别名（fable / opus / sonnet / haiku）或模型标识调用`
          : "智能体用别名（fable / opus / sonnet / haiku）或模型标识调用"
      }
      tabs={<AdminTabs label="模型与提供者" items={TABS} value={tab} onChange={setTab} />}
    >
      {/* 读失败时只显示失败 —— 曾经红字下面还挂着"还没有模型提供者",像是真的一个都没有 */}
      {error && !loaded ? (
        <TableCard>
          <LoadError what="模型与提供者" message={error} onRetryAction={() => void load()} />
        </TableCard>
      ) : !loaded ? (
        <TableCard>
          <SkeletonTable rows={4} cols={5} />
        </TableCard>
      ) : (
        <>
          {error && (
            <div className="mb-3">
              <LoadError
                compact
                what="最新数据"
                message={error}
                onRetryAction={() => void load()}
              />
            </div>
          )}
          {tab === "providers" && (
            <ProvidersTab
              providers={providers}
              aliases={aliases}
              loading={loading}
              refreshing={refreshing}
              onReload={() => void refresh()}
              onCreate={() => setCreating(true)}
            />
          )}
          {tab === "models" && <ModelsTab models={models} />}
          {tab === "routing" && (
            <AliasCard providers={providers} models={models} aliases={aliases} onSaved={load} />
          )}
        </>
      )}
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </AdminPage>
  );
}

function ProviderIcon() {
  return (
    <span
      aria-hidden
      className="grid size-[34px] shrink-0 place-items-center rounded-md bg-surface-hover text-ink-tag"
    >
      <ProtoCpu className="size-[17px]" />
    </span>
  );
}

function ProvidersTab({
  providers,
  aliases,
  loading,
  refreshing,
  onReload,
  onCreate,
}: {
  providers: ProviderView[];
  aliases: AliasMapView | null;
  loading: boolean;
  refreshing: boolean;
  onReload: () => void;
  onCreate: () => void;
}) {
  const router = useRouter();
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          点一行进入提供者详情：凭证、按类型的接入地址、模型与价目。
        </p>
        <Button variant="outline" size="sm" disabled={loading} onClick={onReload}>
          <ProtoRefresh className={cn("size-3.5", loading && "animate-spin")} />
          刷新
        </Button>
        <Button size="sm" onClick={onCreate}>
          <Plus className="size-3.5" />
          添加提供者
        </Button>
      </div>
      <TableCard refreshing={refreshing}>
        {providers.length === 0 ? (
          <EmptyState
            title="还没有模型提供者"
            action={
              <Button size="sm" onClick={onCreate}>
                <Plus />
                添加提供者
              </Button>
            }
          >
            添加一个提供者并填好 API Key，智能体才能调用模型。
          </EmptyState>
        ) : (
          <table className="owa-tb w-full min-w-[760px] border-collapse text-sm">
            <caption className="sr-only">模型提供者</caption>
            <thead>
              <tr>
                {["名称", "API Key", "文本接入", "模型数", "状态"].map((h) => (
                  <th key={h} scope="col" className={TH}>
                    {h}
                  </th>
                ))}
                <th className={TH}>
                  <span className="sr-only">进入</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {providers.map((p) => {
                const counts = KIND_ORDER.filter((k) => (p.modelCounts?.[k] ?? 0) > 0);
                const total = counts.reduce((s, k) => s + (p.modelCounts?.[k] ?? 0), 0);
                return (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: 整行可点只是鼠标的便利,键盘用行内的按钮或链接
                  <tr
                    key={p.id}
                    className="cursor-pointer"
                    onClick={() => router.push(providerHref(p.id))}
                  >
                    <td className={TD}>
                      <div className="flex items-center gap-2.5">
                        <ProviderIcon />
                        <div className="min-w-0">
                          <Link
                            href={providerHref(p.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="font-semibold underline-offset-4 hover:underline"
                          >
                            {p.name}
                          </Link>
                          {aliases?.providerId === p.id && (
                            <div className="text-xs text-muted-foreground">默认路由使用中</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className={TD}>
                      {/* 原型:列表只说配没配,Key 尾号在详情页看 */}
                      {p.hasKey ? (
                        <Badge variant="success">已配置</Badge>
                      ) : (
                        <Badge variant="warning">未配置</Badge>
                      )}
                    </td>
                    <td className={cn(TD, "max-w-80")}>
                      {p.endpoints.llm?.baseUrl ? (
                        <>
                          <div
                            className="truncate font-mono text-sm text-ink-tag"
                            title={p.endpoints.llm.baseUrl}
                          >
                            {p.endpoints.llm.baseUrl}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {PROTOCOL_LABEL[p.endpoints.llm.protocol] ?? p.endpoints.llm.protocol}
                          </div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">未填写</span>
                      )}
                    </td>
                    <td className={TD}>
                      <div>{total}</div>
                      {counts.length > 1 && (
                        <div className="text-xs whitespace-nowrap text-muted-foreground">
                          {counts.map((k) => `${KIND_LABEL[k]} ${p.modelCounts?.[k]}`).join("，")}
                        </div>
                      )}
                    </td>
                    <td className={TD}>
                      {p.enabled ? <Badge variant="success">启用</Badge> : <Badge>停用</Badge>}
                    </td>
                    <td className={cn(TD, "text-muted-foreground")}>
                      <ChevronRight className="ml-auto size-4" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </TableCard>
    </>
  );
}

/**
 * 只读：跨提供者对比模型与售价；编辑在所属提供者的详情页。
 * 原型 overview():按类型分组,每组一个小标题(类型名 + 个数标签,未接入运行时的再加一个描边标签)和一张表。
 */
function ModelsTab({ models }: { models: AdminModel[] }) {
  return (
    <>
      <p className="mb-1.5 text-sm text-muted-foreground">
        所有提供者的模型和售价（只读）。改价请点模型名称到对应提供者里编辑。
      </p>
      {KIND_ORDER.map((kind, i) => {
        const list = models.filter((m) => m.kind === kind);
        return (
          <section key={kind} aria-label={`${KIND_LABEL[kind]}模型`}>
            <h2
              className={cn(
                "mb-2.5 flex items-center gap-2.5 text-lg font-semibold",
                i === 0 ? "mt-1" : "mt-[22px]",
              )}
            >
              {KIND_LABEL[kind]}
              <Badge>{list.length} 个</Badge>
              {kind !== "llm" && <Badge variant="outline">暂未接入运行时</Badge>}
            </h2>
            {list.length === 0 ? (
              <div className="rounded-lg border border-line-soft bg-card px-[18px] py-3.5 text-sm text-muted-foreground shadow-card">
                还没有{KIND_LABEL[kind]}模型
              </div>
            ) : (
              <TableCard>
                <table className="owa-tb w-full min-w-[720px] border-collapse text-sm">
                  <caption className="sr-only">{KIND_LABEL[kind]}模型总览</caption>
                  <thead>
                    <tr>
                      {["模型", "提供者", "售价（积分）", "加价", "状态"].map((h, j) => (
                        <th key={h} scope="col" className={cn(TH, j === 0 && "w-[30%]")}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((m) => (
                      <tr key={m.id}>
                        <td className={TD}>
                          {m.providerId ? (
                            <Link
                              href={`${providerHref(m.providerId, m.kind)}#model-${m.id}`}
                              className="font-semibold text-primary underline decoration-accent-line underline-offset-[3px] hover:text-primary-hover hover:decoration-current"
                            >
                              {m.name}
                            </Link>
                          ) : (
                            <span className="font-semibold">{m.name}</span>
                          )}
                          <div className="font-mono text-sm text-ink-tag">{m.modelId}</div>
                        </td>
                        <td className={TD}>{m.providerName ?? "未归属"}</td>
                        <td className={TD}>
                          <PriceLines rows={priceRows(m).slice(0, 2)} pick="saleCredits" bold />
                        </td>
                        <td className={TD}>{formatMarkupPercent(m.markupBp ?? 0)}%</td>
                        <td className={TD}>
                          {m.enabled ? <Badge variant="success">启用</Badge> : <Badge>停用</Badge>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableCard>
            )}
          </section>
        );
      })}
    </>
  );
}

/** 智能体配置里的别名 fable/opus/sonnet/haiku 指向哪个模型；四个必须同一提供者。 */
function AliasCard({
  providers,
  models,
  aliases,
  onSaved,
}: {
  providers: ProviderView[];
  models: AdminModel[];
  aliases: AliasMapView | null;
  onSaved: () => void;
}) {
  const [providerId, setProviderId] = useState("");
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** 每个别名有几个智能体在用;没读到为 null(只是少了这行说明,不挡保存) */
  const [usage, setUsage] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    let alive = true;
    fetchJson<{ usage: Record<string, number> }>("/api/admin/model-aliases")
      .then((r) => alive && setUsage(r.usage))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const usageText = (alias: string) =>
    usage ? `${usage[alias] ?? 0} 个智能体在用` : "正在统计在用的智能体…";
  async function save() {
    setSaving(true);
    setError("");
    try {
      await fetchJson("/api/admin/model-aliases", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId,
          ...targets,
          expectedVersion: aliases?.version ?? null,
        }),
      });
      toast.success("别名映射已保存");
      setConfirming(false);
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setConfirming(false);
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    setProviderId(aliases?.providerId ?? providers[0]?.id ?? "");
    setTargets(
      aliases
        ? { fable: aliases.fable, opus: aliases.opus, sonnet: aliases.sonnet, haiku: aliases.haiku }
        : {},
    );
  }, [aliases, providers]);
  const options = models.filter(
    (m) => m.providerId === providerId && m.kind === "llm" && m.enabled,
  );
  const byId = new Map(models.map((m) => [m.id, m]));
  const current = aliases ? providers.find((p) => p.id === aliases.providerId) : undefined;

  if (providers.length === 0) {
    return (
      <TableCard>
        <EmptyState title="还没有提供者">先在「提供者」页签添加提供者和文本模型。</EmptyState>
      </TableCard>
    );
  }

  return (
    <section className="max-w-[860px] rounded-lg border border-line-soft bg-card px-[22px] py-5 shadow-card">
      <h2 className="mb-1 text-base font-bold">默认模型路由</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        智能体里写别名（如 sonnet）时，按这里的映射调用。四个别名必须用同一个提供者的模型。
      </p>
      <label className="mb-3.5 grid max-w-80 gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal">
        所属提供者
        <NativeSelect
          aria-label="别名所属提供者"
          value={providerId}
          onChange={(e) => {
            setProviderId(e.target.value);
            setTargets({});
          }}
        >
          {providers.map((p) => (
            <option key={p.id} value={p.id} disabled={!p.enabled}>
              {p.name}
              {p.enabled ? "" : "（已停用）"}
            </option>
          ))}
        </NativeSelect>
      </label>
      {options.length === 0 && (
        <p className="mb-4 flex items-center gap-3 rounded-md bg-surface-selected px-4 py-3 text-sm text-warning">
          <AlertTriangle className="size-4 shrink-0" />
          {providers.find((p) => p.id === providerId)?.name ?? "这个提供者"}
          还没有启用的文本模型，先去添加模型。
        </p>
      )}
      <div className="border-t border-line-soft">
        {MODEL_ALIASES.map((alias) => {
          const picked = byId.get(targets[alias] ?? "");
          return (
            <div
              key={alias}
              className="grid items-center gap-x-4 gap-y-1.5 border-b border-line-soft px-1 py-3.5 last:border-b-0 sm:grid-cols-[110px_minmax(0,1fr)_250px]"
            >
              <label htmlFor={`alias-${alias}`}>
                <span className="block font-mono font-semibold">{alias}</span>
                <span className="block text-xs text-muted-foreground">{usageText(alias)}</span>
              </label>
              <NativeSelect
                id={`alias-${alias}`}
                aria-label={`别名 ${alias}`}
                value={targets[alias] ?? ""}
                onChange={(e) => setTargets((t) => ({ ...t, [alias]: e.target.value }))}
              >
                <option value="">请选择模型</option>
                {options.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}（{m.modelId}）
                  </option>
                ))}
              </NativeSelect>
              {/* 原型:「输入 X，输出 Y」换行「积分 / 百万 tokens」;没选是「未选择」 */}
              <div className="text-xs text-muted-foreground">
                {picked
                  ? (() => {
                      const [inRow, outRow] = priceRows(picked);
                      return (
                        <>
                          {inRow?.item} {inRow?.saleCredits ?? "—"}，{outRow?.item}{" "}
                          {outRow?.saleCredits ?? "—"}
                          <br />
                          积分 / {inRow?.unit}
                        </>
                      );
                    })()
                  : "未选择"}
              </div>
            </div>
          );
        })}
      </div>
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="mt-4 flex flex-wrap items-start gap-2.5">
        <div className="min-w-0 flex-1 text-xs text-muted-foreground">
          {aliases ? (
            <>
              <div>当前生效：{current?.name ?? aliases.providerId}</div>
              <div className="font-mono text-sm break-all text-ink-tag">
                {MODEL_ALIASES.map(
                  (a) => `${a} → ${byId.get(aliases[a])?.modelId ?? aliases[a]}`,
                ).join("\u3000")}
              </div>
            </>
          ) : (
            "还没有保存过别名映射"
          )}
        </div>
        <Button
          disabled={saving}
          onClick={() => {
            // 原型:按钮一直可点,没选全时提示
            if (MODEL_ALIASES.some((a) => !targets[a])) {
              toast.error("四个别名都要选一个模型");
              return;
            }
            setError("");
            setConfirming(true);
          }}
        >
          保存别名映射
        </Button>
      </div>
      <Dialog open={confirming} onOpenChange={(o) => !o && !saving && setConfirming(false)}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>保存别名映射？</DialogTitle>
            <DialogDescription>
              保存后，用别名的智能体在新运行里改用「
              {providers.find((p) => p.id === providerId)?.name ?? providerId}
              」的模型；进行中的运行不受影响。
            </DialogDescription>
          </DialogHeader>
          <ul className="divide-y divide-line-soft rounded-md border border-border text-sm">
            {MODEL_ALIASES.map((a) => {
              const m = byId.get(targets[a] ?? "");
              const changed = aliases ? aliases[a] !== targets[a] : true;
              return (
                <li key={a} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2.5">
                  <span className="w-16 font-mono font-semibold">{a}</span>
                  <ChevronRight className="size-3.5 text-muted-foreground" />
                  <span className="min-w-0 break-all font-mono text-[13px]">
                    {m?.modelId ?? targets[a]}
                  </span>
                  {changed && <Badge variant="warning">改动</Badge>}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {usage ? `${usage[a] ?? 0} 个智能体` : "—"}
                  </span>
                </li>
              );
            })}
          </ul>
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setConfirming(false)}>
              取消
            </Button>
            <Button disabled={saving} onClick={() => void save()}>
              {saving ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>添加提供者</DialogTitle>
          <DialogDescription>接入地址和 API Key 都可以稍后在详情里填。</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving) return;
            if (!name.trim()) {
              setError("请填写名称");
              return;
            }
            if (baseUrl.trim() && !/^https?:\/\//.test(baseUrl.trim())) {
              setError("地址需要以 http:// 或 https:// 开头");
              return;
            }
            setSaving(true);
            setError("");
            try {
              const r = await fetchJson<{ provider: ProviderView }>("/api/admin/providers", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  definition: {
                    name: name.trim(),
                    enabled: true,
                    endpoints: baseUrl.trim()
                      ? { llm: { protocol: "anthropic", baseUrl: baseUrl.trim() } }
                      : {},
                  },
                  apiKey: apiKey.trim() || undefined,
                }),
              });
              toast.success("提供者已添加");
              router.push(providerHref(r.provider.id));
            } catch (err) {
              setError(errorText(err));
              setSaving(false);
            }
          }}
        >
          <label className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal">
            <span>
              名称 <span className="font-medium text-destructive">*</span>
            </span>
            <Input
              value={name}
              maxLength={120}
              autoFocus
              placeholder="例如 Anthropic 官方"
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
            />
          </label>
          <label className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal">
            文本接入地址（Anthropic 协议，可稍后填）
            <Input
              value={baseUrl}
              className="font-mono"
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setError("");
              }}
              placeholder="https://api.anthropic.com"
            />
          </label>
          <label className="grid gap-2 text-sm font-medium text-foreground [&>:not(span)]:font-normal">
            API Key（可稍后填，加密保存）
            <Input
              type="password"
              autoComplete="new-password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </label>
          {error && <p className="-mt-2 text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "添加中…" : "添加"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
