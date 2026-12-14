"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";

/**
 * 页内「刷新 / 重试」(docs/design/spec/motion.md「页内刷新、重试」):
 * 取数期间 refreshing = true,页面把它写到内容区域的 data-refreshing 上,
 * globals.css 让原表格、统计格、图表原地变成占位(表头和行数不变),结果到了直接出现,
 * 成功后只给一句「已刷新」(重试成功是「已重新载入」)。工具栏和刷新按钮不在区域里,照常可用。
 *
 * load 返回 false 表示没成功(出错由页面自己显示),不提示。
 */
export function useRefresh(load: () => Promise<boolean | undefined | void>) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(
    async (opts?: { retry?: boolean }) => {
      setRefreshing(true);
      try {
        const ok = await load();
        if (ok !== false) toast.success(opts?.retry ? "已重新载入" : "已刷新");
      } finally {
        setRefreshing(false);
      }
    },
    [load],
  );
  return { refreshing, refresh };
}
