"use client";

import { cn } from "@/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** 外壳在主区右边留的位置(AppShell 里的 #owa-dock) */
export const DOCK_SLOT_ID = "owa-dock";

/**
 * 常驻详情栏(maas 调用日志、令牌页的右栏同款):列表在左、详情在右并排,从顶栏下通到底,
 * 左侧一条细线分开;把主区挤窄,不盖住列表。1680 宽以下 380px,更宽时用 width。
 * 手机上没有并排的地方,铺满整屏显示,关掉回到列表。Esc 关闭;打开时焦点移进来。
 */
export function DockedPane({
  label,
  width = 440,
  onClose,
  testId,
  floating = false,
  children,
}: {
  /** 浮在内容上的抽屉(构建页这类本身已分好几栏的页面,原型仍用抽屉) */
  floating?: boolean;
  label: string;
  width?: number;
  onClose: () => void;
  testId?: string;
  children: ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => setSlot(document.getElementById(DOCK_SLOT_ID)), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const pane = (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      data-testid={testId}
      style={{ "--dw": `${width}px` } as React.CSSProperties}
      className={cn(
        "flex min-h-0 shrink-0 flex-col border-l border-line-soft bg-card outline-none",
        floating
          ? "owa-drawer-in fixed top-[57px] right-0 bottom-0 z-30 w-(--dw) max-w-full shadow-pop"
          : "w-[min(var(--dw),380px)] min-[1680px]:w-(--dw)",
        "max-md:fixed max-md:inset-0 max-md:top-14 max-md:z-40 max-md:w-full max-md:border-l-0",
      )}
    >
      {children}
    </aside>
  );
  if (floating) return pane;
  return slot ? createPortal(pane, slot) : null;
}
