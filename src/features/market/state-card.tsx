import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/**
 * 空状态 / 出错卡(原型 explore.html .ex-state、market-detail.html .md-state,PawMaaS .empty 同款):
 * 44px 圆角图标块(出错时浅红底红字)、15px 半粗标题、14px 灰色说明、按钮居中。
 */
export function StateCard({
  icon,
  tone = "muted",
  title,
  text,
  children,
  className,
}: {
  icon: ReactNode;
  tone?: "muted" | "error";
  title: string;
  text: string;
  children?: ReactNode;
  /** 上下留白:首页 py-12,详情页 py-14 */
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-line-soft bg-card px-6 py-12 text-center shadow-card",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "mx-auto mb-3 grid size-11 place-items-center rounded-lg [&_svg]:size-5",
          tone === "error"
            ? "bg-destructive-soft text-destructive"
            : "bg-surface-muted text-muted-foreground",
        )}
      >
        {icon}
      </div>
      <p className="mb-1 font-display text-[15px] font-semibold">{title}</p>
      <p className="mx-auto mb-4 max-w-[420px] text-sm text-muted-foreground">{text}</p>
      {children && <div className="flex flex-wrap justify-center gap-2.5">{children}</div>}
    </div>
  );
}
