"use client";

import { SlideIndicator } from "@/components/motion/slide-indicator";
import { AppShell } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { hrefWithTab, tabFrom } from "./tab-param";

/*
 * 平台管理六页共用的骨架与小部件(原型 prototype/admin-*.html 与 assets/owa.css)。
 * 只用设计令牌对应的 Tailwind 类,不新增令牌。
 */

/** 页面:AppShell 管理侧栏 + 大标题(24px 600)+ 说明 + 右侧操作 + 页签 */
export function AdminPage({
  title,
  subtitle,
  actions,
  tabs,
  back,
  children,
}: {
  /** 标题上方的返回链接(详情页) */
  back?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AppShell side="admin">
      {/* 宽屏:铺满主区(原型 .main 28px 34px),不再限宽居中 */}
      <div className="w-full px-[34px] pt-7 pb-12 max-md:px-4 max-md:pt-5">
        {back && <div className="mb-4">{back}</div>}
        <header className="mb-[18px] flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-80">
            <h1 className="text-2xl leading-tight font-semibold">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {/* 页头右侧的按钮统一 36px(原型 .ph .btn) */}
          {actions && (
            <div className="flex flex-wrap items-center gap-2 [&_[data-slot=button]]:h-9 [&_[data-slot=button]]:px-3">
              {actions}
            </div>
          )}
        </header>
        {tabs}
        {children}
      </div>
    </AppShell>
  );
}

/** 页签与地址 ?tab= 同步:刷新、书签、旧地址重定向都落在对的页签 */
export function useTabParam<T extends string>(allowed: readonly T[], fallback: T) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const tab = tabFrom(params.get("tab"), allowed, fallback);
  const setTab = useCallback(
    (next: T) => router.replace(hrefWithTab(pathname, params.toString(), next, fallback)),
    [router, pathname, params, fallback],
  );
  return [tab, setTab] as const;
}

export type TabItem<T extends string> = { value: T; label: string; badge?: ReactNode };

/** 线型页签(原型 .tabs):主色选中线滑到当前页 */
export function AdminTabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <nav aria-label={label} className="owa-tabs mb-3">
      {items.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            aria-current={on ? "page" : undefined}
            onClick={() => onChange(t.value)}
          >
            {t.label}
            {t.badge}
          </button>
        );
      })}
      <SlideIndicator kind="ink" memoKey={`admin-tabs:${label}`} />
    </nav>
  );
}

/** 灰底分段(原型 .seg):同一列表的筛选;白色滑块滑到选中项 */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <fieldset aria-label={label} className={cn("owa-seg min-w-0", className)}>
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(it.value)}
            className="max-md:h-9"
          >
            {it.label}
          </button>
        );
      })}
      <SlideIndicator kind="thumb" memoKey={`admin-seg:${label}`} />
    </fieldset>
  );
}

/** 表格外框:白卡片(12px 圆角、浅边、卡片阴影),窄屏时表格在卡片内部横向滚动(页面本身不溢出) */
export function TableCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg border border-line-soft bg-card shadow-card",
        className,
      )}
    >
      {/* relative:表格里的 sr-only(绝对定位)以滚动容器为包含块,不会撑出页面横向滚动 */}
      <div className="relative overflow-x-auto">{children}</div>
    </div>
  );
}

/**
 * 表格单元样式(原型 .tb,与 PawMaaS 列表同一套):表头 40px 高、12px 500 次要色、下边线;
 * 单元 42px 高、上下 8px、左右 8px(首尾列 16px)、浅分割线。整行悬停、选中见 owa-tb(globals.css)。
 */
export const TH =
  "h-10 border-b border-border bg-card px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground first:pl-4 last:pr-4";
export const TD = "h-[42px] border-t border-line-soft px-2 py-2 align-middle first:pl-4 last:pr-4";

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="owa-fade-in px-6 py-12 text-center">
      <p className="text-[15px] font-semibold">{title}</p>
      {children && (
        <p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">{children}</p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** 数字卡(原型 .stat):几张挨着放时连成一条读数带(globals.css .owa-stat) */
export function Stat({
  label,
  value,
  hint,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "owa-stat min-w-0 rounded-lg border border-line-soft bg-card px-5 py-4 shadow-card",
        className,
      )}
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate text-[26px] leading-[1.35] font-semibold tabular-nums">
        {value}
      </div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

/**
 * 右侧详情抽屉(原型 .drawer):顶栏下方贴右,不遮住左侧列表 —— 选另一行时抽屉内容直接切换。
 * Esc 关闭;打开时把焦点移进抽屉。
 */
export function AdminDrawer({
  label,
  head,
  onClose,
  children,
  testId,
}: {
  testId?: string;
  label: string;
  head: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      data-testid={testId}
      className="owa-drawer-in fixed top-14 right-0 bottom-0 z-30 flex w-[440px] max-w-full flex-col border-l border-line-soft bg-card shadow-pop outline-none"
    >
      <div className="flex items-center gap-3 border-b border-line-soft pt-4 pr-4 pb-3.5 pl-5">
        <div className="min-w-0 flex-1">{head}</div>
        <Button variant="ghost" size="icon" aria-label="关闭详情" onClick={onClose}>
          <X />
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pt-4 pb-6">{children}</div>
    </aside>
  );
}

/** 抽屉里的一段(原型 .dsec) */
export function DrawerSection({
  title,
  desc,
  children,
  tone,
}: {
  title: ReactNode;
  desc?: ReactNode;
  children?: ReactNode;
  tone?: "danger";
}) {
  return (
    <section className="rounded-md border border-line-soft px-4 py-3.5">
      <h3 className={cn("text-sm font-semibold", tone === "danger" && "text-destructive")}>
        {title}
      </h3>
      {desc && <p className="mt-1 mb-2 text-xs leading-relaxed text-muted-foreground">{desc}</p>}
      {children}
    </section>
  );
}

/** 圆形首字母头像(原型 .aa-face) */
export function Initial({ text, size = 28 }: { text: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size > 30 ? 16 : 12 }}
      className="grid shrink-0 place-items-center rounded-full bg-face font-semibold text-ink-secondary"
    >
      {text.slice(0, 1).toUpperCase()}
    </span>
  );
}
