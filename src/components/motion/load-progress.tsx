"use client";

import { useEffect, useRef } from "react";

/**
 * 顶部细进度条(原型 .owa-prog,PawMaaS 同款):页面上只要有加载占位
 * (灰条 data-slot="skeleton",aria-busy="true" 的区域,或正在页内刷新的 data-refreshing 区域)就出现 —— 往前走到约 75% 停住等数据,
 * 占位消失时补满再淡出。告诉用户「在取数据」,不是卡住了。
 *
 * 挂在根布局一次,按页面上有没有占位自动开关,页面不用自己写。
 */
const BUSY = '[data-slot="skeleton"], [aria-busy="true"], [data-refreshing]';

export function LoadProgress() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    let on = false;
    let timer = 0;
    let raf = 0;
    const set = (v: boolean) => {
      if (v === on) return;
      on = v;
      window.clearTimeout(timer);
      if (v) {
        bar.className = "owa-prog";
        void bar.offsetWidth;
        bar.className = "owa-prog run";
      } else {
        bar.className = "owa-prog run done";
        timer = window.setTimeout(() => {
          if (!on) bar.className = "owa-prog";
        }, 600);
      }
    };
    const check = () => {
      raf = 0;
      set(!!document.querySelector(BUSY));
    };
    check();
    const mo = new MutationObserver((list) => {
      if (raf || list.every((m) => m.target === bar || m.target.parentNode === bar)) return;
      raf = requestAnimationFrame(check);
    });
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-busy", "data-slot", "data-refreshing"],
    });
    return () => {
      mo.disconnect();
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <div ref={ref} className="owa-prog" aria-hidden="true">
      <i />
    </div>
  );
}
