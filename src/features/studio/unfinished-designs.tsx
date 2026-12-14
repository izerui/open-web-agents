"use client";

import { AgentAvatar } from "@/components/agent-avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { errorText, fetchJson } from "@/lib/fetch-json";
import { formatTime } from "@/lib/format-time";
import { agentHref } from "@/lib/nav/routes";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { type DesignRecord, designName } from "./studio-model";

/*
 * 工作室「未完成的设计」:用智能体设计器开了头、还没建成智能体的设计。
 * 它们也是「我建的」:做成列表最前面的虚线「草稿」卡(列表视图里是带「草稿」标签的行),
 * 只在「我建的」「全部」里出现。不再是列表上方的一整块 —— 那一块在「分享给我的」里要藏起来,
 * 切页签时整页上下跳(原型 studio.html、DESIGN.md「切列表页签时页签以上不动」)。
 */

const designHref = (r: DesignRecord) => agentHref({ isNew: true, designer: r.id });

/** 删除一份设计(先确认);删完回调 onDeleted 把它从列表里拿掉 */
export function useDeleteDesign(onDeleted: (id: string) => void) {
  const confirm = useConfirm();
  const ask = (r: DesignRecord) =>
    confirm.ask({
      title: `删除设计「${designName(r)}」？`,
      description:
        "和设计器的对话与这份设计草稿都会删掉，不能在界面上恢复。还没建成智能体，不影响任何已有的智能体。",
      confirmLabel: "删除",
      destructive: true,
      onConfirm: async () => {
        try {
          await fetchJson(`/api/sessions/${encodeURIComponent(r.id)}`, { method: "DELETE" });
          onDeleted(r.id);
          toast.success(`已删除设计「${designName(r)}」`);
        } catch (e) {
          toast.error(`删除失败：${errorText(e)}`);
        }
      },
    });
  return { ask, dialog: confirm.dialog };
}

function DeleteButton({ record, onDelete }: { record: DesignRecord; onDelete: () => void }) {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={`删除设计「${designName(record)}」`}
      title="删除这份设计"
      className="relative z-10 size-[34px] text-muted-foreground hover:text-destructive max-md:size-11"
      onClick={onDelete}
    >
      <Trash2 className="size-4" />
    </Button>
  );
}

/** 卡片视图:虚线「草稿」卡,排在网格最前面;整张可点,继续和设计器聊 */
export function DraftCard({
  record,
  onDeleteAction,
}: {
  record: DesignRecord;
  onDeleteAction: () => void;
}) {
  const router = useRouter();
  const href = designHref(record);
  return (
    <article className="group relative flex flex-col gap-2.5 rounded-lg border border-dashed border-line-dashed bg-surface-subtle px-5 pt-5 pb-4 transition-[background-color,border-color,box-shadow] duration-200 hover:border-line-hover hover:bg-card hover:shadow-card">
      <button
        type="button"
        className="absolute inset-0 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-line-strong"
        aria-label={`继续设计 ${designName(record)}`}
        onClick={() => router.push(href)}
      />
      <div className="flex items-start gap-2.5">
        <AgentAvatar id="agent-architect" size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-lg leading-[1.3] font-[650] tracking-[-0.018em] text-ink-secondary">
            {designName(record)}
          </h2>
          <p className="truncate text-xs leading-[1.6] text-muted-foreground">未完成的设计</p>
        </div>
        <DeleteButton record={record} onDelete={onDeleteAction} />
      </div>
      <p className="line-clamp-2 min-h-11 text-sm leading-[1.6] text-ink-tag max-md:text-base">
        {record.draftDescription || <span className="text-muted-foreground">还没有说明</span>}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Badge variant="warning">草稿</Badge>
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3 text-[13px] text-muted-foreground">
        <span>
          {record.runCount > 0 ? (
            <>
              和设计器聊了 <b className="font-semibold text-foreground">{record.runCount}</b> 轮
            </>
          ) : (
            "还没开始聊"
          )}
        </span>
        <span className="tabular-nums">最近 {formatTime(record.lastActiveAt)}</span>
        <span className="relative z-10 ml-auto flex gap-1.5">
          <Button asChild size="sm" className="max-md:h-11">
            <Link href={href}>继续设计</Link>
          </Button>
        </span>
      </div>
    </article>
  );
}

/** 列表视图:带「草稿」标签的一行,列和智能体行对齐 */
export function DraftRow({
  record,
  onDeleteAction,
}: {
  record: DesignRecord;
  onDeleteAction: () => void;
}) {
  const router = useRouter();
  const href = designHref(record);
  return (
    <tr className="border-b border-line-soft last:border-0">
      <td className="px-4 py-3">
        <button
          type="button"
          className="flex w-full min-w-0 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-line-strong"
          onClick={() => router.push(href)}
        >
          <AgentAvatar id="agent-architect" size={32} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{designName(record)}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {record.draftDescription || "还没有说明"}
            </span>
          </span>
        </button>
      </td>
      <td className="px-4 py-3 max-md:hidden">
        <Badge variant="warning">草稿</Badge>
      </td>
      <td className="px-4 py-3 text-muted-foreground max-lg:hidden">未完成的设计</td>
      <td className="px-4 py-3 text-right text-muted-foreground max-md:hidden">—</td>
      <td className="px-4 py-3 text-muted-foreground max-lg:hidden">
        {formatTime(record.lastActiveAt)}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1">
          <Button asChild size="sm" className="max-md:h-11">
            <Link href={href}>继续设计</Link>
          </Button>
          <DeleteButton record={record} onDelete={onDeleteAction} />
        </div>
      </td>
    </tr>
  );
}
