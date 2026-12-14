"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 长列表分批画:先画 step 条(一屏多一点),快滚到底时再接着画下一批,直到画完。
 * 切页签、换搜索词、换显示方式(resetKey 变了)从头开始,切换时不用一次画出上百张卡。
 *
 * 用法:列表只渲染前 count 条,末尾放一个 <div ref={sentinelRef} />;
 * 它进入滚动区下方 600px 以内就加一批。已经全画完时 done 为 true,哨兵可以不放。
 */
export function useProgressive(total: number, resetKey: string, step: number) {
  const [state, setState] = useState({ key: resetKey, n: step });
  // 筛选条件一变立刻按第一批算,不等 effect 再改一次(否则会先按上一次的大数画一遍)
  const n = state.key === resetKey ? state.n : step;
  const count = Math.min(total, n);
  const done = count >= total;

  const observer = useRef<IntersectionObserver | null>(null);
  const more = useCallback(
    () => setState((s) => ({ key: resetKey, n: (s.key === resetKey ? s.n : step) + step })),
    [resetKey, step],
  );

  // 每画完一批(count 变了)重新挂一次:哨兵挂上时如果仍在可视范围内(屏幕很高),回调会立刻再触发一次
  // biome-ignore lint/correctness/useExhaustiveDependencies: count 是重新挂观察器的信号
  const sentinelRef = useCallback(
    (el: HTMLElement | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (!el || done) return;
      const root = el.closest<HTMLElement>("#main-content");
      observer.current = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) more();
        },
        { root, rootMargin: "0px 0px 600px 0px" },
      );
      observer.current.observe(el);
    },
    [done, more, count],
  );

  useEffect(() => () => observer.current?.disconnect(), []);

  return { count, done, sentinelRef };
}
