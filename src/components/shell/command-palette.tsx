"use client";

import { AgentAvatar } from "@/components/agent-avatar";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { requestClientNavigation } from "@/lib/client-navigation";
import { fetchJson } from "@/lib/fetch-json";
import { agentHref } from "@/lib/nav/routes";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NavigationCommands } from "./nav-commands";
import { agentStatusText, paletteAgents, sessionMeta, sessionTitle } from "./palette-logic";

type AgentLite = {
  id: string;
  name: string;
  icon?: string | null;
  publishedVersion?: number | null;
  hasUnpublishedChanges?: boolean;
  /** false = 不是自己的(分享给我的、管理员看到的别人的) */
  isOwner?: boolean;
  /** 上架的智能体被直接分享给了我 */
  sharedWithMe?: boolean;
  /** false = 只有市场使用权,不是「我的」智能体 */
  canRead?: boolean;
};
type SessionLite = {
  id: string;
  title?: string | null;
  agentId: string;
  createdAt?: number;
  runCount?: number;
};

/**
 * 全站 ⌘K:页面、我的智能体、最近会话。
 * 智能体和会话在面板打开时才拉 —— 大多数页面一整天都不会按 ⌘K,没必要每次换页都请求。
 */
export function CommandPalette({
  open,
  onOpenChangeAction,
}: {
  open: boolean;
  onOpenChangeAction: (open: boolean) => void;
}) {
  const router = useRouter();
  const [agents, setAgents] = useState<AgentLite[]>([]);
  const [sessions, setSessions] = useState<SessionLite[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    setQuery("");
    let alive = true;
    void fetchJson<{ agents?: AgentLite[] }>("/api/agents")
      // 与工作室同一口径:能改的、内置的、分享给我的;市场上别人的不列
      .then(
        (d) =>
          alive &&
          setAgents(
            (d.agents ?? []).filter(
              (a) => a.canRead !== false || a.sharedWithMe === true || a.id === "default",
            ),
          ),
      )
      .catch(() => alive && setAgents([]));
    void fetchJson<{ sessions?: SessionLite[] }>("/api/sessions")
      .then((d) => alive && setSessions((d.sessions ?? []).slice(0, 8)))
      .catch(() => alive && setSessions([]));
    return () => {
      alive = false;
    };
  }, [open]);

  const go = (href: string) => {
    if (!requestClientNavigation(href)) return;
    onOpenChangeAction(false);
    router.push(href);
  };
  const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const agentList = paletteAgents(agents, query);

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChangeAction}
      title="搜索"
      description="搜索页面、智能体与会话"
      // DESIGN.md「浮层」:⌘K 面板 640px 宽、距顶 120px、输入 56px 高 16px 字、条目 40px 高
      className="top-[120px] translate-y-0 sm:max-w-[640px]"
      commandClassName="**:data-[slot=command-input-wrapper]:h-14 **:data-[slot=command-input-wrapper]:px-5 [&_[cmdk-input]]:h-14 [&_[cmdk-input]]:text-base [&_[cmdk-item]]:h-10 [&_[cmdk-item]]:rounded-md [&_[cmdk-item]]:px-3 [&_[cmdk-group]]:px-1.5"
    >
      <CommandInput placeholder="搜索页面、智能体、会话…" value={query} onValueChange={setQuery} />
      <CommandList>
        <CommandEmpty>没有匹配的页面、智能体或会话</CommandEmpty>
        <NavigationCommands onSelectedAction={() => onOpenChangeAction(false)} />
        {agents.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="智能体">
              {agentList.shown.map((a) => (
                <CommandItem
                  key={a.id}
                  value={`智能体 ${a.name} ${a.id}`}
                  onSelect={() => go(agentHref({ id: a.id }))}
                >
                  <AgentAvatar id={a.id} icon={a.icon} size={20} />
                  <span className="truncate">{a.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {agentStatusText(a)}
                  </span>
                </CommandItem>
              ))}
              {agentList.more && (
                <CommandItem value="智能体 在工作室查看全部" onSelect={() => go("/agents")}>
                  <ArrowRight className="text-muted-foreground" />
                  <span>在工作室查看全部</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    共 {agents.length} 个
                  </span>
                </CommandItem>
              )}
            </CommandGroup>
          </>
        )}
        {sessions.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="最近会话">
              {sessions.map((s) => (
                <CommandItem
                  key={s.id}
                  value={`会话 ${sessionTitle(s)} ${agentName(s.agentId)} ${s.id}`}
                  onSelect={() => go(`/chat?session=${encodeURIComponent(s.id)}`)}
                >
                  <AgentAvatar id={s.agentId} size={20} />
                  <span className="truncate">{sessionTitle(s)}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {sessionMeta(s)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
