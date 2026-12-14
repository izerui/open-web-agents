"use client";

import { AppShell } from "@/components/shell/app-shell";
import type { SideKind } from "@/components/shell/side-nav";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * 开发者 / 账户空间的页面框架(原型 .main + .ph):左侧栏 + 衬线大标题 + 说明 + 右侧操作。
 *
 * 直接用 AppShell,不经过 SpaceShell —— SpaceShell 只是阶段 1 的过渡包装,
 * 管理页(阶段 7)和构建页(阶段 5)换完后会删掉。
 */
export function SpacePage({
  side,
  title,
  subtitle,
  actions,
  width = "wide",
  tableInset = 22,
  children,
}: {
  side: SideKind;
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  /** narrow:单个表单页(账号安全) */
  width?: "wide" | "narrow";
  /** 卡片里表格首末列的左右内边距(原型行内写的 padding;运行记录是 20,其余 22) */
  tableInset?: 20 | 22;
  children: React.ReactNode;
}) {
  return (
    <AppShell side={side}>
      <div
        className={cn(
          // 宽屏(与原型、maas 一致):铺满主区,左右各 34px,不再限宽居中;narrow 只给单列表单用
          "w-full px-[34px] pt-7 pb-7 max-md:px-4 max-md:pt-5",
          width === "narrow" && "max-w-3xl",
          TABLE_INSET[tableInset],
        )}
      >
        <header className="mb-[18px] flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-72">
            <h1 className="text-2xl leading-[1.2] font-semibold">{title}</h1>
            {subtitle && (
              <p className="mt-1.5 text-sm text-muted-foreground max-md:text-base">{subtitle}</p>
            )}
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2 [&_[data-slot=button]]:h-9 [&_[data-slot=button]]:px-3">
              {actions}
            </div>
          )}
        </header>
        {children}
      </div>
    </AppShell>
  );
}

/*
 * 开发者、账户页的表格首末列:原型在 th/td 上行内写 padding 22px(运行记录 20px),
 * 比 globals.css .owa-tb 的 16px 宽。.owa-tb 不在 layer 里,这里要 ! 才盖得过;窄屏回到 16px。
 * 只作用在 SpacePage 里 —— 同一批组件在管理页(SpaceShell)里仍是 16px,与管理原型一致。
 */
// 只管表格自己的行(> thead/tbody/tfoot > tr > 格),不碰嵌在格子里的子表和跨列的展开格
const TABLE_INSET = {
  22: "md:[&_.owa-tb:not(td_.owa-tb)>*>tr>:not([colspan]):first-child]:pl-[22px]! md:[&_.owa-tb:not(td_.owa-tb)>*>tr>:not([colspan]):last-child]:pr-[22px]!",
  20: "md:[&_.owa-tb:not(td_.owa-tb)>*>tr>:not([colspan]):first-child]:pl-5! md:[&_.owa-tb:not(td_.owa-tb)>*>tr>:not([colspan]):last-child]:pr-5!",
} as const;

