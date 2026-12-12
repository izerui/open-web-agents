"use client";

import { CommandGroup, CommandItem, CommandSeparator } from "@/components/ui/command";
import { requestClientNavigation } from "@/lib/client-navigation";
import { type PaletteEntry, paletteEntries } from "@/lib/nav/routes";
import { useMe } from "@/lib/use-me";
import { usePathname, useRouter } from "next/navigation";
import { EnterHint, Highlight, PaletteMeta } from "./palette-parts";

/** 没输入时每组只列前几条(原型 renderPal:slice(0, 6)),输入后全部交给面板过滤 */
const IDLE_LIMIT = 6;

/**
 * ⌘K 里的「操作」与「页面」两组(原型 #palette)。页面清单来自 paletteEntries(按角色过滤),
 * 全站外壳的面板和对话页自己的面板共用这一份,不会一边多一边少。
 * part 只画其中一组:全站面板没输入时按 操作 → 页面 → 智能体 → 会话 排,输入后按 页面 → 智能体 → 会话 → 操作 排。
 */
export function NavigationCommands({
  onSelectedAction,
  query = "",
  part,
}: {
  onSelectedAction: () => void;
  /** 当前输入,用来给命中的字标色 */
  query?: string;
  part?: PaletteEntry["group"];
}) {
  const router = useRouter();
  const { me } = useMe();
  const pathname = usePathname();
  // 对话页自己的命令面板已有「新会话」(直接打开选智能体的弹层),这里不再重复一条跳转
  const onChat = pathname === "/chat";
  const groups = new Map<string, PaletteEntry[]>();
  for (const e of paletteEntries(me)) {
    if (onChat && e.href.startsWith("/chat?new=")) continue;
    if (part && e.group !== part) continue;
    groups.set(e.group, [...(groups.get(e.group) ?? []), e]);
  }
  const idle = !query.trim();
  return [...groups].map(([heading, items], index) => (
    <div key={heading}>
      {index > 0 && <CommandSeparator />}
      <CommandGroup heading={heading}>
        {(idle ? items.slice(0, IDLE_LIMIT) : items).map((item) => (
          <CommandItem
            key={item.href}
            value={`${heading} ${item.label} ${item.keywords} ${item.href}`}
            onSelect={() => {
              if (!requestClientNavigation(item.href)) return;
              onSelectedAction();
              router.push(item.href);
            }}
          >
            <item.icon />
            <Highlight text={item.label} query={query} />
            <PaletteMeta>{item.meta}</PaletteMeta>
            <EnterHint />
          </CommandItem>
        ))}
      </CommandGroup>
    </div>
  ));
}
