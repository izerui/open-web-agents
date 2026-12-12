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
import {
  agentStatusText,
  PALETTE_AGENT_LIMIT,
  paletteAgents,
  sessionMeta,
  sessionTitle,
} from "./palette-logic";
import {
  EnterHint,
  Highlight,
  PALETTE_COMMAND_CLASS,
  PALETTE_DIALOG_CLASS,
  PALETTE_OVERLAY_CLASS,
  PaletteEsc,
  PaletteFooter,
  PaletteMeta,
} from "./palette-parts";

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
  const searching = query.trim() !== "";

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChangeAction}
      title="搜索"
      description="搜索页面、智能体与会话"
      // DESIGN.md「浮层」:⌘K 面板(PawMaaS 同款)——放大镜 + 输入 + Esc、条目带图标、选中项回车符、底部键盘提示
      className={PALETTE_DIALOG_CLASS}
      overlayClassName={PALETTE_OVERLAY_CLASS}
      commandClassName={PALETTE_COMMAND_CLASS}
      showCloseButton={false}
    >
      <CommandInput
        placeholder="搜索页面、智能体、会话…"
        value={query}
        onValueChange={setQuery}
        trailing={<PaletteEsc />}
      />
      <CommandList>
        <CommandEmpty>没有匹配「{query}」的页面、智能体或会话</CommandEmpty>
        {!searching && (
          <NavigationCommands
            part="操作"
            query={query}
            onSelectedAction={() => onOpenChangeAction(false)}
          />
        )}
        <NavigationCommands
          part="页面"
          query={query}
          onSelectedAction={() => onOpenChangeAction(false)}
        />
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
                  <Highlight text={a.name} query={query} />
                  <PaletteMeta>{agentStatusText(a)}</PaletteMeta>
                  <EnterHint />
                </CommandItem>
              ))}
              {agentList.more && (
                <CommandItem value="智能体 在工作室查看全部" onSelect={() => go("/agents")}>
                  <ArrowRight />
                  <span className="min-w-0 flex-1 truncate">在工作室查看全部</span>
                  <PaletteMeta>共 {agents.length} 个</PaletteMeta>
                  <EnterHint />
                </CommandItem>
              )}
            </CommandGroup>
          </>
        )}
        {sessions.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="会话">
              {(searching ? sessions : sessions.slice(0, PALETTE_AGENT_LIMIT)).map((s) => (
                <CommandItem
                  key={s.id}
                  value={`会话 ${sessionTitle(s)} ${agentName(s.agentId)} ${s.id}`}
                  onSelect={() => go(`/chat?session=${encodeURIComponent(s.id)}`)}
                >
                  <AgentAvatar id={s.agentId} size={20} />
                  <Highlight text={sessionTitle(s)} query={query} />
                  <PaletteMeta>{sessionMeta(s)}</PaletteMeta>
                  <EnterHint />
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
        {/* 输入了搜索词时「操作」排到最后(原型 renderPal 的分组顺序) */}
        {searching && (
          <NavigationCommands
            part="操作"
            query={query}
            onSelectedAction={() => onOpenChangeAction(false)}
          />
        )}
      </CommandList>
      <PaletteFooter />
    </CommandDialog>
  );
}
