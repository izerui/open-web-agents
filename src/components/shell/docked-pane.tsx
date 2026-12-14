"use client";

import { cn } from "@/lib/utils";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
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
  swapKey,
  children,
}: {
  /**
   * 当前显示的是哪条记录。换了记录:正文重新挂载并淡入一次 0.16 秒(原型 .drawer.swap .db);
   * 同一条记录刷新不动。第一次打开:常驻栏不做动画,浮动抽屉正文各段错峰出现(原型 .drawer.opening)
   */
  swapKey?: string;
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
  // 换过一次记录之后一直标着:新挂上的正文都会播淡入,不会因为后续重绘中途掐断
  const firstKey = useRef(swapKey);
  const [swapped, setSwapped] = useState(false);
  useEffect(() => {
    if (swapKey !== firstKey.current) setSwapped(true);
  }, [swapKey]);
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
      data-swapped={swapped || undefined}
      style={{ "--dw": `${width}px` } as React.CSSProperties}
      className={cn(
        "flex min-h-0 shrink-0 flex-col border-l border-line-soft bg-card outline-none",
        floating
          ? "owa-drawer-in fixed top-[57px] right-0 bottom-0 z-30 w-(--dw) max-w-full shadow-pop"
          : "w-[min(var(--dw),380px)] min-[1680px]:w-(--dw)",
        "max-md:fixed max-md:inset-0 max-md:top-14 max-md:z-40 max-md:w-full max-md:border-l-0",
      )}
    >
      <Fragment key={swapKey}>{children}</Fragment>
    </aside>
  );
  if (floating) return pane;
  return slot ? createPortal(pane, slot) : null;
}
