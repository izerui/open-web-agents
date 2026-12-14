"use client";

import { AgentAvatar } from "@/components/agent-avatar";
import { SlideIndicator } from "@/components/motion/slide-indicator";
import { AppShell } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AGENT_CATALOG_CHANGED, notifyAgentCatalogChanged } from "@/lib/agent-catalog";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { agentHref } from "@/lib/nav/routes";
import { useProgressive } from "@/lib/use-progressive";
import { cn } from "@/lib/utils";
import { LayoutGrid, List, Plus, Search, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AgentCard, AgentTable } from "./agent-card";
import { NewAgentDialog } from "./new-agent-dialog";
import {
  type DesignRecord,
  type NewMode,
  type StudioAgent,
  type StudioTab,
  filterStudio,
  studioAgents,
  studioCounts,
  studioKind,
  unfinishedDesigns,
} from "./studio-model";
import { DraftCard, DraftRow, useDeleteDesign } from "./unfinished-designs";

const TABS: readonly [StudioTab, string][] = [
  ["mine", "我建的"],
  ["shared", "分享给我的"],
  ["all", "全部"],
];
const VIEW_KEY = "owa:studio-view";

/** 原型 .st-state:白卡、56px 上下留白、居中;标题 15px 600,说明 14px 灰字最宽 460px */
function StateBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-line-soft bg-card shadow-card px-6 py-14 text-center">
      {children}
    </div>
  );
}

/** 原型 .st-state .ei:44px 灰底图标块 */
function StateIcon({ icon: Icon }: { icon: typeof Search }) {
  return (
    <div className="mb-3 grid size-11 place-items-center rounded-lg bg-surface-muted text-muted-foreground">
      <Icon className="size-5" aria-hidden="true" />
    </div>
  );
}
const STATE_TITLE = "mb-1 font-display text-[15px] font-semibold";
const STATE_TEXT = "mx-auto mb-4 max-w-[460px] text-sm text-muted-foreground";

/** 原型 .st-skel:和卡片同框,里面是浅灰扫光条(.owa-skel) */
function SkeletonCard() {
  const bar = "owa-skel block rounded-xs";
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-line-soft bg-card shadow-card px-5 pt-5 pb-4">
      <div className="flex items-center gap-2.5">
        <i className={cn(bar, "size-12 rounded-full")} />
        <div className="flex-1">
          <i className={cn(bar, "h-4 w-1/2")} />
          <i className={cn(bar, "mt-2 h-3 w-[35%]")} />
        </div>
      </div>
      <i className={cn(bar, "h-3.5")} />
      <i className={cn(bar, "h-3.5 w-[70%]")} />
      <i className={cn(bar, "h-[22px] w-[55%]")} />
    </div>
  );
}

/**
 * 工作室 · 我的智能体(/agents)。
 * initialNew:从 /agents/new 进来时自动打开新建弹层(关闭后回到 /agents)。
 */
