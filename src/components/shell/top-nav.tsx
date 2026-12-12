"use client";

import { Coin } from "@/components/icons/coin";
import { Kbd } from "@/components/ui/kbd";
import { navFor, spaceOf } from "@/lib/nav/routes";
import { isAdminView, useMe } from "@/lib/use-me";
import { cn } from "@/lib/utils";
import { Menu, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "./brand-mark";
import { MeMenu } from "./me-menu";
import { ThemeToggle } from "./theme-toggle";
import { PendingBadge, useAdminPending } from "./use-admin-pending";
import { useBalance } from "./use-balance";

/** 顶栏右侧的白底小块(原型 .credit):搜索、积分;按下轻缩到 0.97 */
const PILL =
  "flex h-[34px] items-center gap-2 rounded-sm border border-border bg-card px-3.5 text-[13px] text-foreground shadow-xs transition-[color,background-color,border-color,scale] hover:border-line-hover hover:bg-surface-muted active:scale-[0.97]";

/**
 * 全站顶栏(原型 .topnav,与 PawMaaS 同款):56px、画布色 88% 半透明 + 毛玻璃;
 * 文字标、一级空间(选中白底细阴影)、深浅色按钮、搜索(⌘K)、积分、头像菜单
 */
export function TopNav({
  onSearchAction,
  onOpenMenuAction,
}: {
  onSearchAction: () => void;
  onOpenMenuAction: () => void;
}) {
  const pathname = usePathname();
  const { me } = useMe();
  const current = spaceOf(pathname);
  const balance = useBalance(Boolean(me?.authenticated));
  const pending = useAdminPending(isAdminView(me));

  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center gap-7 border-b border-border bg-background/88 px-7 backdrop-blur-[12px] max-md:gap-2 max-md:px-3">
      <button
        type="button"
        aria-label="打开导航"
        onClick={onOpenMenuAction}
        className="flex size-11 items-center justify-center rounded-sm hover:bg-surface-hover md:hidden"
      >
        <Menu className="size-5" />
      </button>
      <Link href="/" aria-label="Open Web Agents" className="flex shrink-0 items-center">
        <Wordmark />
      </Link>
      <nav aria-label="主导航" className="ml-6 flex gap-1 max-md:hidden">
        {navFor(me).map((s) => (
          <Link
            key={s.key}
            href={s.href}
            aria-current={current === s.key ? "page" : undefined}
            className={cn(
              "flex h-[34px] items-center rounded-sm px-3.5 text-sm font-medium text-ink-secondary transition-[color,background-color,scale] hover:bg-surface-hover hover:text-foreground active:scale-[0.97]",
              current === s.key && "bg-card font-semibold text-foreground shadow-xs hover:bg-card",
            )}
          >
            {s.label}
            {s.key === "admin" && <PendingBadge n={pending} label="个充值订单待确认" />}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-3 max-md:gap-1.5">
        <ThemeToggle className="max-md:hidden" />
        <button
          type="button"
          onClick={onSearchAction}
          aria-label="搜索页面、智能体与会话"
          className={cn(
            PILL,
            "max-md:size-11 max-md:justify-center max-md:border-0 max-md:bg-transparent max-md:p-0",
          )}
        >
          <Search className="size-4" />
          <span className="text-muted-foreground max-md:hidden">搜索</span>
          <Kbd className="max-md:hidden">⌘K</Kbd>
        </button>
        {balance.status === "ok" && (
          <Link href="/account/billing" className={cn(PILL, "max-sm:hidden")} title="积分与套餐">
            <Coin className="size-4" />
            <b className="font-semibold">{balance.available}</b>
            <span className="text-muted-foreground">积分</span>
          </Link>
        )}
        <MeMenu balance={balance} />
      </div>
    </header>
  );
}
