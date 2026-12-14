"use client";

// 发布阶段:上线清单(A8,由现有 release-status 驱动)、发布、版本列表(快照 / 对比 / 载入草稿 / 回滚与设为发布版)、
// 分享(公开、按账号或组定向分享 A15、遗留授权撤销)、申请上架(A13)、删除智能体。
// 发布的前后端约束不变:评测全过、有差异才能发布;回滚与设为发布版只需确认,不受评测限制。

import { useConfirm } from "@/components/confirm-dialog";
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
import { Textarea } from "@/components/ui/textarea";
import { notifyAgentCatalogChanged } from "@/lib/agent-catalog";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatTime } from "@/lib/format-time";
import type { SnapshotChange } from "@/lib/modules/agent/domain/snapshot-diff";
import { MARKET_CATEGORIES } from "@/lib/modules/market/domain/catalog";
import { cn } from "@/lib/utils";
import {
  Check,
  Eye,
  Loader2,
  Lock,
  RefreshCw,
  Store,
  Trash2,
  TriangleAlert,
  User,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  type EvalSummary,
  type LaunchTarget,
  type Stage,
  launchChecklist,
  versionEvalText,
} from "./build-model";
import { useDeleteAgent } from "./delete-agent";
import { DiffCounts, DiffList } from "./diff-view";
import {
  type ListingState,
  fetchListingRequest,
  listingView,
  submitListingRequest,
  unlistFromMarket,
  withdrawListingRequest,
} from "./listing-request";
import { Banner, CodeBlock, Seg, StageTitle, SubHead, Tag, TextButton } from "./ui";
import type { VersionMeta } from "./use-build-data";

/** 一条分享:把上架的智能体推给某个账号或组 */
interface Grant {
  id: string;
  principalType: "user" | "group";
  principalId: string;
  label?: string | null;
}

interface Group {
  id: string;
  name: string;
  memberCount?: number;
}

const BUILT_IN = ["default", "agent-architect"];

