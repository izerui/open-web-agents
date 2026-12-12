"use client";

import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { loginHref } from "@/lib/nav/login-next";
import { meMenuItems } from "@/lib/nav/routes";
import { Coin } from "@/components/icons/coin";
import { initialsOf, isAdminView, useMe } from "@/lib/use-me";
import { Lock, LogIn, LogOut, type LucideIcon, ScrollText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ThemeRow } from "./theme-toggle";
import type { Balance } from "./use-balance";
import { useLogout } from "./use-logout";

const ICONS: Record<string, LucideIcon> = {
  积分与套餐: Coin,
  账号安全: Lock,
  操作日志: ScrollText,
  平台管理: ShieldCheck,
};

/** 顶栏右端的头像菜单:我是谁、积分、账号安全、操作日志、登出(菜单项由 meMenuItems 决定) */
export function MeMenu({ balance }: { balance: Balance }) {
  const { me, loading } = useMe();
  const logout = useLogout();
  // 登录后回到当前页面
  const pathname = usePathname();
  const router = useRouter();

  if (loading) return <Skeleton className="size-8 rounded-full" />;

  const items = meMenuItems(me);
  if (items.length === 1 && items[0]?.href === "/login") {
    return (
      <Link
        href={loginHref(pathname)}
        // 带上查询串(如 /chat?session=…):点的那一刻再读,渲染时用 useSearchParams 得给外壳包一层 Suspense
        onClick={(e) => {
          e.preventDefault();
          router.push(loginHref(pathname + window.location.search));
        }}
        className="flex h-[34px] items-center gap-1.5 rounded-sm px-3 text-sm text-muted-foreground hover:bg-surface-hover hover:text-foreground"
      >
        <LogIn className="size-4" />
        去登录
      </Link>
    );
  }

  const email = me?.user?.email ?? "账号信息未读取到";
  const name = me?.user ? (email.split("@")[0] ?? email) : email;
  const role = isAdminView(me) ? "管理员" : me?.user ? "普通账号" : "—";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="账号菜单"
        className="group/me flex items-center gap-2 rounded-sm py-0.5 pr-0.5 pl-2.5 text-[13px] text-muted-foreground outline-none transition-[scale] active:scale-[0.97] max-md:size-11 max-md:justify-center max-md:p-0"
      >
        <span className="max-w-32 truncate max-md:hidden">{name}</span>
        {/* 头像(原型 .me .face):浅橙底、深橙字、浅橙描边;悬停外圈一道浅色 */}
        <span className="flex size-8 items-center justify-center rounded-full border border-accent-line bg-surface-selected text-xs font-semibold text-primary-hover transition-shadow group-hover/me:shadow-[0_0_0_3px_var(--surface-hover)]">
          {me?.user ? initialsOf(email) : "?"}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-[290px]">
        <DropdownMenuLabel className="px-3 pt-2.5 pb-2 font-normal">
          <div className="truncate font-semibold text-foreground">{name}</div>
          <div className="truncate text-xs text-muted-foreground">{email}</div>
          <Badge variant={isAdminView(me) ? "dark" : "default"} className="mt-1.5">
            {role}
          </Badge>
        </DropdownMenuLabel>
        {/* 原型 .mh2 是头部自己的下边线,线下留 4px:不要分隔线默认的上边距 */}
        <DropdownMenuSeparator className="mt-0" />
        {items.map((item) => {
          if (item.action === "logout") {
            return (
              <div key={item.label}>
                <ThemeRow />
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void logout()}>
                  <LogOut />
                  {item.label}
                </DropdownMenuItem>
              </div>
            );
          }
          const Icon = ICONS[item.label] ?? Coin;
          return (
            <DropdownMenuItem key={item.label} asChild>
              <Link href={item.href ?? "/"}>
                <Icon />
                {item.label}
                {item.href === "/account/billing" && balance.status === "ok" && (
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                    {balance.available}
                  </span>
                )}
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
