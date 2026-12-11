"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * 页签选中线 / 分段白色滑块（原型 owa.js syncBox）：换选项时从旧位置滑到新位置，不回弹。
 *
 * 放在 .owa-tabs（kind="ink"）或 .owa-seg（kind="thumb"）容器里作为最后一个子元素。
 * 自己找容器里「选中」的那一项（aria-current="page" / aria-selected / aria-pressed / data-state="active" /
 * 勾上的单选 label），跟着它的位置和宽度走；容器整块重画后也记得上次的位置（memoKey），照样滑过去。
 * 第一次出现、窗口尺寸变化、字体加载完时只摆位不滑。
 */
const ACTIVE =
  ':scope > :is([aria-current="page"], [aria-current="step"], [aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], [data-state="active"], label:has(> input:checked))';

const memo = new Map<string, { x: number; y: number; w: number; h: number }>();

export function SlideIndicator({ kind, memoKey }: { kind: "ink" | "thumb"; memoKey?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const ind = ref.current;
    const box = ind?.parentElement;
    if (!ind || !box) return;
    const cls = kind === "ink" ? "has-ink" : "has-thumb";
    box.classList.add(cls);
    let first = true;

    const place = (still: boolean) => {
      const on = box.querySelector<HTMLElement>(ACTIVE);
      if (!on) {
        ind.style.opacity = "0";
        return;
      }
      const pos = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight };
      const prev = memoKey ? memo.get(memoKey) : undefined;
      const set = (p: typeof pos) => {
        ind.style.width = `${kind === "ink" ? Math.max(0, p.w - 16) : p.w}px`;
        if (kind === "ink") ind.style.transform = `translateX(${p.x + 8}px)`;
        else {
          ind.style.height = `${p.h}px`;
          ind.style.transform = `translate(${p.x}px, ${p.y}px)`;
        }
      };
      if (first && prev && !still) {
        // 整块重画后：先摆在上次的位置，下一帧再滑到新位置
        ind.classList.add("still");
        set(prev);
        void ind.offsetWidth;
        ind.classList.remove("still");
      } else ind.classList.toggle("still", still);
      first = false;
      ind.style.opacity = "";
      set(pos);
      if (memoKey) memo.set(memoKey, pos);
    };

    place(!memoKey || !memo.has(memoKey));
    let raf = 0;
    const later = (still: boolean) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => place(still));
    };
    const mo = new MutationObserver((list) => {
      if (list.some((m) => m.target !== ind)) later(false);
    });
    mo.observe(box, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "aria-current",
        "aria-selected",
        "aria-pressed",
        "data-state",
        "checked",
        "class",
      ],
    });
    const onChange = () => later(false);
    box.addEventListener("change", onChange);
    const ro = new ResizeObserver(() => later(true));
    ro.observe(box);
    document.fonts?.ready.then(() => later(true));
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
      ro.disconnect();
      box.removeEventListener("change", onChange);
      box.classList.remove(cls);
    };
  }, [kind, memoKey]);

  return <span ref={ref} aria-hidden="true" className={kind === "ink" ? "owa-ink" : "owa-thumb"} />;
}