/** 原型 .banner:页内说明条 */
export function Banner({
  tone = "info",
  icon,
  children,
  className,
}: {
  tone?: "info" | "warn" | "ok";
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        // 原型 .banner:图标和文字垂直居中(align-items:center)
        "mb-4 flex items-center gap-3 rounded-md px-4 py-3 text-sm leading-relaxed max-md:text-base",
        tone === "info" && "bg-surface-panel text-ink-secondary",
        tone === "warn" && "bg-warning-soft text-warning-text",
        tone === "ok" && "bg-success-soft text-success-text",
        className,
      )}
    >
      {icon && <span className="shrink-0 [&>svg]:size-[18px]">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** 原型 .stat:统计卡 */
export function StatCard({
  label,
  value,
  hint,
  children,
  testId,
  compact = false,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  children?: React.ReactNode;
  testId?: string;
  /**
   * 平台页一排五张时小一号(原型 admin-ops .op-stats:标签 12px、数字 24px、说明在数字下 2px);
   * 默认是个人页的样子(原型 account-usage / account-billing:标签 13px、数字 26px,上 4px 下 2px)
   */
  compact?: boolean;
}) {
  return (
    // 统计格(原型 .stat):几张挨着放时连成一条读数带(globals.css .owa-stat,PawMaaS .readout)
    <div className="owa-stat min-w-0 rounded-lg border border-line-soft bg-card px-5 py-4 shadow-card">
      <dt className={cn("text-muted-foreground", compact ? "text-xs" : "text-[13px]")}>{label}</dt>
      <dd
        data-testid={testId}
        className={cn(
          "break-all leading-[1.35] font-semibold tabular-nums",
          compact ? "mt-0.5 text-2xl" : "mt-1 mb-0.5 text-[26px]",
        )}
      >
        {value}
      </dd>
      {children}
      {hint && <dd className={cn("text-xs text-muted-foreground", compact && "mt-0.5")}>{hint}</dd>}
    </div>
  );
}

/** 原型卡片标题行(.dk-sech / .ab-sech) */
export function CardHead({
  title,
  meta,
  actions,
  bold = false,
  tight = false,
}: {
  title: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  /** 原型 .ab-sech h3 / .au-card h3 没设字重,浏览器默认粗体 700;.dk-sech h3 是 600 */
  bold?: boolean;
  /** 原型 .ab-sech:下边距 10px(.dk-sech 是 12px) */
  tight?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 px-[22px] pt-[18px] max-md:px-4",
        tight ? "pb-2.5" : "pb-3",
      )}
    >
      <h2 className={cn("text-base", bold ? "font-bold" : "font-semibold")}>{title}</h2>
      {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** 原型 .empty-state */
export function EmptyState({
  title,
  children,
  action,
  icon,
  tone = "default",
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  /** 原型 .empty-state .ei:标题上方 44px 的图标块(lucide 图标,20px) */
  icon?: React.ReactNode;
  /** error:图标块用错误色(原型 .ei.err) */
  tone?: "default" | "error";
}) {
  return (
    <div className="owa-fade-in px-6 py-12 text-center">
      {icon && (
        <div
          aria-hidden
          className={cn(
            "mx-auto mb-3 grid size-11 place-items-center rounded-lg [&>svg]:size-5",
            tone === "error"
              ? "bg-destructive-soft text-destructive"
              : "bg-surface-muted text-muted-foreground",
          )}
        >
          {icon}
        </div>
      )}
      <p className="mb-1.5 text-[15px] font-semibold text-foreground">{title}</p>
      {children && <p className="mb-4 text-sm text-muted-foreground">{children}</p>}
      {action && <div className="flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** 原型 table.tb 的单元格样式;横向放不下时在卡片内滚动,页面本身不横向溢出 */
export const tb = {
  wrap: "overflow-x-auto",
  table: "w-full border-collapse text-sm",
  th: "border-b border-border px-3 py-[9px] text-left text-[12.5px] font-medium whitespace-nowrap text-muted-foreground",
  td: "border-b border-line-soft px-3 py-[11px] align-middle",
  /* 首末列的实际左右内边距由 SpacePage 统一给(见 TABLE_INSET);在别处(管理页)是 .owa-tb 的 16px */
  first: "pl-[22px] max-md:pl-4",
  last: "pr-[22px] max-md:pr-4",
  num: "tabular-nums whitespace-nowrap",
  right: "text-right",
  /* 可点行、选中行的底色由 globals.css 的 .owa-tb 统一给(与 maas 列表同一套:悬停、按下、聚焦、选中) */
  clickRow: "cursor-pointer",
  selRow: "owa-sel",
} as const;

const SKEL_W = [58, 72, 46, 64, 38, 52];

/** 原型 OWA.skel.table:列表重新加载时按表格版式画的占位灰条,结果到了直接替换 */
export function SkeletonTable({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <table className="owa-tb w-full border-collapse" aria-busy="true" aria-label="正在加载">
      <tbody>
        {Array.from({ length: rows }, (_, r) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 占位行没有身份
          <tr key={r}>
            {Array.from({ length: cols }, (_, c) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 占位格没有身份
              <td key={c}>
                <Skeleton
                  className="block h-2.5"
                  style={{ width: `${SKEL_W[(r + c) % SKEL_W.length]}%` }}
                />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
