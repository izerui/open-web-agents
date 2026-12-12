"use client";

import { THEME_EVENT, type ThemePref, getThemePref, setThemePref, toggleTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * 顶栏的深浅色按钮(原型 .owa-theme-btn):浅色时显示月亮、深色时显示太阳,图标转着换;
 * 点一下从按钮处圆形扩散到整页。「跟随系统」在账号菜单里选(ThemeRow)。
 */
export function ThemeToggle({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => toggleTheme(e.currentTarget)}
      aria-label="切换深浅色"
      title="切换深浅色（账号菜单里可选跟随系统）"
      className={cn(
        "relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground",
        className,
      )}
    >
      <span className="absolute inset-0 grid place-items-center [transition:rotate_.4s_var(--ease-out-soft),scale_.4s_var(--ease-out-soft),opacity_.3s] rotate-90 scale-40 opacity-0 dark:rotate-0 dark:scale-100 dark:opacity-100">
        <Sun className="size-[18px]" />
      </span>
      <span className="absolute inset-0 grid place-items-center [transition:rotate_.4s_var(--ease-out-soft),scale_.4s_var(--ease-out-soft),opacity_.3s] dark:-rotate-90 dark:scale-40 dark:opacity-0">
        <Moon className="size-[17px]" />
      </span>
    </button>
  );
}

const PREFS: [ThemePref, string][] = [
  ["system", "跟随系统"],
  ["light", "浅色"],
  ["dark", "深色"],
];

/** 账号菜单里的「外观」一行(原型 .owa-theme-row):跟随系统 / 浅色 / 深色 */
export function ThemeRow() {
  const [pref, setPref] = useState<ThemePref>("system");
  useEffect(() => {
    const sync = () => setPref(getThemePref());
    sync();
    document.addEventListener(THEME_EVENT, sync);
    return () => document.removeEventListener(THEME_EVENT, sync);
  }, []);
  return (
    <div className="flex items-center justify-between gap-2.5 py-1.5 pr-1.5 pl-3 text-sm">
      <span>外观</span>
      <fieldset aria-label="外观" className="owa-seg">
        {PREFS.map(([v, n]) => (
          <button
            key={v}
            type="button"
            aria-pressed={pref === v}
            onClick={(e) => {
              setPref(v);
              setThemePref(v, e.currentTarget);
            }}
            className="h-[26px]! px-2.5! text-xs!"
          >
            {n}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
