"use client";

// 只读的使用视图:不是所有者的人(市场上架的、分享给我的、平台内置的)打开智能体页时看到的。
// 只有使用所需的信息(模型、开场建议、接口契约),看不到提示词、技能与资料;能直接用,上架的能克隆。
// 克隆规则(只能克隆已上架的,取舍 3):不满足时按钮禁用并写明原因,可点时先确认再克隆。

import { AgentAvatar } from "@/components/agent-avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { cloneDoneText } from "@/features/market/market-actions";
import { cloneAgent } from "@/features/studio/clone-agent";
import { errorText } from "@/lib/fetch-json";
import { agentHref } from "@/lib/nav/routes";
import { Copy, Lock, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { canCloneAgent, fromMarket, ownerLabel, shareModeText } from "./build-model";
import { Banner, CodeBlock } from "./ui";
import type { BuildAgent } from "./use-build-data";

/** 克隆入口:能不能克隆、为什么不能、点了先确认 */
export function useClone(
  agent: {
    id: string;
    name: string;
    marketListed?: boolean;
    publishedVersion?: number | null;
  } | null,
) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const rule = agent ? canCloneAgent(agent) : { ok: false as const, reason: "" };
  return {
    busy,
    can: rule.ok,
    reason: rule.ok ? "" : rule.reason,
    dialog: confirm.dialog,
    clone: () => {
      if (!agent || !rule.ok) return;
      confirm.ask({
        title: `克隆「${agent.name}」？`,
        description:
          "按市场上审核通过的那一版复制一份到你名下（连同那一版的资料），成为你的新智能体草稿；配置里的密钥和回调地址不会带过来。",
        confirmLabel: "克隆",
        onConfirm: async () => {
          setBusy(true);
          try {
            const copy = await cloneAgent(agent.id);
            toast.success(cloneDoneText(undefined, copy.name, copy.variablesToFill));
            router.push(agentHref({ id: copy.id }));
          } catch (e) {
            toast.error(`克隆失败：${errorText(e)}`);
          } finally {
            setBusy(false);
          }
        },
      });
    },
  };
}

export function ReadonlyView({ agent }: { agent: BuildAgent }) {
  const clone = useClone(agent);
  const { publishedVersion } = agent;
  const market = fromMarket(agent);
  return (
    <div className="flex min-h-0 flex-1 gap-4 p-4 max-lg:flex-col max-lg:overflow-y-auto max-md:p-3">
      <div className="flex w-[380px] shrink-0 flex-col gap-3 max-lg:w-full">
        <div className="rounded-lg border border-line-soft bg-card shadow-card px-5 py-[18px]">
          <div className="flex items-center gap-3">
            <AgentAvatar id={agent.id} icon={agent.icon} size={48} />
            <div className="min-w-0">
              <div className="truncate font-display text-xl font-semibold">{agent.name}</div>
              <div className="text-[13px] text-muted-foreground">{shareModeText(agent)}，只读</div>
            </div>
          </div>
          {agent.description && (
            <p className="my-3 text-sm text-muted-foreground">{agent.description}</p>
          )}
          <dl className="m-0 mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
            <dt className="text-muted-foreground">所有者</dt>
            <dd className="m-0">{ownerLabel(agent)}</dd>
            <dt className="text-muted-foreground">来源</dt>
            <dd className="m-0">
              {shareModeText({ ...agent, ownerName: null, author: null })}，只读
            </dd>
          </dl>
          <Banner icon={<Lock />} className="mt-3 mb-3 text-[13px]">
            {market
              ? "这是市场上架的智能体，你可以直接使用，看不到它的提示词、技能和资料。"
              : "这是平台内置的智能体，所有账号都能直接使用。"}
            {clone.can ? "想按自己的需要改，就克隆一份。" : ""}
          </Banner>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={clone.busy || !clone.can}
              title={clone.reason || undefined}
              onClick={clone.clone}
            >
              <Copy />
              克隆一份来改
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/chat?agent=${encodeURIComponent(agent.id)}`}>
                <MessageSquare />
                在对话里使用
              </Link>
            </Button>
          </div>
          {!clone.can && (
            <p className="mt-2 mb-0 text-[13px] text-muted-foreground">{clone.reason}</p>
          )}
          {clone.dialog}
        </div>
        <div className="rounded-lg border border-line-soft bg-card shadow-card px-5 py-[18px] text-sm">
          <div className="text-[13px] text-muted-foreground">发布状态</div>
          <div className="mt-1">{publishedVersion ? `已发布 v${publishedVersion}` : "未发布"}</div>
          <div className="mt-2.5 text-[13px] text-muted-foreground">你能用的版本</div>
          <div className="mt-1">
            {market && publishedVersion
              ? `市场版本 v${publishedVersion}（作者之后没审核的修改你看不到）`
              : publishedVersion
                ? `发布版 v${publishedVersion}`
                : "草稿"}
          </div>
        </div>
      </div>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-line-soft bg-card shadow-card max-lg:min-h-[480px]">
        <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-[18px] py-3">
          <span className="text-sm font-medium">使用信息</span>
          <span className="text-[13px] text-muted-foreground">
            模型、开场建议与接口契约；提示词、技能和资料不对使用者开放
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-6 py-5 max-md:px-4">
          <CodeBlock className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {JSON.stringify(
              { name: agent.name, id: agent.id, description: agent.description, ...agent.config },
              null,
              2,
            )}
          </CodeBlock>
        </div>
      </section>
    </div>
  );
}
