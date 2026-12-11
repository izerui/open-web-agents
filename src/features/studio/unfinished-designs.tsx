"use client";

import { AgentAvatar } from "@/components/agent-avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatTime } from "@/lib/format-time";
import { agentHref } from "@/lib/nav/routes";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { type DesignRecord, designName, unfinishedDesigns } from "./studio-model";

/** 收起时显示几条 */
const COLLAPSED = 3;

/**
 * 工作室「未完成的设计」:用智能体设计器开了头、还没建成智能体的设计。
 * 它们没有对应的智能体,不在下面的列表里,也不在对话页(设计智能体和用智能体干活是两回事);
 * 放在这里,点「继续设计」回到新建页接着和设计器聊。没有时整块不显示。
 */
export function UnfinishedDesigns() {
  const [records, setRecords] = useState<DesignRecord[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const confirm = useConfirm();

  useEffect(() => {
    const controller = new AbortController();
    fetchJson<{ sessions?: DesignRecord[] }>("/api/agents/design", { signal: controller.signal })
      .then((d) => setRecords(unfinishedDesigns(d.sessions ?? [])))
      // 只是附加的一块:读不到就不显示,不影响智能体列表
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (!records?.length) return null;
  const shown = expanded ? records : records.slice(0, COLLAPSED);

  const remove = (r: DesignRecord) =>
    confirm.ask({
      title: `删除设计「${designName(r)}」？`,
      description:
        "和设计器的对话与这份设计草稿都会删掉，不能在界面上恢复。还没建成智能体，不影响任何已有的智能体。",
      confirmLabel: "删除",
      destructive: true,
      onConfirm: async () => {
        try {
          await fetchJson(`/api/sessions/${encodeURIComponent(r.id)}`, { method: "DELETE" });
          setRecords((all) => (all ?? []).filter((x) => x.id !== r.id));
          toast.success(`已删除设计「${designName(r)}」`);
        } catch (e) {
          toast.error(`删除失败：${errorText(e)}`);
        }
      },
    });

  return (
    <section
      aria-labelledby="unfinished-designs-title"
      className="mb-[18px] rounded-lg border border-line-soft bg-card shadow-card"
    >
      <header className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 border-b border-line-soft px-5 py-3.5">
        <h2 id="unfinished-designs-title" className="text-[15px] font-semibold">
          未完成的设计
          <span className="ml-1.5 font-medium text-muted-foreground">{records.length}</span>
        </h2>
        <p className="text-[13px] text-muted-foreground">
          用智能体设计器开了头、还没建成的智能体。接着做完，它就会出现在下面的列表里。
        </p>
      </header>
      <ul className="divide-y divide-line-soft">
        {shown.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-5 py-3 max-md:flex-wrap">
            <AgentAvatar id="agent-architect" size={32} />
            <div className="min-w-0 flex-1 max-md:basis-[calc(100%-44px)]">
              <div className="truncate font-semibold">{designName(r)}</div>
              <div className="truncate text-[13px] text-muted-foreground">
                {r.draftDescription ?? "还没有说明"}
              </div>
            </div>
            <div className="shrink-0 text-right text-[13px] text-muted-foreground tabular-nums max-md:ml-11 max-md:w-full max-md:text-left">
              {r.runCount > 0 ? `聊了 ${r.runCount} 轮，` : ""}最近 {formatTime(r.lastActiveAt)}
            </div>
            <div className="flex shrink-0 items-center gap-1.5 max-md:ml-11">
              <Button asChild size="sm" variant="outline" className="max-md:h-11">
                <Link href={agentHref({ isNew: true, designer: r.id })}>继续设计</Link>
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`删除设计「${designName(r)}」`}
                title="删除这份设计"
                className="text-muted-foreground max-md:size-11"
                onClick={() => remove(r)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {records.length > COLLAPSED && (
        <div className="border-t border-line-soft px-5 py-2">
          <button
            type="button"
            className="h-8 text-[13px] text-muted-foreground hover:text-foreground max-md:h-11"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "收起" : `展开全部（共 ${records.length} 个）`}
          </button>
        </div>
      )}
      {confirm.dialog}
    </section>
  );
}