export function StudioView({
  initialNew = false,
  initialMode = "ai",
  initialDesc = "",
}: {
  initialNew?: boolean;
  initialMode?: NewMode;
  initialDesc?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [agents, setAgents] = useState<StudioAgent[] | null>(null);
  /** 未完成的设计:和智能体一起取、一起出现,不会晚一拍插进来把列表往下推;读不到就当没有 */
  const [designs, setDesigns] = useState<DesignRecord[]>([]);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  /** 加载完才定默认页签(建过智能体或有未完成的设计时停在「我建的」,否则「全部」);之前不选中,滑块不会先落一个再挪 */
  const [tab, setTab] = useState<StudioTab | null>(null);
  const [q, setQ] = useState("");
  const [view, setView] = useState<"card" | "list">("card");
  const [newOpen, setNewOpen] = useState(initialNew);
  const [deleting, setDeleting] = useState<StudioAgent | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(VIEW_KEY);
    if (saved === "list" || saved === "card") setView(saved);
  }, []);

  const reload = useCallback(() => setReloadTick((n) => n + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadTick 是显式的重新加载信号
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    const { signal } = controller;
    Promise.all([
      fetchJson<{ agents?: StudioAgent[] }>("/api/agents", { signal }),
      fetchJson<{ sessions?: DesignRecord[] }>("/api/agents/design", { signal }).then(
        (d) => unfinishedDesigns(d.sessions ?? []),
        () => null,
      ),
    ])
      .then(([d, ds]) => {
        const list = studioAgents(d.agents ?? []);
        setAgents(list);
        if (ds) setDesigns(ds);
        setTab(
          (cur) =>
            cur ??
            (list.some((a) => studioKind(a) === "mine") || (ds?.length ?? 0) > 0 ? "mine" : "all"),
        );
      })
      .catch((e: unknown) => {
        if (!signal.aborted) setError(errorText(e));
      });
    return () => controller.abort();
  }, [reloadTick]);

  // 别处(⌘K、其他标签页里的构建页)建了或删了智能体时跟着刷新
  useEffect(() => {
    window.addEventListener(AGENT_CATALOG_CHANGED, reload);
    return () => window.removeEventListener(AGENT_CATALOG_CHANGED, reload);
  }, [reload]);

  // 未完成的设计也是「我建的」:算进「我建的」「全部」的数字
  const counts = useMemo(() => {
    const c = studioCounts(agents ?? []);
    return { mine: c.mine + designs.length, shared: c.shared, all: c.all + designs.length };
  }, [agents, designs]);
  const shownTab = tab ?? "all";
  const shown = useMemo(() => filterStudio(agents ?? [], shownTab, q), [agents, shownTab, q]);
  const shownDesigns = useMemo(() => {
    if (shownTab === "shared") return [];
    const k = q.trim().toLowerCase();
    if (!k) return designs;
    return designs.filter((r) =>
      `${r.draftName ?? ""} ${r.title ?? ""} ${r.draftDescription ?? ""}`.toLowerCase().includes(k),
    );
  }, [designs, shownTab, q]);
  // 长列表分批画:卡片先画 24 张、列表先画 50 行(一屏多一点),快滚到底再接着画;切页签、搜索、换视图从头来
  const batch = useProgressive(shown.length, `${shownTab}|${q}|${view}`, view === "card" ? 24 : 50);
  const shownNow = batch.count < shown.length ? shown.slice(0, batch.count) : shown;
  const deleteDesign = useDeleteDesign((id) => setDesigns((all) => all.filter((r) => r.id !== id)));

  /** 切页签:只换下面的结果(淡入一次);已经滚过工具条的,平滑回到工具条从头看 */
  // 工具条吸顶后自身位置恒在顶上,用它前面一个不吸顶的零高度标记算原始位置
  const toolsHomeRef = useRef<HTMLDivElement>(null);
  /** 用户自己切过页签之后才淡入;第一次数据到达定默认页签时直接出现(motion.md「第一次打开」) */
  const [switched, setSwitched] = useState(false);
  function changeTab(next: StudioTab) {
    if (next === tab) return;
    setTab(next);
    setSwitched(true);
    const mark = toolsHomeRef.current;
    const scroller = mark?.closest("#main-content");
    if (!mark || !scroller) return;
    const past = mark.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (past < 0) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      scroller.scrollTo({ top: scroller.scrollTop + past, behavior: smooth ? "smooth" : "auto" });
    }
  }
  const takenIds = useMemo(() => (agents ?? []).map((a) => a.id), [agents]);

  function changeView(next: "card" | "list") {
    setView(next);
    window.localStorage.setItem(VIEW_KEY, next);
  }

  function setNew(open: boolean) {
    setNewOpen(open);
    // /agents/new 只是「打开弹层」的入口;关掉后回到列表地址,刷新页面不会又弹出来
    if (!open && pathname === "/agents/new") router.replace("/agents");
  }

  // 不能改的(分享给我的、平台内置的)同样进它的页面:那里是只读的使用视图,能用、能克隆
  function open(agent: StudioAgent) {
    router.push(agentHref({ id: agent.id }));
  }

  /** 软删除:接口调用、分享随之失效;历史会话与运行记录保留(与 Builder 同一个接口) */
  async function confirmDelete() {
    const target = deleting;
    if (!target) return;
    setDeleteBusy(true);
    try {
      await fetchJson(`/api/agents/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      toast.success(`已删除「${target.name}」`);
      setDeleting(null);
      setAgents((list) => list?.filter((a) => a.id !== target.id) ?? list);
      notifyAgentCatalogChanged();
    } catch (e) {
      toast.error(`删除失败：${errorText(e)}`);
    } finally {
      setDeleteBusy(false);
    }
  }

  const newButton = (
    <Button onClick={() => setNew(true)} className="max-md:h-11">
      <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
      新建智能体
    </Button>
  );

  let body: React.ReactNode;
  if (error && !agents) {
    body = (
      <StateBox>
        <StateIcon icon={TriangleAlert} />
        <p className={STATE_TITLE}>智能体列表加载失败</p>
        <p className={STATE_TEXT}>{error}</p>
        <Button variant="outline" onClick={reload}>
          重试
        </Button>
      </StateBox>
    );
  } else if (!agents) {
    body = (
      <>
        <p className="mb-3 flex items-center gap-2.5 text-muted-foreground" aria-live="polite">
          <Spinner aria-hidden="true" />
          正在加载智能体…
        </p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(380px,100%),1fr))] gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 占位骨架没有身份
            <SkeletonCard key={i} />
          ))}
        </div>
      </>
    );
  } else if (agents.length === 0 && designs.length === 0) {
    body = (
      <StateBox>
        <AgentAvatar id="agent-architect" size={56} className="mb-3.5" />
        <p className={STATE_TITLE}>还没有智能体</p>
        <p className={STATE_TEXT}>
          说清规则，智能体设计器帮你配好模型、工具、知识和评测；也可以先去探索里克隆一个现成的。
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          {newButton}
          <Button asChild variant="outline" className="max-md:h-11">
            <Link href="/">去探索看看</Link>
          </Button>
        </div>
      </StateBox>
    );
  } else if (shown.length === 0 && shownDesigns.length === 0) {
    const searching = q.trim() !== "";
    body = (
      <StateBox>
        <StateIcon icon={searching ? Search : Users} />
        <p className={STATE_TITLE}>
          {searching
            ? "没有匹配的智能体"
            : shownTab === "shared"
              ? "还没有人分享智能体给你"
              : "这里还没有智能体"}
        </p>
        <p className={STATE_TEXT}>
          {searching
            ? `没有名称、ID 或描述包含「${q.trim()}」的智能体。`
            : shownTab === "shared"
              ? "别人把智能体分享给你后，会出现在这里。"
              : "新建一个，或者从市场克隆一个现成的。"}
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          {searching && (
            <Button variant="outline" onClick={() => setQ("")} className="max-md:h-11">
              清除搜索
            </Button>
          )}
          {newButton}
        </div>
      </StateBox>
    );
  } else if (view === "card") {
    body = (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(380px,100%),1fr))] gap-4">
        {shownDesigns.map((r) => (
          <DraftCard key={r.id} record={r} onDeleteAction={() => deleteDesign.ask(r)} />
        ))}
        {shownNow.map((a) => (
          <AgentCard key={a.id} agent={a} onOpenAction={open} onDeleteAction={setDeleting} />
        ))}
      </div>
    );
  } else {
    body = (
      <AgentTable
        agents={shownNow}
        onOpenAction={open}
        onDeleteAction={setDeleting}
        leading={shownDesigns.map((r) => (
          <DraftRow key={r.id} record={r} onDeleteAction={() => deleteDesign.ask(r)} />
        ))}
      />
    );
  }

  return (
    <AppShell>
      {/* 宽屏:铺满主区(原型 .st-wrap 34px 56px),不再限 1440 */}
      <div className="owa-stable-gutter w-full px-4 pt-6 pb-16 md:px-14 md:pt-[34px]">
        <header className="mb-[22px] flex flex-wrap items-end gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] leading-[1.2] font-[650] tracking-[-0.018em] md:text-[36px]">
              我的智能体
            </h1>
            <p className="mt-1.5 text-[15px] text-muted-foreground max-md:text-base">
              {/* 固定一句,不随加载变(数字都在页签上),加载前后不换行不跳 */}
              我建的和分享给我的，都在这里。点开就是构建页，改动自动保存。
            </p>
          </div>
          <div className="ml-auto">{newButton}</div>
        </header>

        {/* 工具条吸顶(原型 studio .st-tools):往下滚时页签、搜索、显示方式一直在顶上 */}
        <div ref={toolsHomeRef} aria-hidden />
        <div className="sticky top-0 z-10 -mt-2.5 mb-2 flex flex-wrap items-center gap-2.5 bg-background py-2.5">
          <Tabs value={tab ?? ""} onValueChange={(v) => changeTab(v as StudioTab)}>
            <TabsList variant="segment" aria-label="智能体分组">
              {TABS.map(([key, label]) => (
                <TabsTrigger key={key} value={key} className="gap-1! max-md:h-10">
                  {label}
                  {/* 加载前用「—」占住数字的位置,加载完页签宽度不变 */}
                  <span className="inline-block min-w-[2ch] text-left font-medium text-muted-foreground tabular-nums">
                    {agents ? counts[key] : "—"}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="relative order-last w-full md:order-none md:ml-auto md:w-[280px]">
            <Search
              className="pointer-events-none absolute top-2.5 left-3 size-[18px] text-muted-foreground max-md:top-[13px]"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索名称、ID 或描述"
              aria-label="搜索智能体"
              className="pl-[38px] max-md:h-11 [&::-webkit-search-cancel-button]:hidden"
            />
          </div>
          <fieldset className="owa-seg max-md:ml-auto">
            <legend className="sr-only">显示方式</legend>
            {(
              [
                ["card", LayoutGrid, "卡片"],
                ["list", List, "列表"],
              ] as const
            ).map(([key, Icon, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                aria-label={label}
                title={label}
                onClick={() => changeView(key)}
                className="w-10 px-0! max-md:h-10"
              >
                <Icon className="size-4" aria-hidden="true" />
              </button>
            ))}
            <SlideIndicator kind="thumb" memoKey="studio-view" />
          </fieldset>
        </div>

        {error && agents && (
          <p className="mb-3 text-sm text-destructive" aria-live="assertive">
            刷新失败：{error}
            <button type="button" className="ml-2 underline" onClick={reload}>
              重试
            </button>
          </p>
        )}
        {/* 切页签只换这里:按页签重新挂载,整块淡入 0.16 秒(motion.md「切换列表页签」) */}
        <div
          key={shownTab}
          className={cn(switched && "motion-safe:animate-[owa-fade_.16s_ease-out]")}
        >
          {body}
          {/* 还没画完时的哨兵:快滚到它时接着画下一批 */}
          {!batch.done && <div ref={batch.sentinelRef} aria-hidden className="h-px" />}
        </div>
        {deleteDesign.dialog}
      </div>

      <NewAgentDialog
        open={newOpen}
        onOpenChangeAction={setNew}
        initialMode={initialMode}
        initialDesc={initialDesc}
        takenIds={takenIds}
      />
      <Dialog open={!!deleting} onOpenChange={(v) => !v && !deleteBusy && setDeleting(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogTitle>删除「{deleting?.name}」？</DialogTitle>
          <DialogDescription asChild>
            <div className="text-sm text-foreground">
              <p className="mb-2">删除后立即生效：</p>
              <ul className="mb-2.5 list-disc pl-[18px] leading-[1.8]">
                <li>通过 API 的接口调用会失败</li>
                <li>
                  分享和公开会失效
                  {deleting?.marketListed ? "，市场上也会下架" : ""}
                </li>
                <li>绑定到它的 API Key 会调不通</li>
              </ul>
              <p className="text-muted-foreground">
                历史会话、运行记录和计费记录会保留。此操作不能在界面上撤销。
              </p>
            </div>
          </DialogDescription>
          <DialogFooter className="flex-row justify-end gap-2">
            <Button variant="outline" disabled={deleteBusy} onClick={() => setDeleting(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={deleteBusy}
              onClick={() => void confirmDelete()}
            >
              {deleteBusy ? "正在删除…" : "删除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