export function PublishStage({
  agentId,
  agentName,
  ready,
  filled,
  caseCount,
  draftEval,
  versions,
  versionEvals,
  publishedVersion,
  hasUnpublishedChanges,
  changeCount,
  keyCount,
  saving,
  canManage,
  listed,
  marketVersion,
  beforePublish,
  onPublished,
  onRestored,
  onChanged,
  onRecheck,
  goStage,
  onFix,
}: {
  agentId: string | null;
  agentName: string;
  ready: boolean;
  filled: number;
  caseCount: number;
  draftEval: EvalSummary | null;
  versions: VersionMeta[] | null;
  versionEvals: Record<string, EvalSummary>;
  publishedVersion: number | null;
  hasUnpublishedChanges: boolean;
  changeCount: number | null;
  keyCount: number;
  saving: boolean;
  /** 所有者或管理员:分享、上架、删除 */
  canManage: boolean;
  listed: boolean;
  /** 市场上的版本(上架审核通过的那一版) */
  marketVersion?: number | null;
  beforePublish: () => Promise<boolean>;
  onPublished: (version: number) => void;
  onRestored: () => void;
  onChanged: () => void;
  onRecheck: () => void;
  goStage: (s: Stage) => void;
  /** 「去修复」:跳到评测并请设计器修复 */
  onFix: () => void;
}) {
  const confirm = useConfirm();
  const del = useDeleteAgent(agentId, agentName);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [justPublished, setJustPublished] = useState<number | null>(null);
  const [listing, setListing] = useState<ListingState>({ kind: "loading" });
  const pendingVersion =
    listing.kind === "ok" && listing.request?.status === "pending" ? listing.request.version : null;
  const [reveal, setReveal] = useState(0);
  const [diff, setDiff] = useState<{
    title: string;
    sub?: string;
    changes: SnapshotChange[];
  } | null>(null);
  const [snapshot, setSnapshot] = useState<{
    title: string;
    body: string;
    version: number;
    note?: string;
  } | null>(null);
  const base = agentId ? `/api/agents/${encodeURIComponent(agentId)}` : "";
  const next = (versions?.[0]?.version ?? 0) + 1;

  // 清单逐项出现(重新检查时重来一遍)
  const [round, setRound] = useState(0);
  useEffect(() => {
    void round;
    setReveal(0);
    let n = 0;
    const t = setInterval(() => {
      n += 1;
      setReveal(n);
      if (n >= 5) clearInterval(t);
    }, 180);
    return () => clearInterval(t);
  }, [round]);

  const c = launchChecklist({
    ready,
    filled,
    caseCount,
    draftEval,
    publishedVersion,
    nextVersion: next,
    hasUnpublishedChanges,
    changeCount,
    justPublished,
    keyCount,
    saving,
  });

  async function post(key: string, url: string, body: unknown) {
    setBusy(key);
    try {
      return await fetchJson<{ version?: VersionMeta }>(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if (!(await beforePublish())) {
      toast.error("档案里还有没保存的修改（或暂停了保存），先处理好再发布");
      return;
    }
    try {
      const r = await post("publish", `${base}/versions`, { note: note.trim() || undefined });
      const v = r.version?.version ?? next;
      toast.success(`已发布 v${v}`);
      setNote("");
      setJustPublished(v);
      notifyAgentCatalogChanged();
      onPublished(v);
    } catch (e) {
      toast.error(`发布失败：${errorText(e)}`);
    }
  }

  async function compare(from: string, to: string, title: string, sub?: string) {
    try {
      const d = await fetchJson<{ changes: SnapshotChange[] }>(
        `${base}/versions/diff?from=${from}&to=${to}`,
      );
      setDiff({ title, sub, changes: d.changes });
    } catch (e) {
      toast.error(`对比失败：${errorText(e)}`);
    }
  }

  async function showSnapshot(v: number, note?: string) {
    try {
      const d = await fetchJson<{
        version: { config: unknown; name?: string; description?: string };
      }>(`${base}/versions/${v}`);
      setSnapshot({
        title: `v${v} 快照`,
        body: JSON.stringify(d.version, null, 2),
        version: v,
        note,
      });
    } catch (e) {
      toast.error(`读取快照失败：${errorText(e)}`);
    }
  }

  function go(to: LaunchTarget) {
    if (to === "fix") onFix();
    else if (to === "diff" && publishedVersion !== null)
      void compare(String(publishedVersion), "draft", `草稿与 v${publishedVersion} 的差异`);
    else if (to !== "diff") goStage(to);
  }

  if (!agentId) {
    return (
      <div>
        <StageTitle title="上线清单" />
        <Banner>填好名称和提示词、草稿自动建好后就能评测和发布。</Banner>
      </div>
    );
  }

  return (
    <div>
      <StageTitle
        title="上线清单"
        desc={`${c.readyCount}/5 项已就绪。不满足的项就地去处理。`}
        right={
          <TextButton
            onClick={() => {
              onRecheck();
              setRound((r) => r + 1);
            }}
          >
            <RefreshCw />
            重新检查
          </TextButton>
        }
      />
      {justPublished !== null && (
        <div className="rise-in mb-[18px] flex items-center gap-4 rounded-lg border border-success-line bg-success-surface px-5 py-[18px] max-md:flex-wrap">
          <span className="grid size-[46px] shrink-0 place-items-center rounded-full bg-success text-primary-foreground motion-safe:animate-[owa-pop_.5s_ease-out]">
            <Check className="size-6" strokeWidth={2.6} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-display font-semibold text-[22px]">v{justPublished} 已发布</div>
            <div className="text-sm text-muted-foreground">
              调用方和其他使用者从现在起使用 v{justPublished}
              ；进行中的会话不受影响。下一步：签一个只给本智能体用的 Key。
            </div>
          </div>
          <Button onClick={() => goStage("access")}>去接入</Button>
        </div>
      )}
      <div className="max-w-[720px]">
        {c.items.map((it, i) => {
          const shown = i < reveal;
          return (
            <div
              key={it.key}
              className="flex items-start gap-4 border-b border-line-soft px-1 py-4 max-md:gap-3"
            >
              <span
                className={cn(
                  "mt-px grid size-7 shrink-0 place-items-center rounded-full border-[1.5px] border-line-dashed transition-all duration-300",
                  shown && it.ok && "border-success bg-success text-primary-foreground",
                  shown && !it.ok && "border-warning-line bg-warning-soft text-warning-text",
                )}
              >
                {!shown ? (
                  <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                ) : it.ok ? (
                  <Check
                    className="size-[15px] motion-safe:animate-[owa-pop_.35s_ease-out]"
                    strokeWidth={2.6}
                  />
                ) : (
                  <TriangleAlert className="size-3.5 motion-safe:animate-[owa-pop_.35s_ease-out]" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div
                  className={cn("text-base font-semibold", shown && it.ok && "text-success-text")}
                >
                  {it.title}
                </div>
                <div className="mt-0.5 text-sm text-muted-foreground">{it.detail}</div>
                {it.key === "publish" && justPublished === null && shown && (
                  <div className="mt-2.5">
                    <div className="flex items-start gap-2.5 max-md:flex-col max-md:items-stretch">
                      <div className="min-w-0 flex-1">
                        <Textarea
                          aria-label="版本说明"
                          rows={2}
                          maxLength={512}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="版本说明（可选，最多 512 字）"
                          className="min-h-16 resize-y"
                        />
                        <div className="mt-1 text-right text-xs text-muted-foreground">
                          {note.length}/512
                        </div>
                      </div>
                      <Button
                        disabled={!c.canPublish || busy !== null}
                        onClick={() => void publish()}
                      >
                        {busy === "publish" && <Loader2 className="animate-spin" />}
                        {busy === "publish" ? "发布中" : `发布为 v${next}`}
                      </Button>
                    </div>
                    {c.publishHint && (
                      <div className="text-xs text-muted-foreground">{c.publishHint}</div>
                    )}
                  </div>
                )}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                {shown && !it.ok && it.action && (
                  <Button size="sm" onClick={() => go(it.action?.to ?? "orch")}>
                    {it.action.label}
                  </Button>
                )}
                {shown && it.ok && it.alt && (
                  <Button size="sm" variant="outline" onClick={() => go(it.alt?.to ?? "orch")}>
                    {it.alt.label}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-[26px] mb-2 text-[15px] font-semibold">
        版本（{versions?.length ?? 0}）
      </div>
      <p className="mt-0 mb-1.5 text-xs text-muted-foreground">
        {listed && marketVersion != null
          ? `市场和分享入口当前使用 v${marketVersion}。`
          : "当前没有可供市场用户使用的版本。"}
        发布新版后，提交上架审核，通过后市场才会换版。
      </p>
      {versions === null && <p className="text-sm text-muted-foreground">载入中…</p>}
      {versions?.length === 0 && (
        <p className="text-sm text-muted-foreground">还没有版本。发布后在这里出现。</p>
      )}
      {versions?.map((v, i) => {
        const current = v.version === publishedVersion;
        const ev = versionEvals[v.version];
        return (
          <div
            key={v.version}
            className="flex flex-wrap items-center gap-3 border-b border-line-soft px-1 py-3 text-sm"
          >
            <span className="w-9 font-display text-base font-semibold">v{v.version}</span>
            {current && <Tag tone="ok">当前发布版</Tag>}
            {pendingVersion === v.version && <Tag tone="warn">等待市场审核</Tag>}
            {listed && marketVersion === v.version ? (
              <Tag tone="ok">市场正在使用</Tag>
            ) : !current && pendingVersion !== v.version ? (
              <Tag line>历史</Tag>
            ) : null}
            <Tag line className={ev?.state === "passed" ? "text-success-text" : undefined}>
              <span data-testid="version-eval">{versionEvalText(ev)}</span>
            </Tag>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {v.note || "（无说明）"}
            </span>
            <span className="text-xs text-muted-foreground">{formatTime(v.createdAt)}</span>
            <div className="-mt-1 flex w-full flex-wrap gap-0.5 pl-12 max-md:pl-0 [&_button:disabled]:bg-transparent [&_button:disabled]:text-muted-foreground [&_button:disabled]:opacity-85">
              <TextButton onClick={() => void showSnapshot(v.version, v.note)}>
                <Eye />
                查看快照
              </TextButton>
              <TextButton
                onClick={() =>
                  void compare(String(v.version), "draft", `v${v.version} 与当前草稿的差异`, v.note)
                }
              >
                对比草稿
              </TextButton>
              <TextButton
                disabled={i === versions.length - 1 || v.version <= 1}
                title={v.version <= 1 ? "这是第一个版本" : undefined}
                onClick={() =>
                  void compare(
                    String(v.version - 1),
                    String(v.version),
                    `v${v.version} 与 v${v.version - 1} 的差异`,
                    v.note,
                  )
                }
              >
                对比上一版
              </TextButton>
              <TextButton
                disabled={busy !== null || saving}
                title={saving ? "草稿正在保存，稍后再载入" : "用这一版的内容覆盖草稿"}
                onClick={() =>
                  confirm.ask({
                    title: `用 v${v.version} 覆盖草稿？`,
                    description: "当前草稿会被这一版的内容替换；已发布的版本不受影响。",
                    confirmLabel: "载入草稿",
                    onConfirm: async () => {
                      try {
                        await post(
                          `restore-${v.version}`,
                          `${base}/versions/${v.version}/restore`,
                          {},
                        );
                        toast.success(`已把 v${v.version} 载入草稿`);
                        onRestored();
                      } catch (e) {
                        toast.error(errorText(e));
                      }
                    },
                  })
                }
              >
                载入草稿
              </TextButton>
              {!current && (
                <TextButton
                  disabled={busy !== null}
                  onClick={() =>
                    confirm.ask({
                      title:
                        publishedVersion !== null && v.version < publishedVersion
                          ? `回滚到 v${v.version}？`
                          : `把 v${v.version} 设为发布版？`,
                      description: `当前发布版将切换到 v${v.version}。市场和分享入口仍以管理员审核通过的版本为准。`,
                      confirmLabel:
                        publishedVersion !== null && v.version < publishedVersion
                          ? "回滚"
                          : "设为发布版",
                      onConfirm: async () => {
                        try {
                          await post(
                            `activate-${v.version}`,
                            `${base}/versions/${v.version}/activate`,
                            {},
                          );
                          toast.success(`已切换到 v${v.version}`);
                          notifyAgentCatalogChanged();
                          onChanged();
                        } catch (e) {
                          toast.error(errorText(e));
                        }
                      },
                    })
                  }
                >
                  {publishedVersion !== null && v.version < publishedVersion
                    ? "回滚到此版"
                    : "设为发布版"}
                </TextButton>
              )}
            </div>
          </div>
        );
      })}

      <div className="mt-[26px] mb-2 text-[15px] font-semibold">分享与上架</div>
      {canManage ? (
        <SharePanel
          agentId={agentId}
          listing={listing}
          setListing={setListing}
          publishedVersion={publishedVersion}
          listed={listed}
          marketVersion={marketVersion}
          onListingChanged={() => {
            notifyAgentCatalogChanged();
            onChanged();
          }}
          onDelete={del.ask}
          deletable={!BUILT_IN.includes(agentId)}
        />
      ) : (
        <Banner icon={<Lock />}>这个智能体不归你管。分享、上架与删除只有所有者能操作。</Banner>
      )}

      <Dialog open={diff !== null} onOpenChange={(o) => !o && setDiff(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{diff?.title}</DialogTitle>
            {diff?.sub && <DialogDescription>{diff.sub}</DialogDescription>}
          </DialogHeader>
          {diff && <DiffCounts changes={diff.changes} />}
          {diff && <DiffList changes={diff.changes} />}
          <DialogFooter>
            <Button onClick={() => setDiff(null)}>好的</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={snapshot !== null} onOpenChange={(o) => !o && setSnapshot(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{snapshot?.title}</DialogTitle>
            <DialogDescription>这一版发布时的完整配置，只读。</DialogDescription>
          </DialogHeader>
          <CodeBlock className="max-h-[60dvh] whitespace-pre-wrap [overflow-wrap:anywhere]">
            {snapshot?.body}
          </CodeBlock>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                const s = snapshot;
                if (!s) return;
                setSnapshot(null);
                void compare(String(s.version), "draft", `v${s.version} 与当前草稿的差异`, s.note);
              }}
            >
              对比草稿
            </Button>
            <Button onClick={() => setSnapshot(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirm.dialog}
      {del.dialog}
    </div>
  );
}

function SharePanel({
  agentId,
  listing,
  setListing,
  publishedVersion,
  listed,
  marketVersion,
  onListingChanged,
  onDelete,
  deletable,
}: {
  agentId: string;
  listing: ListingState;
  setListing: (state: ListingState) => void;
  publishedVersion: number | null;
  listed: boolean;
  marketVersion?: number | null;
  /** 自己下架后:刷新上架状态 */
  onListingChanged: () => void;
  onDelete: () => void;
  deletable: boolean;
}) {
  const confirm = useConfirm();
  const base = `/api/agents/${encodeURIComponent(agentId)}`;
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [kind, setKind] = useState<"user" | "group">("user");
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [listNote, setListNote] = useState("");
  const [listCategory, setListCategory] = useState("");
  const [listError, setListError] = useState("");

  const reload = useCallback(async () => {
    try {
      const d = await fetchJson<{ grants: Grant[] }>(`${base}/share`);
      setGrants(d.grants);
    } catch (e) {
      setGrants([]);
      setMsg(`分享设置加载失败：${errorText(e)}`);
    }
  }, [base]);

  useEffect(() => {
    void reload();
    void fetchJson<{ groups: Group[] }>("/api/groups").then(
      (d) => setGroups(d.groups),
      () => setGroups([]),
    );
    let active = true;
    setListing({ kind: "loading" });
    void fetchListingRequest(agentId).then((state) => {
      if (active) setListing(state);
    });
    return () => {
      active = false;
    };
  }, [reload, agentId, setListing]);

  const targeted = grants ?? [];
  // 分享是把上架的智能体直接推给对方:没上架(或没有审核通过的版本)不能分享
  const canShare = listed && marketVersion != null;
  const lv = listingView({ state: listing, publishedVersion, listed, marketVersion });

  async function share(target: string) {
    setBusy(true);
    setMsg("");
    try {
      await fetchJson(`${base}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      await reload();
      return true;
    } catch (e) {
      setMsg(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function withdraw() {
    if (listing.kind !== "ok" || listing.request?.status !== "pending") return;
    const requestId = listing.request.id;
    confirm.ask({
      title: "撤回这条申请？",
      description: "管理员那边不再显示它。改好后可以重新提交。",
      confirmLabel: "撤回申请",
      onConfirm: async () => {
        const r = await withdrawListingRequest(agentId, requestId).catch((e) => ({
          ok: false as const,
          message: errorText(e),
        }));
        if (r.ok) {
          toast.success("已撤回申请");
          setListing({ kind: "ok", request: r.request });
        } else {
          toast.error(r.message);
          void fetchListingRequest(agentId).then(setListing);
        }
      },
    });
  }

  function unlist() {
    confirm.ask({
      title: "从市场下架？",
      description:
        "市场里不再显示它，分享给别人的也随之失效，别人不能再用它发起新对话。待审核的更新申请会一并撤回。重新上架要再提交申请、经管理员审核。",
      confirmLabel: "下架",
      destructive: true,
      onConfirm: async () => {
        const r = await unlistFromMarket(agentId).catch((e) => ({
          ok: false as const,
          message: errorText(e),
        }));
        if (r.ok) toast.success("已从市场下架");
        else toast.error(r.message);
        void fetchListingRequest(agentId).then(setListing);
        onListingChanged();
      },
    });
  }

  function revoke(g: Grant, what: string) {
    confirm.ask({
      title: `取消${what}？`,
      description: "对方的列表里不再显示它。它仍在市场上，对方还能在市场里找到。",
      confirmLabel: "取消分享",
      destructive: true,
      onConfirm: async () => {
        try {
          await fetchJson(`${base}/share?grantId=${encodeURIComponent(g.id)}`, {
            method: "DELETE",
          });
          await reload();
        } catch (e) {
          setMsg(`取消失败：${errorText(e)}`);
        }
      },
    });
  }

  return (
    <>
      <div className="mb-2.5 overflow-hidden rounded-md border border-border">
        <div className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 text-sm">
          <Store className="size-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="font-medium">{lv.update ? "更新市场版本" : "申请上架市场"}</div>
            <div
              className={cn(
                "text-xs text-muted-foreground",
                lv.tone === "bad" && "text-destructive",
                lv.tone === "warn" && "text-warning-text",
                lv.tone === "ok" && "text-success-text",
              )}
            >
              {lv.text}
            </div>
            {lv.canSubmit && (
              <div className="mt-1.5 flex max-w-xl flex-wrap gap-2">
                <NativeSelect
                  aria-label="申请上架到的类别"
                  aria-invalid={listError ? true : undefined}
                  // 原型 .b-lst-form select.inp:160×34、13px
                  className="h-[34px] w-40 text-[13px]"
                  value={listCategory}
                  onChange={(e) => {
                    setListCategory(e.target.value);
                    setListError("");
                  }}
                >
                  <option value="">{lv.update ? "类别不变" : "选择类别"}</option>
                  {MARKET_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
                <Input
                  aria-label="上架申请备注"
                  className="h-[34px] min-w-48 flex-1 md:text-[13px]"
                  value={listNote}
                  maxLength={500}
                  onChange={(e) => setListNote(e.target.value)}
                  placeholder="给审核的管理员留句话（可选）"
                />
              </div>
            )}
            {lv.canSubmit && listError && (
              <p className="mt-1 text-[13px] text-destructive" aria-live="assertive">
                {listError}
              </p>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={!lv.canSubmit || busy}
            onClick={async () => {
              if (!listCategory && !lv.update)
                return setListError("先选一个类别，管理员审核时默认上架到这里");
              setBusy(true);
              const r = await submitListingRequest(agentId, {
                note: listNote,
                category: listCategory || undefined,
              }).catch((e) => ({
                ok: false as const,
                message: errorText(e),
              }));
              setBusy(false);
              if (r.ok) {
                toast.success(
                  lv.update
                    ? "已提交更新审核，通过后市场才会更新"
                    : "已提交上架申请，等待管理员审核",
                );
                setListNote("");
                setListCategory("");
                setListing({ kind: "ok", request: r.request });
              } else {
                toast.error(r.message);
                void fetchListingRequest(agentId).then(setListing);
              }
            }}
          >
            {lv.button}
          </Button>
          {lv.canWithdraw && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={withdraw}>
              撤回申请
            </Button>
          )}
          {lv.canUnlist && (
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={busy}
              onClick={unlist}
            >
              从市场下架
            </Button>
          )}
        </div>
      </div>

      <SubHead
        right={
          <span className="text-xs text-muted-foreground">
            把上架的智能体直接推给对方，对方不用去市场里找；能用、能克隆，看不到定义
          </span>
        }
      >
        分享给账号或组
      </SubHead>
      <form
        className="mb-2 flex flex-wrap items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const t = who.trim();
          if (!t) return setMsg(kind === "user" ? "填写对方的账号邮箱" : "选择一个组");
          const ok = await share(kind === "group" ? `group:${t}` : t);
          if (ok) {
            setWho("");
            toast.success("已分享");
          }
        }}
      >
        <Seg
          ariaLabel="分享对象类型"
          options={[
            ["user", "账号"],
            ["group", "组"],
          ]}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setWho("");
          }}
        />
        {kind === "user" ? (
          <Input
            aria-label="分享对象"
            className="min-w-48 flex-1"
            value={who}
            onChange={(e) => setWho(e.target.value)}
            placeholder="账号邮箱，如 wanglei@example.com"
          />
        ) : (
          <NativeSelect
            aria-label="选择组"
            className="min-w-48 flex-1"
            value={who}
            onChange={(e) => setWho(e.target.value)}
          >
            <option value="">{groups.length ? "选择组" : "还没有你建的组"}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
                {g.memberCount !== undefined ? `，${g.memberCount} 人` : ""}
              </option>
            ))}
          </NativeSelect>
        )}
        <Button type="submit" size="sm" disabled={busy || !canShare}>
          分享
        </Button>
      </form>
      {!canShare && (
        <p className="mt-0 mb-2 text-[13px] text-muted-foreground">
          上架到市场后才能分享。想给团队里的人用，先在上面申请上架。
        </p>
      )}
      {msg && <p className="mt-0 mb-2 text-[13px] text-destructive">{msg}</p>}
      <div className="overflow-hidden rounded-md border border-border">
        {grants === null ? (
          <div className="px-3 py-2.5 text-sm text-muted-foreground">载入中…</div>
        ) : targeted.length === 0 ? (
          <div className="px-3 py-2.5 text-sm text-muted-foreground">还没有分享给谁</div>
        ) : (
          targeted.map((g) => {
            const name = g.label ?? g.principalId;
            const what =
              g.principalType === "group" ? `对组「${name}」的分享` : `对 ${name} 的分享`;
            return (
              <div
                key={g.id}
                className="flex items-center gap-2.5 border-b border-line-soft px-3 py-2.5 text-sm last:border-0"
              >
                {g.principalType === "group" ? (
                  <Users className="size-4" />
                ) : (
                  <User className="size-4" />
                )}
                <span className="min-w-0 truncate">
                  {g.principalType === "group" ? `${name}（组）` : name}
                </span>
                {!canShare && <Tag>下架中，暂不可用</Tag>}
                <TextButton className="ml-auto" disabled={busy} onClick={() => revoke(g, what)}>
                  取消分享
                </TextButton>
              </div>
            );
          })
        )}
      </div>

      {deletable && (
        <div className="mt-[22px] rounded-lg border border-error-line bg-error-surface px-[18px] py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <b className="text-destructive">删除智能体</b>
              <div className="text-sm text-muted-foreground">
                接口调用、分享、绑定的 Key 都会失效；历史运行与计费记录保留；界面上无法撤销。
              </div>
            </div>
            <Button size="sm" variant="destructive" onClick={onDelete}>
              <Trash2 />
              删除智能体
            </Button>
          </div>
        </div>
      )}
      {confirm.dialog}
    </>
  );
}
