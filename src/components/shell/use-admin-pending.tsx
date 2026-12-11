"use client";

import { fetchJson } from "@/lib/fetch-json";
import { useEffect, useState } from "react";

// 管理区待办数量(待确认的充值订单)。顶栏、侧栏、手机抽屉共用一份:同一时间只拉一次,
// 超过 30 秒再用时重拉,每分钟、切回页面时也刷新;订单处理完由管理页调 refreshAdminPending 立刻更新。

let current: number | null = null;
let lastAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<(n: number | null) => void>();

export function refreshAdminPending(): Promise<void> {
  if (inflight) return inflight;
  inflight = fetchJson<{ orders: number }>("/api/admin/pending")
    .then((d) => {
      current = d.orders;
    })
    // 读不到就不显示角标,不报错:只是提醒
    .catch(() => {
      current = null;
    })
    .finally(() => {
      lastAt = Date.now();
      inflight = null;
      for (const l of listeners) l(current);
    });
  return inflight;
}

/** 待确认的充值订单数;不是管理员或还没读到为 null */
export function useAdminPending(enabled: boolean): number | null {
  const [n, setN] = useState<number | null>(enabled ? current : null);
  useEffect(() => {
    if (!enabled) {
      setN(null);
      return;
    }
    listeners.add(setN);
    setN(current);
    if (Date.now() - lastAt > 30_000) void refreshAdminPending();
    const timer = setInterval(() => void refreshAdminPending(), 60_000);
    const onFocus = () => {
      if (Date.now() - lastAt > 10_000) void refreshAdminPending();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      listeners.delete(setN);
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled]);
  return n;
}

/** 导航上的数量角标;0 或没读到时不显示 */
export function PendingBadge({ n, label }: { n: number | null; label: string }) {
  if (!n) return null;
  return (
    <span
      title={`${n} ${label}`}
      aria-label={`${n} ${label}`}
      className="ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-warning px-1.5 text-[11px] leading-none font-semibold text-primary-foreground tabular-nums"
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}
